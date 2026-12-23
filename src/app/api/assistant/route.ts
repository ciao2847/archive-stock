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
  const auth = await timing.measure("auth", requireApiUser(undefined, timing));
  if (!auth.ok) return timing.finish(auth.response);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return apiFailure("請選擇庫藏並輸入 500 字內的問題", 400);
  const { inventory, ...ask } = parsed.data;
  if (auth.role !== "admin" && inventory !== auth.inventoryOwnerId)
    return apiFailure("無法讀取此庫藏", 403);
  const client = auth.supabase as SupabaseClient;
  try {
    // 庫藏權限：poster_search_allowed 在資料庫裡檢查庫藏成員與角色，並確認角色仍是
    // requireApiUser 剛讀到的那個（查詢中被降級也會擋下）。資料表另有 RLS 擋住越權讀取。
    const allowed = async (target: string) => {
      const { error } = await client
        .rpc("poster_search_allowed", { target, expected_role: auth.role })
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
        allowed,
        request.signal,
      );
    const store = supabaseStore(client, inventory, search, request.signal);
    const result = await timing.measure("answer", answer(store, ask));
    request.signal.throwIfAborted();
    // 讀完資料才檢查一次權限：在查詢期間被移出或降級的人拿不到結果。不能改成與查詢
    // 同時進行，那樣檢查的是開始時的權限。被移出者經 RLS 只會讀到空結果，所以「查無
    // 資料」也要檢查。打開助理只回固定建議、不讀資料；商品搜尋在服務內已於完成時檢查。
    if (
      result.state === "ok" ||
      result.state === "empty" ||
      result.choices?.length
    ) {
      await timing.measure("recheck", allowed(inventory));
    }
    return timing.finish(apiSuccess(result));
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
