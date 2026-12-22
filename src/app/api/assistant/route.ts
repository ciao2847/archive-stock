import { serverTiming } from "@/lib/api/server-timing";
import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireApiUser, apiSuccess, apiFailure } from "@/lib/api/server-auth";
import { searchInventory } from "@/lib/poster-search/service";
import { answer } from "@/lib/inventory-assistant/answer";
import { questions } from "@/lib/inventory-assistant/contract";
import { supabaseStore } from "@/lib/inventory-assistant/supabase-store";

const actions = Object.keys(questions) as [
  keyof typeof questions,
  ...(keyof typeof questions)[],
];
const action = z.enum(actions);
// 瀏覽器只帶回上一題的對象與 action；伺服器每次都重新驗證對象屬於這個庫藏。
const input = z
  .object({
    inventory: z.uuid(),
    page: z
      .enum([
        "inventory",
        "orders",
        "procurement",
        "finance",
        "product",
        "customer",
        "order",
      ])
      .optional(),
    offset: z.number().int().min(0).max(1000000).multipleOf(20).optional(),
    unshipped: z.boolean().optional(),
    question: z.string().trim().min(1).max(500).optional(),
    action: action.optional(),
    subject: z
      .object({
        kind: z.enum(["customer", "order", "procurement", "product"]),
        id: z.string().trim().min(1).max(64),
      })
      .strict()
      .optional(),
    last: action.optional(),
    outcome: z.enum(["ok", "empty", "clarify"]).optional(),
  })
  .strict()
  .refine((v) => !(v.question && v.action), "question 與 action 只能擇一");

export async function POST(request: Request) {
  const timing = serverTiming();
  const auth = await timing.measure("auth", requireApiUser());
  if (!auth.ok) return auth.response;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return apiFailure("請選擇庫藏並輸入 500 字內的問題", 400);
  const { inventory, ...ask } = parsed.data;
  if (auth.role !== "admin" && inventory !== auth.inventoryOwnerId)
    return apiFailure("無法讀取此庫藏", 403);
  const client = auth.supabase as SupabaseClient;
  try {
    // 庫藏權限：poster_search_allowed 在資料庫裡同時檢查庫藏成員與 staff／admin 角色。
    // 角色剛由 requireApiUser 在這次請求查過，不再重查；各資料表另有 RLS 擋住越權讀取。
    const allowed = async () => {
      const { error } = await client
        .rpc("poster_search_allowed", { target: inventory })
        .abortSignal(request.signal);
      if (error) throw error;
    };
    const search = (question: string) =>
      searchInventory(
        inventory,
        question,
        async (params) => {
          const { data, error } = await client
            .rpc("search_poster_inventory", params)
            .abortSignal(request.signal);
          if (error) throw error;
          return data;
        },
        async (target) => {
          const { error } = await client
            .rpc("poster_search_allowed", { target })
            .abortSignal(request.signal);
          if (error) throw error;
        },
        request.signal,
      );
    const store = supabaseStore(client, inventory, search, request.signal);
    const reply = answer(store, ask, { admin: auth.role === "admin" });
    // 打開助理只回固定的建議問題、不讀資料：登入與庫藏綁定已在上面確認，不再多查。
    // 查詢時權限檢查與查資料同時進行；兩邊都完成後先看權限，不通過就不回傳結果。
    const opening = !ask.question && !ask.action;
    const [result, access] = await Promise.allSettled([
      timing.measure("answer", reply),
      opening ? Promise.resolve() : timing.measure("access", allowed()),
    ]);
    if (access.status === "rejected") throw access.reason;
    if (result.status === "rejected") throw result.reason;
    request.signal.throwIfAborted();
    // Recheck after reading sensitive data. Product search already checks at completion.
    if (
      !opening &&
      (result.value.state === "ok" || result.value.choices?.length)
    ) {
      await timing.measure("recheck", allowed());
    }
    return timing.finish(apiSuccess(result.value));
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "42501"
    )
      return apiFailure("無法讀取此庫藏", 403);

    return request.signal.aborted
      ? new Response(null, { status: 499 })
      : apiFailure("查詢服務暫時無法使用", 503);
  }
}
