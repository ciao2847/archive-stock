"use client";

import { Trash2, WalletCards } from "lucide-react";
import { isOrderPackable, PAYMENT_STATUS_LABELS } from "@/constants";
import type { Order, Product } from "@/lib/types";
import { OrderContactDetails } from "@/components/order-management/OrderContactDetails";
import { OrderItems } from "@/components/order-management/OrderItems";
import { CustomerNameEditor } from "@/components/order-management/CustomerNameEditor";

/** Card-style detail for a general (or packing add-on) order in the customer pane. */
export function GeneralOrderDetail({
  order,
  products = [],
  onPack,
  onEditAmount,
  onDelete,
  onChanged,
}: {
  order: Order;
  products?: Product[];
  onPack: (order: Order) => void;
  onEditAmount?: (order: Order) => void;
  onDelete?: (order: Order) => void | Promise<void>;
  onChanged?: () => void;
}) {
  const packable = isOrderPackable(order.status);
  const paid = order.payment === PAYMENT_STATUS_LABELS.paid;
  const total =
    order.total ??
    order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const packed = order.items.reduce((sum, item) => sum + item.packedQuantity, 0);
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-w-0 rounded-[8px] border border-line bg-white p-5 md:p-6">
      <OrderContactDetails
        name={order.customer}
        phone={order.customerContact || undefined}
        badge={
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${paid ? "bg-primary-soft text-primary" : "bg-light text-dark"}`}
          >
            {order.payment}
          </span>
        }
        nameActions={
          onChanged && (
            <CustomerNameEditor
              key={`name:${order.dbId}:${order.customer}`}
              ownerId={order.ownerId}
              source="order"
              recordId={order.dbId}
              name={order.customer}
              onSaved={onChanged}
            />
          )
        }
        actions={
          order.source !== "stall" &&
          packable && (
            <>
              {onEditAmount && (
                <button
                  type="button"
                  className="outline min-h-9 text-[12px]"
                  onClick={() => onEditAmount(order)}
                >
                  <WalletCards size={14} />
                  編輯訂單
                </button>
              )}
              {!order.addonOf && onDelete && (
                <button
                  type="button"
                  className="outline min-h-9 text-[12px] text-danger"
                  onClick={() => void onDelete(order)}
                >
                  <Trash2 size={14} />
                  刪除訂單
                </button>
              )}
            </>
          )
        }
        metadata={
          <>
            <p className="m-0">
              來源：{order.addonOf ? "包貨追加" : "一般訂單"}
            </p>
            {order.addonOf && (
              <p className="m-0">
                原訂單：{order.addonOf.orderNo} · 包裹 {order.addonOf.packageNo}
              </p>
            )}
            <p className="m-0 font-mono">訂單編號：{order.id}</p>
            <p className="m-0">建立日期：{order.createdAt}</p>
          </>
        }
      />
      <section
        aria-label="包貨進度"
        className="mt-4 rounded-[8px] border border-line bg-light p-4 text-[13px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong>包貨狀態：{order.status}</strong>
            {quantity > 0 && (
              <p className="mb-0 mt-1">
                已包 {packed}／{quantity} 件
              </p>
            )}
          </div>
          {packable && order.items.length > 0 && (
            <button
              type="button"
              className="primary"
              onClick={() => onPack(order)}
            >
              開始包貨
            </button>
          )}
        </div>
        {order.addonOf && (
          <p className="mb-0 mt-2 text-muted">
            包貨追加訂單請到包貨頁的包裹 {order.addonOf.packageNo} 取消。
          </p>
        )}
      </section>
      <OrderItems
        items={order.items.map((item) => {
          const product = products.find((product) =>
            item.productId
              ? product.dbId === item.productId
              : product.id === item.sku,
          );
          return {
            key: item.orderItemId,
            name: item.name,
            quantity: item.quantity,
            amount: `$${(item.unitPrice * item.quantity).toLocaleString()}`,
            imageUrl: product?.thumbnail || product?.image,
            previewImageUrl: product?.image || product?.thumbnail,
          };
        })}
        total={`$${total.toLocaleString()}`}
      />
    </div>
  );
}
