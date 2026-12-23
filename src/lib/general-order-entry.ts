import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/constants";
import type { CustomerListRow } from "@/components/order-management/CustomerList";
import type { Order } from "@/lib/types";

/**
 * 一般訂單與包貨追加訂單在客人清單裡的一列：查任何一位客人，所有形式的訂單都要
 * 找得到，所以搜尋涵蓋訂單編號、客人、電話、商品，以及追加訂單的原訂單與包裹。
 */
export function generalOrderEntry(order: Order): {
  row: CustomerListRow;
  searchText: string;
  sortTime?: string;
  unpaidAmount: number;
} {
  const cancelled = order.status === ORDER_STATUS_LABELS.cancelled;
  const unpaid = !cancelled && order.payment !== PAYMENT_STATUS_LABELS.paid;
  const total =
    order.total ??
    order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const kind = order.addonOf
    ? `包貨追加 · 原訂單 ${order.addonOf.orderNo} · 包裹 ${order.addonOf.packageNo}`
    : "一般訂單";
  return {
    searchText: [
      order.id,
      order.customer,
      order.customerNickname,
      order.customerContact,
      order.addonOf?.orderNo,
      order.addonOf?.packageNo,
      ...order.items.flatMap((item) => [item.name, item.sku]),
      ...(order.manualItemNames ?? []),
    ]
      .filter(Boolean)
      .join(" "),
    sortTime: order.placedAt,
    unpaidAmount: unpaid ? total : 0,
    row: {
      key: `order:${order.dbId}`,
      name: order.customer,
      amount: `$${total.toLocaleString("zh-TW")}`,
      status: cancelled ? "已撤銷" : order.payment,
      statusClassName: cancelled
        ? "bg-light text-muted"
        : unpaid
          ? "border-muted/50 bg-light text-dark"
          : "bg-success-soft text-success",
      description: `${kind} · ${order.id} · ${order.createdAt}`,
    },
  };
}
