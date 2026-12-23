import {
  apiFailure,
  apiSuccess,
  requireApiUser,
  withApiErrorHandling,
} from "@/lib/api/server-auth";
import {
  stallOrderSearchSchema,
  type StallOrderPage,
} from "@/lib/stall-orders";

export async function GET(request: Request) {
  return withApiErrorHandling("GET stall orders", async () => {
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const parsed = stallOrderSearchSchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) return apiFailure("請確認查詢文字、日期與頁數", 400);
    const input = parsed.data;
    if (auth.role !== "admin" && input.ownerId !== auth.inventoryOwnerId)
      return apiFailure("權限不足", 403);
    const { data, error } = await auth.supabase.rpc("find_stall_orders", {
      p_owner_id: input.ownerId,
      p_query: input.query,
      p_status: input.status,
      p_page: input.page,
      ...(input.start ? { p_start: input.start } : {}),
      ...(input.end ? { p_end: input.end } : {}),
    });
    if (error)
      return apiFailure(
        error.code === "PGRST202"
          ? "攤位訂單管理尚未就緒"
          : "讀取攤位訂單失敗，請稍後重試",
        error.code === "PGRST202" ? 503 : 400,
      );
    // The RPC includes manual lines in totals but joins products for details.
    const page = data as unknown as StallOrderPage;
    if (!page?.orders?.length) return apiSuccess(data);
    const byId = new Map(page.orders.map((order) => [order.id, order]));
    const { data: lines, error: lineError } = await auth.supabase
      .from("order_items")
      // Older databases lack manual_name. Only expose the mapped fields below.
      .select("*")
      .in("order_id", [...byId.keys()])
      .is("product_id", null)
      .order("id");
    if (lineError) return apiFailure("讀取攤位訂單明細失敗，請稍後重試", 500);
    for (const line of lines) {
      const order = byId.get(line.order_id);
      if (!order || order.items.some((item) => item.id === line.id)) continue;
      const name = "manual_name" in line ? line.manual_name : null;
      order.items.push({
        id: line.id,
        productId: null,
        sku: "",
        name:
          typeof name === "string" && name.trim() ? name.trim() : "手動品項",
        quantity: line.quantity,
        unitPrice: Number(line.unit_price),
        stock: null,
      });
    }
    return apiSuccess(page);
  });
}
