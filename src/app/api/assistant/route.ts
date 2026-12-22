import "server-only";
import { z } from "zod";
import { requireApiUser, apiSuccess, apiFailure } from "@/lib/api/server-auth";
import { searchInventory } from "@/lib/poster-search/service";

const input = z
  .object({ inventory: z.uuid(), question: z.string().trim().min(1).max(500) })
  .strict();

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return apiFailure("請選擇庫藏並輸入 500 字內的問題", 400);
  const { inventory, question } = parsed.data;
  if (auth.role !== "admin" && inventory !== auth.inventoryOwnerId)
    return apiFailure("無法讀取此庫藏", 403);
  try {
    const result = await searchInventory(
      inventory,
      question,
      async (params) => {
        const { data, error } = await auth.supabase
          .rpc("search_poster_inventory", params)
          .abortSignal(request.signal);
        if (error) throw error;
        return data;
      },
      async (target) => {
        const { error } = await auth.supabase
          .rpc("poster_search_allowed", { target })
          .abortSignal(request.signal);
        if (error) throw error;
      },
      request.signal,
    );
    return apiSuccess(result);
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
      : apiFailure("搜尋服務暫時無法使用", 503);
  }
}
