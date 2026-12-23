"use client";
import { useDeadlineClock } from "@/hooks/useDeadlineClock";
import { hasClaimFormDeadlinePassed } from "@/lib/claim-form-availability";
import { CustomerNameEditor } from "@/components/order-management/CustomerNameEditor";
import { type ClaimProductTotalsProduct } from "./ClaimProductTotals";

import { ClaimProcurementPanel } from "./ClaimProcurementPanel";

import { ErrorMessage } from "@/components/ui/ErrorMessage";

import { RefreshButton } from "@/components/ui/RefreshButton";

import { useBackAction } from "@/components/navigation/BackNavigation";
import { useMemo, useState, type ReactNode } from "react";
import {
  Check,
  Clipboard,
  ExternalLink,
  Phone,
  Settings2,
  Users,
} from "lucide-react";

import {
  CLAIM_PAYMENT_STATUS_LABELS,
  formatTaipeiDateTime,
  type ClaimFormManagement,
  getClaimSubmissionTotal,
  getClaimSubmissionOutstandingAmount,
  type ClaimSubmission,
  type ClaimPaymentStatus,
} from "@/lib/claims";
import { AvailabilitySwitch } from "@/components/order-management/AvailabilitySwitch";
import { RemoveRecordButton } from "@/components/order-management/RemoveRecordButton";
import { CustomerDetailsLayout } from "@/components/order-management/CustomerDetailsLayout";
import { Pagination } from "@/components/ui/Pagination";
import {
  CustomerList,
  type CustomerListEntry,
} from "@/components/order-management/CustomerList";
import { sortNewestFirst } from "@/lib/newest-first";
import { OrderContactDetails } from "@/components/order-management/OrderContactDetails";
import { OrderItems } from "@/components/order-management/OrderItems";
import { PaymentHistory } from "@/components/order-management/PaymentHistory";
import { PaymentSection } from "@/components/order-management/PaymentSection";
import {
  PaymentRecordEditor,
  type PaymentEditorValues,
} from "@/components/order-management/PaymentRecordEditor";
import type { Order, Product } from "@/lib/types";

export interface ClaimSubmissionsViewProps {
  additionalEntries?: CustomerListEntry[];
  procurementContent?: ReactNode;
  ownerId: string;
  fixedView?: "customers" | "procurement";
  renderFulfillment?: (submission: ClaimSubmission) => ReactNode;
  data: ClaimFormManagement;
  loading: boolean;
  orders: Order[];
  products?: Product[];
  customerPhone: string;
  publicPath: string;
  isOpen: boolean;
  onToggleOpen: () => Promise<void>;
  onNavigateToSettings: () => void;
  onClearCustomerSearch: () => Promise<void>;
  searchControls?: ReactNode;
  onReload: (page?: number) => Promise<void>;
  onDeleteSubmission: (
    submissionId: number,
    formId: number,
    source: ClaimSubmission["source"],
    expectedUpdatedAt?: string,
  ) => Promise<void>;
  onDownloadSummary: () => void;
  downloadingSummary?: boolean;
  onRecordPayment: (input: {
    source: ClaimSubmission["source"];
    submissionId: number;
    amount: number;
    transferredAt: string;
    payerAccountLastFive: string;
    note: string;
  }) => Promise<void>;
  onNavigateToCustomerCheckout?: (phone: string) => void;
}

function productOrdersPath(
  formId: number | undefined,
  product: ClaimProductTotalsProduct,
  payment: "all" | "unpaid" | "paid",
) {
  const params = new URLSearchParams({
    source: "claim",
    claimForm: String(formId ?? ""),
    productId: product.productId ?? "",
    sku: product.sku,
    productName: product.name,
    payment,
  });
  return `/orders?${params}`;
}

const PAYMENT_STATUS_ACTIVE_STYLES: Record<ClaimPaymentStatus, string> = {
  pending: "border-muted/50 bg-light text-dark",
  half_paid: "border-accent/40 bg-accent-soft text-accent-strong",
  paid: "border-success/35 bg-success-soft text-success",
};

export function ClaimSubmissionsView({
  procurementContent,
  additionalEntries = [],
  ownerId,
  data,
  fixedView,
  renderFulfillment,
  loading,
  orders,
  products = [],
  customerPhone,
  publicPath,
  isOpen,
  onToggleOpen,
  onNavigateToSettings,
  onClearCustomerSearch,
  searchControls,
  onReload,
  onDeleteSubmission,
  onRecordPayment,
  onNavigateToCustomerCheckout,
}: ClaimSubmissionsViewProps) {
  const deadlineNow = useDeadlineClock([data.form?.closesAt]);
  const deadlinePassed = hasClaimFormDeadlinePassed(
    data.form?.closesAt,
    deadlineNow,
  );
  const [selectedView, setView] = useState<"customers" | "procurement">(
    "customers",
  );
  const view = fixedView ?? selectedView;
  const [selection, setSelection] = useState<{
    scope: string;
    key: string;
  } | null>(null);
  const selectionScope = `${data.form?.id}:${customerPhone}:${data.pagination.page}`;
  const recordKey = (record: ClaimSubmission) =>
    `${record.source}:${record.id}`;
  // Stall orders and submissions share one list, newest first.
  const orderedListKeys = sortNewestFirst(
    [
      ...additionalEntries.map((entry) => ({
        key: entry.row.key,
        time: entry.sortTime,
      })),
      ...data.submissions.map((record) => ({
        key: recordKey(record),
        time: record.createdAt,
      })),
    ],
    (item) => item.time,
  ).map((item) => item.key);
  const listPosition = new Map(
    orderedListKeys.map((key, index) => [key, index]),
  );
  const selectedKey =
    selection?.scope === selectionScope ? selection.key : orderedListKeys[0];
  const selectedExtra = additionalEntries.find(
    (entry) => entry.row.key === selectedKey,
  );
  const selected =
    selectedExtra || selectedKey === ""
      ? undefined
      : (data.submissions.find((record) => recordKey(record) === selectedKey) ??
        data.submissions[0]);
  const activeKey = selectedExtra?.row.key ?? (selected && recordKey(selected));
  const fulfillmentOrder =
    selected &&
    orders.find((order) =>
      selected.source === "claim"
        ? order.claimSubmissionId === selected.id
        : order.bundleClaimOrderId === selected.id,
    );
  function productImages(productId?: string, sku?: string) {
    const product = productId
      ? products.find((product) => product.dbId === productId)
      : sku && sku !== "BUNDLE"
        ? products.find((product) => product.id === sku)
        : undefined;
    return {
      imageUrl: product?.thumbnail || product?.image,
      previewImageUrl: product?.image || product?.thumbnail,
    };
  }
  const fulfillmentStarted = Boolean(
    fulfillmentOrder?.items.some(
      (item) => item.packedQuantity > 0 || item.scannedQuantity > 0,
    ),
  );
  const [paymentEditor, setPaymentEditor] = useState<{
    key: string;
    scope: string;
    values: PaymentEditorValues;
  } | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);
  useBackAction({
    enabled: view === "customers" && Boolean(activeKey),
    priority: 40,
    onBack: () => setSelection({ scope: selectionScope, key: "" }),
  });
  useBackAction({
    enabled: !fixedView && view === "procurement",
    priority: 40,
    onBack: () => setView("customers"),
  });
  const money = (value: number) =>
    `$${value.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`;
  async function saveSelectedPayment() {
    if (
      !selected ||
      !paymentEditor ||
      savingPayment ||
      loading ||
      paymentEditor.scope !== selectionScope ||
      paymentEditor.key !== recordKey(selected)
    )
      return;
    const amount = Number(paymentEditor.values.amount);
    const outstanding = getClaimSubmissionOutstandingAmount(selected);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > outstanding ||
      (selected.source === "bundle" && Math.abs(amount - outstanding) > 0.001)
    ) {
      setPaymentError(
        selected.source === "bundle"
          ? "配單必須登記剩餘全額。"
          : "匯款金額須大於 0，且不可超過待付金額。",
      );
      return;
    }
    const transferredAt = new Date(paymentEditor.values.transferredAt);
    if (
      !Number.isFinite(transferredAt.getTime()) ||
      (paymentEditor.values.lastFive &&
        !/^\d{5}$/.test(paymentEditor.values.lastFive))
    ) {
      setPaymentError("請確認匯款時間與帳號末五碼。");
      return;
    }
    setSavingPayment(true);
    setPaymentError("");
    setPaymentMessage("");
    try {
      await onRecordPayment({
        source: selected.source,
        submissionId: selected.id,
        amount,
        transferredAt: transferredAt.toISOString(),
        payerAccountLastFive: paymentEditor.values.lastFive,
        note: paymentEditor.values.note.trim(),
      });
      setPaymentEditor(null);
      await onReload(data.pagination.page);
      setPaymentMessage("匯款紀錄已儲存。");
    } catch (error) {
      setPaymentError(
        error instanceof Error ? error.message : "匯款紀錄儲存失敗。",
      );
    } finally {
      setSavingPayment(false);
    }
  }
  const [copied, setCopied] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleteMessage, setDeleteMessage] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");

  const matchingOrders = useMemo(() => {
    if (!customerPhone) return [];
    return orders.filter((order) =>
      order.customerContact.replace(/\D/g, "").includes(customerPhone),
    );
  }, [customerPhone, orders]);

  async function copyLink() {
    if (!publicPath) return;
    const url = `${window.location.origin}${publicPath}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("複製以下訂購連結", url);
    }
  }

  async function handleToggle() {
    if (toggling || loading) return;
    if (
      isOpen &&
      !window.confirm(
        `確定暫停「${data.form?.title || "訂購頁"}」接收訂購？既有訂購紀錄會保留。`,
      )
    )
      return;
    setToggling(true);
    try {
      await onToggleOpen();
    } finally {
      setToggling(false);
    }
  }

  async function handleDeleteSubmission(
    submission: ClaimFormManagement["submissions"][number],
  ) {
    if (
      loading ||
      savingPayment ||
      deletingId !== null ||
      submission.payments.length > 0 ||
      submission.receivingCheckedAt ||
      submission.outboundCheckedAt ||
      orders.some(
        (order) =>
          (submission.source === "claim"
            ? order.claimSubmissionId === submission.id
            : order.bundleClaimOrderId === submission.id) &&
          order.items.some(
            (item) => item.packedQuantity > 0 || item.scannedQuantity > 0,
          ),
      )
    )
      return;
    const confirmed = window.confirm(
      `確定要移除「${submission.nickname}」的這筆${submission.source === "bundle" ? "配單" : "訂購"}嗎？\n\n活動：${submission.formTitle}\n確認編號：${submission.confirmationCode}\n總額：${money(getClaimSubmissionTotal(submission))}\n\n移除後無法復原，商品統計與對帳資料也會同步更新。`,
    );
    if (!confirmed) return;

    setDeletingId(submission.id);
    setDeleteError("");
    setDeleteMessage("");
    try {
      await onDeleteSubmission(
        submission.id,
        submission.formId,
        submission.source,
        submission.updatedAt,
      );
      const nextPage =
        data.submissions.length === 1 && data.pagination.page > 1
          ? data.pagination.page - 1
          : data.pagination.page;
      await onReload(nextPage);
      setDeleteMessage(`已移除「${submission.nickname}」的訂購明細。`);
    } catch (deleteSubmissionError) {
      setDeleteError(
        deleteSubmissionError instanceof Error
          ? deleteSubmissionError.message
          : "訂購明細移除失敗，請稍後再試。",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Share and Quick Action Banner */}
      {fixedView !== "customers" && (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 rounded-[8px] border border-line bg-white p-4 shadow-sm sm:p-5">
          <div className="min-w-0">
            <span className="eyebrow">前台連結與狀態</span>
            <h3 className="mb-0 mt-0.5 break-words text-[17px] font-bold text-dark">
              {data.form?.title || "未命名訂購頁"}
            </h3>
          </div>

          <AvailabilitySwitch
            compact
            label="接收訂購"
            enabled={isOpen && !deadlinePassed}
            busy={toggling}
            disabled={loading || deadlinePassed}
            enabledText="接收中"
            disabledText={deadlinePassed ? "已截止" : "已暫停"}
            onToggle={() => void handleToggle()}
          />
          {publicPath && (
            <p className="col-span-2 m-0 break-all font-mono text-[12px] text-muted">
              {publicPath}
            </p>
          )}
          <div className="col-span-2 flex flex-wrap items-center gap-2">
            {publicPath && (
              <>
                <button
                  type="button"
                  className="outline text-[13px]"
                  onClick={() => void copyLink()}
                >
                  {copied ? (
                    <Check size={15} className="text-success" />
                  ) : (
                    <Clipboard size={15} />
                  )}
                  {copied ? "已複製連結" : "複製連結"}
                </button>
                <a
                  className="outline inline-flex items-center gap-1.5 text-[13px] no-underline"
                  href={publicPath}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} />
                  預覽頁面
                </a>
              </>
            )}

            <button
              type="button"
              className="primary text-[13px]"
              onClick={onNavigateToSettings}
            >
              <Settings2 size={16} />
              商品設定
            </button>
          </div>
        </div>
      )}

      {!fixedView && (
        <div role="tablist" aria-label="訂購紀錄檢視" className="flex gap-2">
          {(
            [
              { key: "customers", label: "顧客清單" },
              { key: "procurement", label: "採購統計" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              role="tab"
              aria-selected={view === tab.key}
              type="button"
              className={view === tab.key ? "primary" : "outline"}
              onClick={() => setView(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {view === "customers" && searchControls}

      {customerPhone && (
        <section className="rounded-[8px] border border-line bg-white p-5 shadow-sm md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-primary-soft text-primary">
                <Phone size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <span className="eyebrow">顧客查詢結果</span>
                <h3 className="mb-0 mt-0.5 text-[17px] font-bold text-dark">
                  {customerPhone} 的訂購與訂單
                </h3>
                <p className="mb-0 mt-1 text-[12px] leading-5 text-muted">
                  找到 {data.pagination.total} 筆訂購、{matchingOrders.length}{" "}
                  筆正式訂單
                </p>
              </div>
            </div>
            <button
              type="button"
              className="outline min-h-8 px-3 py-1 text-[12px]"
              disabled={loading}
              onClick={() => void onClearCustomerSearch()}
            >
              結束查詢
            </button>
          </div>

          <div className="mt-5 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="m-0 text-[13px] font-bold text-dark">
                正式訂單 ({matchingOrders.length})
              </h4>
            </div>

            {matchingOrders.length ? (
              <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {matchingOrders.map((order) => (
                  <article
                    key={order.dbId}
                    className="rounded-[8px] border border-line bg-light/30 p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <strong className="block truncate text-[13px] text-dark">
                          {order.customer}
                        </strong>
                        <code className="mt-0.5 block text-[10px] text-muted">
                          {order.id}
                        </code>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted">
                        {order.createdAt}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {order.items.map((item) => (
                        <span
                          key={item.orderItemId}
                          className="rounded-md bg-white px-2 py-1 text-[11px] text-default"
                        >
                          {item.name} × {item.quantity}
                        </span>
                      ))}
                    </div>
                    <p className="mb-0 mt-2 text-[11px] text-muted">
                      {order.payment} · {order.status}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mb-0 mt-2 rounded-[8px] bg-light px-3 py-3 text-[12px] text-muted">
                查無這支電話的正式訂單。
              </p>
            )}
          </div>
        </section>
      )}

      {view === "procurement" ? (
        <>
          {data.form && (
            <ClaimProcurementPanel
              ownerId={ownerId}
              formId={data.form.id}
              formTitle={data.form.title}
              showProductTotals
              catalog={products}
              onClosed={() => onReload()}
              getOrdersPath={(product, payment) =>
                productOrdersPath(data.form?.id, product, payment)
              }
            />
          )}
          {procurementContent}
        </>
      ) : (
        <CustomerDetailsLayout
          selectedKey={activeKey}
          disabled={loading || savingPayment || deletingId !== null}
          list={
            <section aria-label="訂購顧客清單" className="min-w-0">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="m-0 text-[16px] text-dark">
                  {fixedView === "customers" ? "訂購清單" : "顧客清單"} ·{" "}
                  {data.pagination.total} 筆
                </h3>
                <RefreshButton
                  label="重新整理訂購紀錄"
                  loading={loading}
                  onClick={() => void onReload(data.pagination.page)}
                  disabled={loading || savingPayment}
                />
              </div>
              <CustomerList
                rows={[
                  ...additionalEntries.map((entry) => entry.row),
                  ...data.submissions.map((record) => ({
                    key: recordKey(record),
                    name: record.nickname,
                    amount: money(getClaimSubmissionTotal(record)),
                    status:
                      record.payments.length > 0 &&
                      getClaimSubmissionOutstandingAmount(record) > 0
                        ? "部分付款"
                        : CLAIM_PAYMENT_STATUS_LABELS[record.paymentStatus],
                    statusClassName:
                      PAYMENT_STATUS_ACTIVE_STYLES[record.paymentStatus],
                    description:
                      fixedView === "customers"
                        ? `${record.source === "bundle" ? "配單" : "預售訂購"} · ${record.confirmationCode} · ${record.formTitle}`
                        : customerPhone
                          ? record.formTitle
                          : undefined,
                  })),
                ].sort(
                  (a, b) =>
                    (listPosition.get(a.key) ?? 0) -
                    (listPosition.get(b.key) ?? 0),
                )}
                selectedKey={activeKey}
                disabled={loading || savingPayment || deletingId !== null}
                onSelect={(key) => {
                  setSelection({ scope: selectionScope, key });
                  setPaymentEditor(null);
                  setPaymentError("");
                  setPaymentMessage("");
                }}
              />
              {!data.submissions.length && !additionalEntries.length && (
                <p className="py-8 text-center text-[13px] text-muted">
                  目前沒有符合條件的訂購紀錄。
                </p>
              )}
              {data.pagination.totalPages > 1 && (
                <Pagination
                  page={data.pagination.page}
                  pageSize={data.pagination.pageSize}
                  total={data.pagination.total}
                  disabled={loading || savingPayment || deletingId !== null}
                  onPageChange={onReload}
                />
              )}
            </section>
          }
        >
          <section
            aria-label="訂購明細"
            className="min-w-0 rounded-[8px] border border-line bg-white p-5 lg:sticky lg:top-4 md:p-6"
          >
            {selectedExtra ? (
              selectedExtra.detail
            ) : !selected ? (
              <p className="py-12 text-center text-[13px] text-muted">
                尚未選擇顧客
              </p>
            ) : (
              <>
                <OrderContactDetails
                  badge={
                    <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary">
                      {selected.paymentStatus === "half_paid" &&
                      selected.payments.length > 0
                        ? "部分付款"
                        : CLAIM_PAYMENT_STATUS_LABELS[selected.paymentStatus]}
                    </span>
                  }
                  name={selected.nickname}
                  nameActions={
                    <CustomerNameEditor
                      key={`name:${selected.source}:${selected.id}:${selected.nickname}`}
                      ownerId={ownerId}
                      source={selected.source}
                      recordId={selected.id}
                      name={selected.nickname}
                      disabled={loading}
                      onSaved={() => onReload(data.pagination.page)}
                    />
                  }
                  phone={selected.phone}
                  notes={selected.notes}
                  metadata={
                    <>
                      <p className="m-0">活動：{selected.formTitle}</p>
                      <p className="m-0 font-mono">
                        確認編號：{selected.confirmationCode}
                      </p>
                      <p className="m-0">
                        確認時間：{formatTaipeiDateTime(selected.createdAt)}
                      </p>
                    </>
                  }
                  actions={
                    onNavigateToCustomerCheckout && (
                      <button
                        type="button"
                        className="outline min-h-8 text-[11px]"
                        onClick={() =>
                          onNavigateToCustomerCheckout(selected.phone)
                        }
                      >
                        <Users size={12} />
                        跨表單對帳
                      </button>
                    )
                  }
                />
                {renderFulfillment?.(selected)}
                <OrderItems
                  items={
                    fulfillmentOrder?.items.length
                      ? fulfillmentOrder.items.map((item) => ({
                          ...productImages(item.productId, item.sku),
                          key: item.orderItemId,
                          name: item.name,
                          quantity: item.quantity,
                          amount: money(item.unitPrice * item.quantity),
                          description: `已包 ${item.packedQuantity}／${item.quantity} 件`,
                        }))
                      : selected.items.map((item) => ({
                          ...productImages(item.productId, item.sku),
                          key: String(item.id),
                          name: item.name,
                          quantity: item.quantity,
                          amount: money(item.unitPrice * item.quantity),
                        }))
                  }
                  total={money(getClaimSubmissionTotal(selected))}
                />
                <PaymentSection
                  simple
                  actions={
                    getClaimSubmissionOutstandingAmount(selected) > 0 && (
                      <button
                        type="button"
                        className="primary min-h-9 text-[12px]"
                        disabled={loading || savingPayment}
                        onClick={() => {
                          const date = new Date();
                          setPaymentEditor({
                            key: recordKey(selected),
                            scope: selectionScope,
                            values: {
                              amount: String(
                                getClaimSubmissionOutstandingAmount(selected),
                              ),
                              transferredAt: new Date(
                                date.getTime() -
                                  date.getTimezoneOffset() * 60000,
                              )
                                .toISOString()
                                .slice(0, 16),
                              lastFive: "",
                              note: "",
                            },
                          });
                          setPaymentError("");
                        }}
                      >
                        登記匯款
                      </button>
                    )
                  }
                >
                  <PaymentHistory
                    simple
                    records={selected.payments.map((payment) => ({
                      key: String(payment.id),
                      amount: money(payment.amount),
                      transferredAt: formatTaipeiDateTime(
                        payment.transferredAt,
                      ),
                      lastFive: payment.payerAccountLastFive,
                    }))}
                  />
                  {paymentEditor?.key === recordKey(selected) &&
                    paymentEditor.scope === selectionScope && (
                      <div className="mt-3">
                        <PaymentRecordEditor
                          values={paymentEditor.values}
                          onChange={(values) =>
                            setPaymentEditor({ ...paymentEditor, values })
                          }
                          amountReadOnly={selected.source === "bundle"}
                          maximumAmount={getClaimSubmissionOutstandingAmount(
                            selected,
                          )}
                          presets={
                            selected.source === "claim"
                              ? [
                                  {
                                    label: "剩餘全額",
                                    amount:
                                      getClaimSubmissionOutstandingAmount(
                                        selected,
                                      ),
                                  },
                                  {
                                    label: "剩餘一半",
                                    amount:
                                      Math.round(
                                        getClaimSubmissionOutstandingAmount(
                                          selected,
                                        ) * 50,
                                      ) / 100,
                                  },
                                ]
                              : undefined
                          }
                          saving={savingPayment}
                          onSubmit={() => void saveSelectedPayment()}
                          onCancel={() => setPaymentEditor(null)}
                        />
                      </div>
                    )}
                </PaymentSection>
                <div className="mt-4 border-t border-line pt-3">
                  <RemoveRecordButton
                    ariaLabel={`移除 ${selected.nickname} 的${selected.source === "bundle" ? "配單" : "訂購明細"}`}
                    busy={deletingId === selected.id}
                    disabled={
                      loading ||
                      savingPayment ||
                      deletingId !== null ||
                      selected.payments.length > 0 ||
                      fulfillmentStarted ||
                      Boolean(
                        selected.receivingCheckedAt ||
                          selected.outboundCheckedAt,
                      )
                    }
                    reason={
                      fulfillmentStarted
                        ? "這筆訂購已開始掃描或包貨，不能移除。"
                        : selected.payments.length > 0
                          ? "請先至跨表單對帳撤銷匯款紀錄，再移除這筆紀錄。"
                          : selected.receivingCheckedAt ||
                              selected.outboundCheckedAt
                            ? "請先至配單管理撤銷入出庫核對，再移除。"
                            : undefined
                    }
                    onClick={() => void handleDeleteSubmission(selected)}
                  />
                </div>
              </>
            )}
            {(deleteError || paymentError) && (
              <ErrorMessage className="mt-3 text-[12px] text-danger">
                {deleteError || paymentError}
              </ErrorMessage>
            )}
            {(deleteMessage || paymentMessage) && (
              <p role="status" className="mt-3 text-[12px] text-success">
                {deleteMessage || paymentMessage}
              </p>
            )}
          </section>
        </CustomerDetailsLayout>
      )}
    </div>
  );
}
