"use client";
import { CustomerNameEditor } from "@/components/order-management/CustomerNameEditor";

import { useEffect, useState } from "react";
import {
  Boxes,
  MoreHorizontal,
  PackageCheck,
  QrCode,
  Trash2,
  WalletCards,
  ClipboardList,
} from "lucide-react";

import swal from "sweetalert";
import { isOrderPackable } from "@/constants";
import type { Order } from "@/lib/types";
import {
  ResponsiveTable,
  type TableColumn,
} from "@/components/ui/ResponsiveTable";

const ORDER_COLUMNS: TableColumn[] = [
  { key: "order", label: "訂單" },
  { key: "customer", label: "客人" },
  { key: "date", label: "日期" },
  { key: "items", label: "商品數" },
  { key: "payment", label: "付款" },
  { key: "status", label: "狀態" },
  { key: "action", label: "操作", className: "w-[132px] text-center" },
];

function orderStatus(order: Order) {
  if (order.source === "stall") {
    if (order.status === "已包裝") return "已結帳";
    if (order.status === "已取消") return "已撤銷";
  }
  return order.status;
}

export function OrderTable({
  orders,
  onPack,
  onEditAmount,
  onDelete,
  onManageStall,
  onChanged,
}: {
  orders: Order[];
  onChanged?: () => void;
  onPack: (order: Order) => void;
  onEditAmount?: (order: Order) => void;
  onDelete?: (order: Order) => void | Promise<void>;
  onManageStall?: (order: Order) => void;
}) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const canOperate = (order: Order) => {
    if (isOrderPackable(order.status)) return true;
    void swal({
      title: "訂單已鎖定",
      text: "此訂單已完成或已鎖定，不能再編輯、刪除或包貨。",
      type: "warning",
    });
    return false;
  };

  useEffect(() => {
    if (!openMenuId || !window.matchMedia("(min-width: 601px)").matches) return;

    const closeMenu = (event: PointerEvent) => {
      if (!(event.target as Element).closest("[data-order-menu]")) {
        setOpenMenuId(null);
      }
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuId(null);
    };

    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeWithEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeWithEscape);
    };
  }, [openMenuId]);

  return (
    <ResponsiveTable
      columns={ORDER_COLUMNS}
      wrapperClassName="@container !overflow-visible max-md:!mx-0 max-md:!rounded-[8px]"
      tableClassName="@max-3xl:!min-w-0"
      theadClassName="@max-3xl:hidden"
      tbodyClassName="@max-3xl:[&>tr:first-child]:!border-t-0"
      empty={
        orders.length === 0 ? (
          <div className="empty">目前沒有正式訂單</div>
        ) : undefined
      }
    >
      {orders?.map((order) => (
        <tr
          className="hover:!bg-transparent @max-3xl:relative @max-3xl:grid @max-3xl:grid-cols-[minmax(0,1fr)_auto_auto_44px] @max-3xl:gap-x-2 @max-3xl:gap-y-3 @max-3xl:border-t @max-3xl:border-line @max-3xl:px-4 @max-3xl:py-4"
          key={order.dbId}
        >
          <td className="@max-3xl:hidden">
            <code>{order.id}</code>
            <span className="mt-2 block text-[11px] text-muted">
              {order.source === "stall" ? "攤位訂單" : "一般訂單"}
            </span>
          </td>
          <td className="@max-3xl:col-start-1 @max-3xl:col-end-4 @max-3xl:row-start-1 @max-3xl:min-w-0 @max-3xl:self-center @max-3xl:!border-0 @max-3xl:!p-0">
            <div className="flex min-w-0 items-center gap-2">
              <b className="min-w-0 @max-3xl:truncate @max-3xl:text-[15px]">
                {order.customer}
              </b>
              {onChanged && (
                <CustomerNameEditor
                  key={`name:${order.dbId}:${order.customer}`}
                  ownerId={order.ownerId}
                  source={
                    order.claimSubmissionId
                      ? "claim"
                      : order.bundleClaimOrderId
                        ? "bundle"
                        : "order"
                  }
                  recordId={
                    order.claimSubmissionId ??
                    order.bundleClaimOrderId ??
                    order.dbId
                  }
                  name={order.customer}
                  onSaved={onChanged}
                />
              )}
            </div>
            <code className="mt-1 hidden text-[10px] text-muted @max-3xl:block">
              {order.id}
            </code>
            <span className="mt-1 hidden text-[11px] text-muted @max-3xl:block">
              {order.source === "stall" ? "攤位訂單" : "一般訂單"}
            </span>
          </td>
          <td className="@max-3xl:hidden">{order.createdAt}</td>
          <td className="hidden @max-3xl:col-start-1 @max-3xl:col-end-5 @max-3xl:row-start-2 @max-3xl:flex @max-3xl:min-w-0 @max-3xl:items-center @max-3xl:gap-2 @max-3xl:!border-0 @max-3xl:!p-0">
            <span className="inline-flex items-center gap-1 rounded-[8px] bg-light px-2 py-1 text-[11px] text-default">
              <Boxes className="hidden @max-3xl:block" size={13} />
              {order.itemIds.length} 件
            </span>
            <span
              className={`pill ml-auto inline-flex items-center gap-1 ${order.payment === "已付款" ? "green" : "amber"}`}
            >
              <WalletCards size={13} />
              {order.payment}
            </span>
            <span
              className={`pill inline-flex items-center gap-1 ${order.status === "已包裝" ? "blue" : "amber"}`}
            >
              <PackageCheck size={13} />
              {orderStatus(order)}
            </span>
          </td>
          <td className="@max-3xl:hidden">{order.itemIds.length} 件</td>
          <td className="@max-3xl:hidden">
            <span
              className={`pill ${order.payment === "已付款" ? "green" : "amber"}`}
            >
              {order.payment}
            </span>
          </td>
          <td className="@max-3xl:hidden">{orderStatus(order)}</td>
          <td
            className={`${openMenuId === order.dbId ? "z-30" : "z-10"} relative w-[132px] bg-white text-center @max-3xl:col-start-4 @max-3xl:row-start-1 @max-3xl:w-auto @max-3xl:self-start @max-3xl:text-right @max-3xl:!border-0 @max-3xl:!p-0`}
          >
            <div
              className="relative"
              data-order-menu
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                aria-label={`訂單 ${order.id} 操作`}
                className="outline min-h-10 px-3 py-2 @max-3xl:min-h-11"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenMenuId((current) =>
                    current === order.dbId ? null : order.dbId,
                  );
                }}
              >
                <MoreHorizontal size={17} />
                {/* 操作 */}
              </button>
              {openMenuId === order.dbId && (
                <div className="absolute top-full right-0 z-30 mt-1 min-w-36 overflow-hidden rounded-lg border border-line bg-white p-1 text-left shadow-xl">
                  {order.source === "stall" && onManageStall && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-3 py-3 text-left hover:bg-light"
                      onClick={() => {
                        setOpenMenuId(null);
                        onManageStall(order);
                      }}
                    >
                      <ClipboardList size={15} />
                      查看與管理攤位訂單
                    </button>
                  )}
                  {order.source !== "stall" && onEditAmount && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-3 py-3 text-left hover:bg-light"
                      onClick={(event) => {
                        event.stopPropagation();
                        setOpenMenuId(null);
                        if (canOperate(order)) onEditAmount(order);
                      }}
                    >
                      <WalletCards size={15} />
                      編輯訂單
                    </button>
                  )}
                  {/* 包貨追加訂單不能直接刪：它連著追加紀錄與保留中的商品，要在包貨頁取消才會一起還原。 */}
                  {order.addonOf && (
                    <p className="m-0 px-3 py-3 text-[12px] leading-5 text-muted">
                      包貨追加訂單請到包貨頁的包裹 {order.addonOf.packageNo}{" "}
                      取消
                    </p>
                  )}
                  {order.source !== "stall" && !order.addonOf && onDelete && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-3 py-3 text-left text-danger-strong hover:bg-danger-soft"
                      onClick={(event) => {
                        event.stopPropagation();
                        setOpenMenuId(null);
                        void onDelete(order);
                      }}
                    >
                      <Trash2 size={15} />
                      刪除訂單
                    </button>
                  )}
                  {order.source !== "stall" && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-3 py-3 text-left hover:bg-light"
                      onClick={(event) => {
                        event.stopPropagation();
                        setOpenMenuId(null);
                        if (canOperate(order)) onPack(order);
                      }}
                    >
                      <QrCode size={15} />
                      開始包貨
                    </button>
                  )}
                </div>
              )}
            </div>
          </td>
        </tr>
      ))}
    </ResponsiveTable>
  );
}
