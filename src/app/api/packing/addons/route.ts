import type { SupabaseClient } from "@supabase/supabase-js";
import {
  apiFailure,
  apiSuccess,
  requireApiUser,
  withApiErrorHandling,
} from "@/lib/api/server-auth";
import { packingAddonRequestSchema } from "@/lib/packing-addons";
import { extractQrToken } from "@/lib/public-qr";

const messages: Record<string, string> = {
  "addon is not refundable": "只有尚未完成包裝的已付款追加單可在此登記退款。",
  "addon refund must equal total": "退款金額須等於此筆追加單的金額。",
  "packing package not found": "找不到包裝工作或沒有操作權限。",
  "package is closed": "本次包裝已完成，無法再追加。",
  "invalid addon scan": "請掃描商品 QR Code 或輸入商品 ID。",
  "addon label is unavailable":
    "商品 QR 標籤已使用或數量不足，請確認實物標籤後重試。",
  "addon label is already reserved":
    "這張 QR 標籤已加入待收款清單，請勿重複追加。",
  "addon product not found": "找不到這個庫藏的商品，無法追加。",
  "insufficient addon stock": "可售庫存不足，請調整數量或重新查詢。",
  "addon parent order not found": "找不到這位顧客的已付款原訂單。",
  "addon order not found": "找不到本次包裝的追加訂單。",
  "paid addon cannot be cancelled":
    "追加單已收款，無法使用取消未付款追加功能。",
  "addon orders changed": "追加清單已變動，請重新載入後確認。",
  "addon payment must equal total": "實收金額須等於追加應收金額。",
  "addon request changed": "這次操作的資料已改變，請重新載入清單。",
  "too many pending addons": "待收款追加項目已達上限，請先完成收款。",
};
export async function POST(request: Request) {
  return withApiErrorHandling("POST /api/packing/addons", async () => {
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const origin = request.headers.get("origin");
    if (
      (origin && origin !== new URL(request.url).origin) ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return apiFailure("請從本站操作追加訂單。", 403);
    const parsed = packingAddonRequestSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) return apiFailure("請確認商品、數量及收款金額。", 400);
    const { packageId, action, ...input } = parsed.data;
    if ("value" in input) input.value = extractQrToken(input.value);
    const { data, error } = await (auth.supabase as SupabaseClient).rpc(
      "manage_packing_addons",
      {
        p_package_id: packageId,
        p_action: action,
        p_input: input,
      },
    );
    if (error)
      return apiFailure(
        messages[error.message] ||
          (error.code === "PGRST202"
            ? "追加商品功能尚未安裝，請重新整理後再試。"
            : "追加操作未完成，請重新載入清單後重試。"),
        400,
      );
    return apiSuccess(data);
  });
}
