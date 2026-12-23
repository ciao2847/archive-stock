"use client";
import { stallPaymentLabel } from "@/lib/stall-payment";

import { ErrorMessage } from "@/components/ui/ErrorMessage";

import { LoadingState } from "@/components/ui/LoadingState";

import { RefreshButton } from "@/components/ui/RefreshButton";

import { useEffect, useState, type ReactNode } from "react";
import { Pencil, RotateCcw, Search } from "lucide-react";
import { useNavigationState } from "@/components/navigation/BackNavigation";
import { Pagination } from "@/components/ui/Pagination";
import { SearchField } from "@/components/ui/SearchField";
import { readApiResponse } from "@/lib/api/http-client";
import type { StallOrder, StallOrderPage } from "@/lib/stall-orders";
import { formatTaipeiDateTime } from "@/lib/claims";
import { CustomerList } from "@/components/order-management/CustomerList";
import { CustomerDetailsLayout } from "@/components/order-management/CustomerDetailsLayout";
import { OrderItems } from "@/components/order-management/OrderItems";
import { StallOrderEditor } from "./StallOrderEditor";
import styles from "../../../styles/components/checkout/StallOrderHistory.module.scss";

const money = (value: number) => `NT$ ${value.toLocaleString("zh-TW")}`;
// One request per URL and reload while it is in flight. React mounts twice in
// development; aborting the first fetch showed up as a red, failed request.
const pendingPages = new Map<string, Promise<StallOrderPage>>();
function loadStallOrderPage(url: string, reload: string) {
  const key = `${reload}|${url}`;
  let pending = pendingPages.get(key);
  if (!pending) {
    pending = fetch(url, { cache: "no-store" })
      .then((response) => readApiResponse<StallOrderPage>(response))
      .finally(() => pendingPages.delete(key));
    pendingPages.set(key, pending);
  }
  return pending;
}
export function StallOrderHistory({
  ownerId,
  refreshKey,
  onChanged,
  initialQuery = "",
  renderToolbar,
  detailOnly = false,
}: {
  ownerId: string;
  refreshKey: number;
  onChanged: () => void;
  initialQuery?: string;
  renderToolbar?: (search: ReactNode) => ReactNode;
  detailOnly?: boolean;
}) {
  const [query, setQuery] = useNavigationState(
    `stall-history:${ownerId}:${initialQuery}:query`,
    initialQuery,
  );
  const [start, setStart] = useNavigationState(
    `stall-history:${ownerId}:${initialQuery}:start`,
    "",
  );
  const [end, setEnd] = useNavigationState(
    `stall-history:${ownerId}:${initialQuery}:end`,
    "",
  );
  const [status, setStatus] = useNavigationState(
    `stall-history:${ownerId}:${initialQuery}:status`,
    "all",
  );
  const [filters, setFilters] = useNavigationState(
    `stall-history:${ownerId}:${initialQuery}:filters`,
    {
      query: initialQuery,
      start: "",
      end: "",
      status: "all",
      page: 1,
    },
  );
  const [version, setVersion] = useState(0);
  const [data, setData] = useNavigationState<StallOrderPage | null>(
    `stall-history:${ownerId}:${initialQuery}:data`,
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<StallOrder | null>(null);
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) =>
        current.query === query.trim()
          ? current
          : { ...current, query: query.trim(), page: 1 },
      );
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [query, setFilters]);
  useEffect(() => {
    // Late answers are ignored, not aborted, so a newer search always wins.
    let stale = false;
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const result = await loadStallOrderPage(
          `/api/checkout/orders?${new URLSearchParams({ ownerId, ...filters, page: String(filters.page) })}`,
          `${version}:${refreshKey}`,
        );
        if (!stale) {
          if (filters.page > 1 && result.orders.length === 0)
            setFilters((current) => ({
              ...current,
              page: Math.max(1, Math.ceil(result.total / result.pageSize)),
            }));
          else setData(result);
        }
      } catch (cause) {
        if (!stale)
          setError(cause instanceof Error ? cause.message : "訂單讀取失敗");
      } finally {
        if (!stale) setLoading(false);
      }
    })();
    return () => {
      stale = true;
    };
  }, [ownerId, filters, version, refreshKey, setFilters, setData]);
  async function cancel(order: StallOrder) {
    if (
      busyId ||
      loading ||
      !window.confirm(
        `確定撤銷 ${order.orderNo}（${money(order.total)}）？將退回庫存與商品碼，並從攤位營收扣除。原訂單紀錄會保留。`,
      )
    )
      return;
    setBusyId(order.id);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch(`/api/checkout/orders/${order.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId, revision: order.revision }),
      });
      await readApiResponse(response);
      setNotice(`${order.orderNo} 已撤銷，庫存與商品碼已復原。`);
      onChanged();
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "撤銷失敗，請重新查找訂單確認目前狀態",
      );
    } finally {
      setBusyId(null);
      setVersion((value) => value + 1);
    }
  }
  const selected =
    data?.orders.find((order) => order.id === selectedId) ?? data?.orders[0];
  const detail = selected && (
    <article
      key={selected.id}
      className={styles.order}
      aria-label={`攤位訂單 ${selected.orderNo}`}
    >
      <div className={styles.head}>
        <div>
          <b>{selected.orderNo}</b>
          <p suppressHydrationWarning>
            {formatTaipeiDateTime(selected.createdAt)}
          </p>
        </div>
        <span
          className={
            selected.status === "cancelled" ? "pill amber" : "pill green"
          }
        >
          {selected.status === "cancelled" ? "已撤銷" : "已結帳"}
        </span>
      </div>
      <details>
        <summary>
          共 {selected.items.reduce((sum, item) => sum + item.quantity, 0)} 件 ·
          查看商品明細
        </summary>
        <OrderItems
          items={selected.items.map((item) => ({
            key: item.id,
            name: item.name,
            quantity: item.quantity,
            amount: money(item.unitPrice * item.quantity),
            description: item.productId ? item.sku : "手動輸入",
          }))}
          total={money(selected.total)}
        />
      </details>
      <p className={styles.text}>
        收款方式：{stallPaymentLabel(selected.paymentMethod)} · 折抵：
        {money(selected.discount ?? 0)}
      </p>
      {selected.note && <p className={styles.text}>備註：{selected.note}</p>}
      <div className={styles.head}>
        <strong className={styles.amount}>
          {selected.status === "cancelled" ? "原訂單金額 " : "訂單金額 "}
          {money(selected.total)}
        </strong>
        <div className={styles.actions}>
          {selected.settled && <span className="pill">已納入結算</span>}
          {selected.status === "packed" &&
            !selected.settled &&
            (selected.items.some((item) => !item.productId) ? (
              <span>含手動品項，無法透過掃碼功能編輯或撤銷</span>
            ) : (
              <>
                <button
                  type="button"
                  className="outline"
                  disabled={loading || Boolean(busyId)}
                  onClick={() => {
                    setEditing(selected);
                    setNotice("");
                    setActionError("");
                  }}
                >
                  <Pencil size={15} />
                  編輯訂單
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={loading || Boolean(busyId)}
                  onClick={() => void cancel(selected)}
                >
                  <RotateCcw size={15} />
                  {busyId === selected.id ? "復原中…" : "撤銷並復原"}
                </button>
              </>
            ))}
        </div>
      </div>
    </article>
  );
  const search = (
    <SearchField
      shortcut
      className="w-full"
      value={query}
      onChange={setQuery}
      label="訂單或商品"
      placeholder="訂單編號、商品編號或名稱"
      maxLength={100}
      onSearch={() =>
        setFilters({ query: query.trim(), start, end, status, page: 1 })
      }
    />
  );
  return (
    <>
      {!detailOnly &&
        (renderToolbar ? (
          renderToolbar(search)
        ) : (
          <div className={styles.search}>{search}</div>
        ))}
      <section
        id="stall-order-history"
        className={detailOnly ? styles.inlineDetails : styles.card}
        aria-label="攤位訂單查找與管理"
        aria-busy={loading}
      >
        {!detailOnly && (
          <div className={styles.historyHeader}>
            <form
              className={styles.filters}
              onSubmit={(event) => {
                event.preventDefault();
                setFilters({
                  query: query.trim(),
                  start,
                  end,
                  status,
                  page: 1,
                });
              }}
            >
              <label className="field">
                <span>開始日期</span>
                <input
                  type="date"
                  value={start}
                  max={end || undefined}
                  onChange={(event) => setStart(event.target.value)}
                />
              </label>
              <label className="field">
                <span>結束日期</span>
                <input
                  type="date"
                  value={end}
                  min={start || undefined}
                  onChange={(event) => setEnd(event.target.value)}
                />
              </label>
              <label className="field">
                <span>訂單狀態</span>
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="all">全部訂單</option>
                  <option value="completed">已結帳</option>
                  <option value="cancelled">已撤銷</option>
                </select>
              </label>
              <div className={styles.filterActions}>
                <button
                  type="submit"
                  className="primary"
                  disabled={Boolean(busyId)}
                >
                  <Search size={16} />
                  查找訂單
                </button>
                <RefreshButton
                  label="重新載入攤位訂單"
                  loading={loading}
                  onClick={() => setVersion((value) => value + 1)}
                  disabled={Boolean(busyId)}
                />
              </div>
            </form>
          </div>
        )}
        <div className={styles.results}>
          {notice && (
            <p role="status" className={styles.notice}>
              {notice}
            </p>
          )}
          {(error || actionError) && (
            <ErrorMessage className={styles.error}>
              {error || actionError}
            </ErrorMessage>
          )}
          {loading && <LoadingState text="正在讀取訂單…" />}
          {!loading && !error && data?.orders.length === 0 && (
            <div className={styles.empty} role="status">
              <strong>找不到符合條件的攤位訂單</strong>
            </div>
          )}
          {detailOnly ? (
            detail
          ) : (
            <CustomerDetailsLayout
              selectedKey={selected?.id}
              disabled={loading || Boolean(busyId)}
              list={
                <section aria-label="攤位訂單清單" className="min-w-0">
                  <h3 className="mb-3 mt-0 text-[16px] text-dark">
                    攤位訂單 · {data?.total ?? 0} 筆
                  </h3>
                  <CustomerList
                    rows={(data?.orders ?? []).map((order) => ({
                      key: order.id,
                      name: order.orderNo,
                      amount: money(order.total),
                      status:
                        order.status === "cancelled" ? "已撤銷" : "已結帳",
                      statusClassName:
                        order.status === "cancelled"
                          ? "bg-light text-muted"
                          : "bg-success-soft text-success",
                      description: `${formatTaipeiDateTime(order.createdAt)} · ${order.items.reduce((sum, item) => sum + item.quantity, 0)} 件 · ${stallPaymentLabel(order.paymentMethod)}`,
                    }))}
                    selectedKey={selected?.id}
                    onSelect={setSelectedId}
                    disabled={loading || Boolean(busyId)}
                  />
                </section>
              }
            >
              {detail}
            </CustomerDetailsLayout>
          )}
        </div>
        {!detailOnly && data && (
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            disabled={loading}
            onPageChange={(page) =>
              setFilters((current) => ({ ...current, page }))
            }
          />
        )}
        {editing && (
          <StallOrderEditor
            key={editing.id}
            ownerId={ownerId}
            order={editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              setNotice("訂單已更新，金額、庫存與商品碼已同步調整。");
              setVersion((value) => value + 1);
              onChanged();
            }}
          />
        )}
      </section>
    </>
  );
}
