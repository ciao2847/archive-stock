import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  apiFailure,
  apiSuccess,
  requireApiUser,
  withApiErrorHandling,
} from "@/lib/api/server-auth";
import { productNameSchema } from "@/lib/validation/products";

// Rename only the product, without resubmitting every product field.
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApiErrorHandling("PUT /api/products/name", async () => {
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const origin = request.headers.get("origin");
    if (
      (origin && origin !== new URL(request.url).origin) ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return apiFailure("請從本站操作", 403);
    const parsedId = z
      .string()
      .uuid()
      .safeParse((await params).id);
    if (!parsedId.success) return apiFailure("商品 ID 格式錯誤", 400);
    const parsed = productNameSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return apiFailure(
        parsed.error.issues[0]?.message || "商品名稱格式不正確",
        400,
      );
    // Not in the generated types until db:types runs after the migration.
    const client = auth.supabase as SupabaseClient;
    const { data, error } = await client.rpc("set_product_name", {
      p_product_id: parsedId.data,
      p_name: parsed.data.name,
    });
    if (error)
      return apiFailure(
        error.code === "PGRST202"
          ? "請先套用最新的商品名稱資料庫遷移"
          : error.message,
        error.code === "PGRST202" ? 503 : 400,
        error.code,
      );
    if (typeof data !== "string")
      return apiFailure("商品未更新，請重新整理後再試", 409);
    return apiSuccess({ name: data });
  });
}
