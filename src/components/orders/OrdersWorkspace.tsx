"use client";

import { ErrorMessage } from "@/components/ui/ErrorMessage";

import { RefreshButton } from "@/components/ui/RefreshButton";

import { useBackAction } from "@/components/navigation/BackNavigation";
import { pushDashboardPath } from "@/lib/dashboard-navigation";
import { useEffect, useState, type ReactNode } from "react";
import { fetchAllClaimSubmissions } from "@/lib/api/claims";
import type { ClaimSubmission } from "@/lib/claims";
import { ClaimOrderResults } from "./ClaimOrderResults";
import {
  filterClaimOrders,
  filterClaimProductOrders,
} from "@/lib/order-search";
import styles from "../../../styles/components/orders/OrdersWorkspace.module.scss";
import { useSearchParams } from "next/navigation";
import { SearchField } from "@/components/ui/SearchField";
import { DataState } from "@/components/ui/DataState";
import { StallOrderHistory } from "@/components/checkout/StallOrderHistory";
import {
  getOrdersPath,
  getOrderSourceFilter,
  type OrderSourceFilter,
} from "@/lib/order-source";
import type { Order, Product } from "@/lib/types";
import { generalOrderEntry } from "@/lib/general-order-entry";
import type { CustomerListEntry } from "@/components/order-management/CustomerList";
import { OrderTable } from "./OrderTable";
import { GeneralOrderDetail } from "./GeneralOrderDetail";

const sources: Array<{ value: OrderSourceFilter; label: string }> = [
  { value: "all", label: "全部訂單" },
  { value: "stall", label: "攤位訂單" },
  { value: "claim", label: "預售訂購" },
  { value: "bundle", label: "配單" },
];

export function OrdersWorkspace({
  ownerId,
  orders,
  products,
  loading,
  query,
  onQueryChange,
  onChanged,
  onEditAmount,
  onDelete,
  onPack,
  customerReconciliation,
  renderCustomerReconciliation,
  renderClaimManagement,
}: {
  customerReconciliation?: ReactNode;
  renderCustomerReconciliation?: (entries: CustomerListEntry[]) => ReactNode;
  renderClaimManagement?: (
    rows: ClaimSubmission[],
    onReload: () => Promise<void>,
    entries: CustomerListEntry[],
  ) => ReactNode;
  ownerId: string;
  orders: Order[];
  products?: Product[];
  loading: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  onChanged: () => void;
  onEditAmount?: (order: Order) => void;
  onDelete?: (order: Order) => void | Promise<void>;
  onPack: (order: Order) => void;
}) {
  const params = useSearchParams();
  const reconciliation = params.get("tab") === "customers";
  useBackAction({
    enabled:
      !renderCustomerReconciliation &&
      reconciliation &&
      Boolean(customerReconciliation),
    onBack: () => pushDashboardPath("/orders"),
  });
  const requestedSource = getOrderSourceFilter(params.get("source"));
  const source = requestedSource === "general" ? "all" : requestedSource;
  const initialQuery = (params.get("order") ?? "").slice(0, 100);
  const [claimData, setClaimData] = useState<{
    ownerId: string;
    rows: ClaimSubmission[];
  }>();
  const [claimsLoading, setClaimsLoading] = useState(true);
  const [claimsError, setClaimsError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const hasCustomerWorkspace = Boolean(renderCustomerReconciliation);
  useEffect(() => {
    if (hasCustomerWorkspace) return;
    let active = true;
    setClaimsLoading(true);
    setClaimsError("");
    fetchAllClaimSubmissions(ownerId)
      .then((result) => {
        if (active) setClaimData({ ownerId, rows: result.submissions });
      })
      .catch((error: unknown) => {
        if (active)
          setClaimsError(
            error instanceof Error ? error.message : "訂購資料讀取失敗",
          );
      })
      .finally(() => {
        if (active) setClaimsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ownerId, refresh, reconciliation, hasCustomerWorkspace]);
  const productFilter = params.has("claimForm")
    ? {
        formId: params.get("claimForm") ?? "",
        productId: params.get("productId") ?? "",
        sku: params.get("sku") ?? "",
        name: params.get("productName") ?? "",
        payment: params.get("payment") ?? "all",
      }
    : null;
  const availableClaimRows =
    claimData?.ownerId === ownerId ? claimData.rows : [];
  const claimRows = filterClaimOrders(
    productFilter
      ? filterClaimProductOrders(availableClaimRows, productFilter)
      : availableClaimRows,
    source,
    query,
  );
  const showClaims =
    source === "all" || source === "claim" || source === "bundle";
  const showRegular = source === "all";
  const filtered = orders.filter(
    (order) =>
      !order.claimSubmissionId &&
      !order.bundleClaimOrderId &&
      (order.source !== "stall" ||
        (!renderClaimManagement && !renderCustomerReconciliation)),
  );
  const stallEntries: CustomerListEntry[] =
    source === "all"
      ? orders
          .filter(
            (order) =>
              order.source === "stall" &&
              !order.claimSubmissionId &&
              !order.bundleClaimOrderId,
          )
          .map((order) => ({
            searchText: [
              order.id,
              order.customer,
              order.customerContact,
              ...order.items.flatMap((item) => [item.name, item.sku]),
              ...(order.manualItemNames ?? []),
            ].join(" "),
            sortTime: order.placedAt,
            row: {
              key: `stall:${order.dbId}`,
              name: order.customer || "攤位現場客人",
              amount: `$${(order.total ?? order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)).toLocaleString("zh-TW")}`,
              status: order.status === "已取消" ? "已撤銷" : "已結帳",
              statusClassName:
                order.status === "已取消"
                  ? "bg-light text-muted"
                  : "bg-success-soft text-success",
              description: `攤位訂單 · ${order.id} · ${order.createdAt}`,
            },
            detail: (
              <StallOrderHistory
                key={order.dbId}
                ownerId={ownerId}
                initialQuery={order.id}
                refreshKey={refresh}
                onChanged={onChanged}
                detailOnly
              />
            ),
          }))
      : [];
  // 一般訂單與包貨追加訂單也列進客人清單：查任何一位客人，所有形式的訂單都要找得到。
  const generalEntries: CustomerListEntry[] =
    source === "all"
      ? orders
          .filter(
            (order) =>
              order.source !== "stall" &&
              !order.claimSubmissionId &&
              !order.bundleClaimOrderId,
          )
          .map((order) => ({
            ...generalOrderEntry(order),
            detail: (
              <GeneralOrderDetail
                order={order}
                products={products}
                onChanged={onChanged}
                onPack={onPack}
                onEditAmount={onEditAmount}
                onDelete={onDelete}
              />
            ),
          }))
      : [];
  function selectSource(next: OrderSourceFilter, orderNo?: string) {
    const path = getOrdersPath(next, orderNo);
    if (window.location.pathname + window.location.search !== path)
      pushDashboardPath(path);
  }
  function renderToolbar(search: ReactNode) {
    return (
      <div className={styles.toolbar}>
        <div role="group" aria-label="訂單來源" className={styles.sources}>
          {sources.map((item) => (
            <button
              key={item.value}
              type="button"
              className={source === item.value ? "primary" : "outline"}
              aria-pressed={source === item.value}
              onClick={() => selectSource(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {search}
      </div>
    );
  }
  return (
    <section aria-label="訂單來源與管理">
      {renderCustomerReconciliation && source !== "stall" ? (
        <>
          {renderToolbar(null)}
          {renderCustomerReconciliation([...stallEntries, ...generalEntries])}
        </>
      ) : reconciliation && customerReconciliation ? (
        customerReconciliation
      ) : source === "stall" ? (
        <StallOrderHistory
          key={`${ownerId}:${initialQuery}`}
          ownerId={ownerId}
          initialQuery={initialQuery}
          renderToolbar={renderToolbar}
          refreshKey={0}
          onChanged={onChanged}
        />
      ) : (
        <>
          {renderToolbar(
            <SearchField
              shortcut
              className="w-full"
              value={query}
              onChange={onQueryChange}
              label="搜尋訂單"
              placeholder="搜尋訂單編號、客人、電話或商品…"
            />,
          )}
          {productFilter && (
            <div
              className="mb-4 flex flex-wrap items-center gap-3"
              role="status"
            >
              <span>
                {productFilter.name} ·{" "}
                {productFilter.payment === "paid"
                  ? "已付款"
                  : productFilter.payment === "unpaid"
                    ? "未結清（含部分付款）"
                    : "全部訂購人"}
              </span>
              <button
                type="button"
                className="outline"
                onClick={() => selectSource("claim")}
              >
                清除商品篩選
              </button>
            </div>
          )}
          {showClaims && claimsError && (
            <ErrorMessage className="mb-4 text-danger" as="div">
              {claimsError}{" "}
              <RefreshButton
                label="重新讀取訂購資料"
                loading={claimsLoading}
                onClick={() => setRefresh((value) => value + 1)}
              />
            </ErrorMessage>
          )}
          <DataState
            loading={loading || (showClaims && claimsLoading)}
            isEmpty={
              (!showRegular || filtered.length === 0) &&
              (!showClaims ||
                (claimRows.length === 0 && stallEntries.length === 0)) &&
              !claimsError
            }
            loadingText="正在讀取訂單…"
            emptyText={
              query.trim()
                ? `找不到符合「${query.trim()}」的訂單`
                : "目前沒有符合來源的訂單"
            }
          >
            {showRegular && filtered.length > 0 && (
              <OrderTable
                onChanged={onChanged}
                orders={filtered}
                onPack={onPack}
                onEditAmount={onEditAmount}
                onDelete={onDelete}
                onManageStall={(order) => selectSource("stall", order.id)}
              />
            )}
            {showClaims &&
              (renderClaimManagement ? (
                renderClaimManagement(
                  claimRows,
                  async () => {
                    const result = await fetchAllClaimSubmissions(ownerId);
                    setClaimData({ ownerId, rows: result.submissions });
                    onChanged();
                  },
                  stallEntries,
                )
              ) : (
                <ClaimOrderResults submissions={claimRows} />
              ))}
          </DataState>
        </>
      )}
    </section>
  );
}
