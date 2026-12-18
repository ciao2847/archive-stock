import type { SupabaseClient } from "@supabase/supabase-js";

export function productStatusWithReservations(
  status: string,
  stock: number,
  reserved: number,
): string {
  if (stock > 0 && reserved > 0) return "reserved";
  if (stock > 0 && status === "reserved") return "in_stock";
  return status;
}

/** Read every visible active order; historical orders never count as reservations. */
export async function readProductReservations(
  db: SupabaseClient,
): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  let cursor: string | undefined;
  for (;;) {
    let query = db
      .from("order_items")
      .select(
        "id,product_id,quantity,packed_quantity,orders!inner(status,deleted_at)",
      )
      .in("orders.status", ["pending", "packing"])
      .is("orders.deleted_at", null)
      .order("id")
      .limit(500);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("商品預留數量讀取失敗，請重新載入。");
    if (!data?.length) return totals;
    for (const row of data) {
      if (!row.product_id) continue;
      const outstanding = Math.max(
        0,
        Number(row.quantity) - Number(row.packed_quantity),
      );
      totals.set(
        row.product_id,
        (totals.get(row.product_id) ?? 0) + outstanding,
      );
    }
    if (data.length < 500) return totals;
    cursor = data[data.length - 1].id;
  }
}
