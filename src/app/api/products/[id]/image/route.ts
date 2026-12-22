import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  apiFailure,
  apiSuccess,
  requireApiUser,
  withApiErrorHandling,
} from "@/lib/api/server-auth";
import { productImageSchema } from "@/lib/validation/products";

// Replace only the product image, without resubmitting every product field.
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApiErrorHandling("PUT /api/products/image", async () => {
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
    const parsed = productImageSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return apiFailure(
        parsed.error.issues[0]?.message || "圖片資料格式不正確",
        400,
      );
    // Not in the generated types until db:types runs after the migration.
    const client = auth.supabase as SupabaseClient;
    const { data, error } = await client.rpc("set_product_image", {
      p_product_id: parsedId.data,
      p_image_paths: parsed.data.imagePaths,
    });
    if (error)
      return apiFailure(
        error.code === "PGRST202"
          ? "請先套用最新的商品圖片資料庫遷移"
          : error.message,
        error.code === "PGRST202" ? 503 : 400,
        error.code,
      );
    if (data !== true) return apiFailure("商品未更新，請重新整理後再試", 409);
    return apiSuccess({ updated: true });
  });
}
