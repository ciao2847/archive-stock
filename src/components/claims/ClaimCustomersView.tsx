"use client";
import type { Order, Product } from "@/lib/types";
import { OrderContactDetails } from "@/components/order-management/OrderContactDetails";
import { OrderItems } from "@/components/order-management/OrderItems";
import { PaymentSection } from "@/components/order-management/PaymentSection";
import { PaymentHistory } from "@/components/order-management/PaymentHistory";
import { FulfillmentActions } from "@/components/orders/FulfillmentActions";
import {
  CustomerList,
  type CustomerListEntry,
} from "@/components/order-management/CustomerList";
import { sortNewestFirst } from "@/lib/newest-first";
import { CustomerDetailsLayout } from "@/components/order-management/CustomerDetailsLayout";
import { CustomerNameEditor } from "@/components/order-management/CustomerNameEditor";

import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Spinner } from "@/components/ui/Spinner";

import { RefreshButton } from "@/components/ui/RefreshButton";

import { SearchField } from "@/components/ui/SearchField";
import { useMemo, useState } from "react";
import { RemoveRecordButton } from "@/components/order-management/RemoveRecordButton";
import { PaymentRecordEditor } from "@/components/order-management/PaymentRecordEditor";
import { Check, Copy, Trash2, Users } from "lucide-react";

import {
  CLAIM_PAYMENT_STATUS_LABELS,
  formatCustomerClaimLineSummary,
  formatTaipeiDateTime,
  getClaimSubmissionOutstandingAmount,
  getClaimSubmissionPaidAmount,
  getClaimSubmissionTotal,
  groupClaimSubmissionsByCustomer,
  type ClaimSubmission,
  type ClaimTransferAccount,
  type CustomerClaimGroup,
} from "@/lib/claims";

export interface ClaimCustomersViewProps {
  ownerId: string;
  additionalEntries?: CustomerListEntry[];
  onFindCustomer?: (phone: string) => void;
  products?: Product[];
  orders?: Order[];
  onPackOrder?: (order: Order) => void;
  onReloadFulfillment?: () => Promise<void>;
  submissions: ClaimSubmission[];
  loading: boolean;
  inventoryName: string;
  officialLineId?: string;
  transferAccount?: ClaimTransferAccount;
  onRecordPayment: (input: {
    source: ClaimSubmission["source"];
    submissionId: number;
    amount: number;
    transferredAt: string;
    payerAccountLastFive: string;
    note: string;
  }) => Promise<void>;
  onDeletePayment: (
    paymentId: number,
    submission: ClaimSubmission,
  ) => Promise<void>;
  onDeleteSubmission: (
    submissionId: number,
    formId: number,
    source: ClaimSubmission["source"],
    expectedUpdatedAt?: string,
  ) => Promise<void>;
  onReload: () => Promise<void>;
  initialSearchQuery?: string;
}

function localDateTimeInputValue(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function ClaimCustomersView({
  ownerId,
  additionalEntries = [],
  onFindCustomer,
  products = [],
  orders = [],
  onPackOrder,
  onReloadFulfillment,
  submissions,
  loading,
  inventoryName,
  officialLineId,
  transferAccount,
  onRecordPayment,
  onDeletePayment,
  onDeleteSubmission,
  onReload,
  initialSearchQuery = "",
}: ClaimCustomersViewProps) {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [statusFilter, setStatusFilter] = useState<
    "unsettled" | "paid" | "all"
  >("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingSubmissionKey, setDeletingSubmissionKey] = useState<
    string | null
  >(null);
  const [paymentEditorSubmissionKey, setPaymentEditorSubmissionKey] = useState<
    string | null
  >(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentTransferredAt, setPaymentTransferredAt] = useState(
    localDateTimeInputValue,
  );
  const [paymentLastFive, setPaymentLastFive] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = useState<number | null>(
    null,
  );
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string>();
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const submissionKey = (submission: ClaimSubmission) =>
    `${submission.source}:${submission.id}`;

  const allGroups = useMemo(
    () => groupClaimSubmissionsByCustomer(submissions),
    [submissions],
  );

  const stats = useMemo(() => {
    let unsettledCustomerCount = 0;
    let unsettledAmount = 0;
    let paidCustomerCount = 0;
    let totalItems = 0;

    for (const group of allGroups) {
      totalItems += group.totalQuantity;
      if (group.status === "paid") {
        paidCustomerCount++;
      } else {
        unsettledCustomerCount++;
        unsettledAmount += group.unsettledAmount;
      }
    }

    const owing = additionalEntries.filter(
      (entry) => (entry.unpaidAmount ?? 0) > 0,
    );
    return {
      totalCustomers: allGroups.length + additionalEntries.length,
      unsettledCustomerCount: unsettledCustomerCount + owing.length,
      unsettledAmount:
        unsettledAmount +
        owing.reduce((sum, entry) => sum + (entry.unpaidAmount ?? 0), 0),
      paidCustomerCount:
        paidCustomerCount +
        additionalEntries.filter(
          (entry) =>
            entry.row.status !== "已撤銷" && !((entry.unpaidAmount ?? 0) > 0),
        ).length,
      totalItems,
    };
  }, [allGroups, additionalEntries]);

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allGroups.filter((group) => {
      // Status filter
      if (statusFilter === "unsettled" && group.status === "paid") return false;
      if (statusFilter === "paid" && group.status !== "paid") return false;

      // Text search filter
      if (!query) return true;
      const cleanPhone = group.phone.replace(/\D/g, "");
      const cleanQuery = query.replace(/\D/g, "");
      const matchPhone = cleanQuery && cleanPhone.includes(cleanQuery);
      const matchNickname = group.nickname.toLowerCase().includes(query);
      // 喊單、配單轉成的正式訂單編號（HD-…）也能搜到這位客人。
      const matchFormOrItem = group.submissions.some(
        (sub) =>
          orders.some(
            (order) =>
              (sub.source === "bundle"
                ? order.bundleClaimOrderId === sub.id
                : order.claimSubmissionId === sub.id) &&
              order.id.toLowerCase().includes(query),
          ) ||
          sub.confirmationCode.toLowerCase().includes(query) ||
          sub.formTitle.toLowerCase().includes(query) ||
          sub.items.some((item) => item.name.toLowerCase().includes(query)),
      );

      return matchPhone || matchNickname || matchFormOrItem;
    });
  }, [allGroups, orders, searchQuery, statusFilter]);

  const filteredAdditionalEntries = additionalEntries.filter((entry) => {
    const owing = (entry.unpaidAmount ?? 0) > 0;
    if (statusFilter === "unsettled" && !owing) return false;
    if (statusFilter === "paid" && (owing || entry.row.status === "已撤銷"))
      return false;
    const query = searchQuery.trim().toLocaleLowerCase();
    return (
      !query ||
      [entry.row.name, entry.row.description, entry.searchText].some((text) =>
        text?.toLocaleLowerCase().includes(query),
      )
    );
  });
  // Stall orders and customers share one list, newest activity first.
  const orderedListKeys = sortNewestFirst(
    [
      ...filteredAdditionalEntries.map((entry) => ({
        key: entry.row.key,
        time: entry.sortTime,
      })),
      ...filteredGroups.map((group) => ({
        key: group.customerKey,
        time: group.latestCreatedAt,
      })),
    ],
    (item) => item.time,
  ).map((item) => item.key);
  const activeCustomerKey = selectedCustomerKey ?? orderedListKeys[0];
  const listPosition = new Map(
    orderedListKeys.map((key, index) => [key, index]),
  );
  const selectedExtra = filteredAdditionalEntries.find(
    (entry) => entry.row.key === activeCustomerKey,
  );
  const selectedGroup = selectedExtra
    ? undefined
    : (filteredGroups.find(
        (group) => group.customerKey === activeCustomerKey,
      ) ?? filteredGroups[0]);
  const activeKey = selectedExtra?.row.key ?? selectedGroup?.customerKey;
  const busy =
    loading ||
    savingPayment ||
    deletingPaymentId !== null ||
    deletingSubmissionKey !== null;

  async function handleCopyLineSummary(group: CustomerClaimGroup) {
    const text = formatCustomerClaimLineSummary({
      storeName: inventoryName,
      group,
      officialLineId,
      transferAccount,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(group.customerKey);
      setActionMessage(`已複製「${group.nickname}」的 LINE 訂購對帳單！`);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      window.prompt("請複製以下對帳文字：", text);
    }
  }

  function openPaymentEditor(submission: ClaimSubmission) {
    setPaymentEditorSubmissionKey(submissionKey(submission));
    setPaymentAmount(String(getClaimSubmissionOutstandingAmount(submission)));
    setPaymentTransferredAt(localDateTimeInputValue());
    setPaymentLastFive("");
    setPaymentNote("");
    setActionError("");
  }

  async function handleRecordPayment(submission: ClaimSubmission) {
    const amount = Number(paymentAmount);
    const outstanding = getClaimSubmissionOutstandingAmount(submission);
    if (
      submission.source === "bundle" &&
      Math.abs(amount - outstanding) > 0.001
    ) {
      setActionError(`配單只能登記全額 $${outstanding.toLocaleString()}。`);
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding) {
      setActionError(
        `匯款金額須大於 0，且不可超過待付餘額 $${outstanding.toLocaleString()}。`,
      );
      return;
    }
    if (paymentLastFive && !/^\d{5}$/.test(paymentLastFive)) {
      setActionError("帳號末五碼須為 5 位數字，或留空。");
      return;
    }

    setSavingPayment(true);
    setActionError("");
    setActionMessage("");
    try {
      await onRecordPayment({
        source: submission.source,
        submissionId: submission.id,
        amount,
        transferredAt: new Date(paymentTransferredAt).toISOString(),
        payerAccountLastFive: paymentLastFive,
        note: paymentNote.trim(),
      });
      await onReload();
      setPaymentEditorSubmissionKey(null);
      setActionMessage(
        `已登記「${submission.nickname}」匯款 $${amount.toLocaleString()}。`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "匯款紀錄新增失敗，請稍後再試。",
      );
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleDeletePayment(
    submission: ClaimSubmission,
    paymentId: number,
    amount: number,
  ) {
    if (
      !window.confirm(
        `確定要刪除這筆 $${amount.toLocaleString()} 的匯款紀錄嗎？`,
      )
    ) {
      return;
    }
    setDeletingPaymentId(paymentId);
    setActionError("");
    setActionMessage("");
    try {
      await onDeletePayment(paymentId, submission);
      await onReload();
      setActionMessage("匯款紀錄已刪除，待付餘額已重新計算。");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "匯款紀錄刪除失敗，請稍後再試。",
      );
    } finally {
      setDeletingPaymentId(null);
    }
  }

  async function handleDeleteSubmission(submission: ClaimSubmission) {
    if (
      loading ||
      savingPayment ||
      deletingSubmissionKey !== null ||
      deletingPaymentId !== null ||
      submission.payments.length > 0 ||
      submission.receivingCheckedAt ||
      submission.outboundCheckedAt
    )
      return;
    const confirmed = window.confirm(
      `確定要刪除「${submission.nickname}」在「${submission.formTitle}」的這筆${submission.source === "bundle" ? "配單" : "訂購"}嗎？\n\n確認編號：${submission.confirmationCode}\n總額：$${getClaimSubmissionTotal(submission).toLocaleString()}\n刪除後無法復原，商品統計與對帳資料也會同步更新。`,
    );
    if (!confirmed) return;

    setDeletingSubmissionKey(submissionKey(submission));
    setActionError("");
    setActionMessage("");
    try {
      await onDeleteSubmission(
        submission.id,
        submission.formId,
        submission.source,
        submission.updatedAt,
      );
      await onReload();
      setActionMessage(
        `已刪除「${submission.nickname}」在「${submission.formTitle}」的訂購明細。`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "訂購明細刪除失敗，請稍後再試。",
      );
    } finally {
      setDeletingSubmissionKey(null);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Overview & Stats Banner */}
      <section className="min-w-0 rounded-[8px] border border-line bg-white p-5 shadow-sm md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="eyebrow inline-flex items-center gap-1.5">
              <Users size={12} aria-hidden="true" />
              全庫藏跨表單歸戶
            </span>
            <h3 className="mb-0 mt-1 text-[20px] font-bold tracking-[-0.02em] text-dark">
              顧客對帳與待結帳總覽
            </h3>
          </div>

          <RefreshButton
            label="重新整理顧客對帳資料"
            loading={loading}
            onClick={() =>
              void onReload().catch((error: unknown) =>
                setActionError(
                  error instanceof Error
                    ? error.message
                    : "顧客對帳資料讀取失敗，請重試。",
                ),
              )
            }
            disabled={loading || savingPayment || deletingPaymentId !== null}
          />
        </div>

        {/* Stats Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4">
          <div className="rounded-[8px] border border-accent/25 bg-accent-soft p-3.5 sm:p-4">
            <span className="text-[11px] font-semibold tracking-[0.02em] text-accent-strong">
              待結帳顧客
            </span>
            <div className="mt-1 flex items-baseline gap-1.5">
              <strong className="text-[20px] font-bold text-accent-strong sm:text-[24px]">
                {stats.unsettledCustomerCount}
              </strong>
              <span className="text-[12px] text-accent-strong/80">人</span>
            </div>
          </div>

          <div className="rounded-[8px] border border-line bg-light/70 p-3.5 sm:p-4">
            <span className="text-[11px] font-medium tracking-[0.02em] text-muted">
              待收取金額總計
            </span>
            <div className="mt-1 flex items-baseline gap-1.5">
              <strong className="text-[20px] font-bold text-dark sm:text-[24px]">
                ${stats.unsettledAmount.toLocaleString()}
              </strong>
              <span className="text-[12px] text-muted">元</span>
            </div>
          </div>

          <div className="col-span-2 rounded-[8px] border border-success/25 bg-success-soft p-3.5 sm:col-span-1 sm:p-4">
            <span className="text-[11px] font-semibold tracking-[0.02em] text-success">
              已結清顧客
            </span>
            <div className="mt-1 flex items-baseline gap-1.5">
              <strong className="text-[20px] font-bold text-success sm:text-[24px]">
                {stats.paidCustomerCount}
              </strong>
              <span className="text-[12px] text-success/80">人</span>
            </div>
          </div>
        </div>
      </section>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[8px] border border-line bg-light/50 p-1">
          <button
            type="button"
            className={`min-h-8 rounded-[6px] px-3 text-[12px] font-semibold transition ${
              statusFilter === "unsettled"
                ? "bg-white text-dark shadow-sm"
                : "text-muted hover:text-dark"
            }`}
            onClick={() => setStatusFilter("unsettled")}
          >
            尚未結帳 ({stats.unsettledCustomerCount})
          </button>
          <button
            type="button"
            className={`min-h-8 rounded-[6px] px-3 text-[12px] font-semibold transition ${
              statusFilter === "paid"
                ? "bg-white text-dark shadow-sm"
                : "text-muted hover:text-dark"
            }`}
            onClick={() => setStatusFilter("paid")}
          >
            已結清 ({stats.paidCustomerCount})
          </button>
          <button
            type="button"
            className={`min-h-8 rounded-[6px] px-3 text-[12px] font-semibold transition ${
              statusFilter === "all"
                ? "bg-white text-dark shadow-sm"
                : "text-muted hover:text-dark"
            }`}
            onClick={() => setStatusFilter("all")}
          >
            全部顧客 ({stats.totalCustomers})
          </button>
        </div>

        <SearchField
          className="w-full sm:max-w-[320px]"
          value={searchQuery}
          onChange={setSearchQuery}
          label="搜尋訂購編號、電話、暱稱或商品"
          placeholder="搜尋訂購編號、電話、暱稱或商品…"
          shortcut
        />
      </div>

      {actionError && (
        <ErrorMessage className="mb-0 rounded-[8px] bg-danger-soft px-4 py-2.5 text-[12px] font-medium text-danger">
          {actionError}
        </ErrorMessage>
      )}
      {actionMessage && (
        <p
          className="mb-0 rounded-[8px] bg-success-soft px-4 py-2.5 text-[12px] font-medium text-success"
          role="status"
        >
          {actionMessage}
        </p>
      )}

      {/* Customer Groups List */}
      {filteredGroups.length > 0 || filteredAdditionalEntries.length > 0 ? (
        <CustomerDetailsLayout
          selectedKey={activeKey}
          disabled={busy}
          list={
            <section aria-label="跨表單對帳清單" className="min-w-0">
              <h3 className="mb-3 mt-0 text-[16px] text-dark">
                顧客清單 ·{" "}
                {filteredGroups.length + filteredAdditionalEntries.length} 位
              </h3>
              <CustomerList
                rows={[
                  ...filteredAdditionalEntries.map((entry) => entry.row),
                  ...filteredGroups.map((group) => ({
                    key: group.customerKey,
                    name: group.nickname,
                    amount: `$${(group.status === "paid" ? group.totalAmount : group.unsettledAmount).toLocaleString()}`,
                    status: CLAIM_PAYMENT_STATUS_LABELS[group.status],
                    statusClassName:
                      group.status === "paid"
                        ? "bg-success-soft text-success"
                        : group.status === "half_paid"
                          ? "bg-accent-soft text-accent-strong"
                          : "bg-light text-muted",
                    description: `${group.phone} · ${group.submissions.length} 筆訂購 · ${group.totalQuantity} 件 · ${group.status === "paid" ? "總額" : "待付款"}`,
                  })),
                ].sort(
                  (a, b) =>
                    (listPosition.get(a.key) ?? 0) -
                    (listPosition.get(b.key) ?? 0),
                )}
                selectedKey={activeKey}
                disabled={busy}
                onSelect={setSelectedCustomerKey}
              />
            </section>
          }
        >
          {selectedExtra && (
            <section className="min-w-0 rounded-[8px] border border-line bg-white p-5 md:p-6">
              {selectedExtra.detail}
            </section>
          )}
          {filteredGroups
            .filter((group) => group.customerKey === selectedGroup?.customerKey)
            .map((group) => {
              const isCopied = copiedKey === group.customerKey;

              return (
                <article key={group.customerKey} className="min-w-0">
                  <div className="min-w-0 space-y-4">
                    {group.submissions.map((sub) => {
                      const subKey = submissionKey(sub);
                      const isSubDeleting = deletingSubmissionKey === subKey;
                      const subTotal = getClaimSubmissionTotal(sub);
                      const subPaid = getClaimSubmissionPaidAmount(sub);
                      const subOutstanding =
                        getClaimSubmissionOutstandingAmount(sub);
                      const isPaymentEditorOpen =
                        paymentEditorSubmissionKey === subKey;

                      return (
                        <div
                          key={subKey}
                          className="min-w-0 rounded-[8px] border border-line bg-white p-5 md:p-6"
                        >
                          <OrderContactDetails
                            name={sub.nickname}
                            phone={group.phone}
                            notes={sub.notes}
                            badge={
                              <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary">
                                {subOutstanding === 0
                                  ? "已付全額"
                                  : subPaid > 0
                                    ? "部分匯款"
                                    : "未匯款"}
                              </span>
                            }
                            nameActions={
                              <CustomerNameEditor
                                key={`name:${sub.source}:${sub.id}:${sub.nickname}`}
                                ownerId={ownerId}
                                source={sub.source}
                                recordId={sub.id}
                                name={sub.nickname}
                                disabled={busy}
                                onSaved={onReload}
                              />
                            }
                            actions={
                              group.phone && (
                                <button
                                  type="button"
                                  className="outline min-h-9 text-[12px]"
                                  onClick={() => {
                                    setSearchQuery(group.phone);
                                    setStatusFilter("all");
                                    onFindCustomer?.(group.phone);
                                  }}
                                >
                                  查看此客戶所有訂單
                                </button>
                              )
                            }
                            metadata={
                              <>
                                <p className="m-0">活動：{sub.formTitle}</p>
                                <p className="m-0">
                                  來源：
                                  {sub.source === "bundle"
                                    ? "配單"
                                    : "預售訂購"}
                                </p>
                                <p className="m-0 font-mono">
                                  確認編號：{sub.confirmationCode}
                                </p>
                                <p className="m-0">
                                  確認時間：
                                  {formatTaipeiDateTime(sub.createdAt)}
                                </p>
                              </>
                            }
                          />
                          <FulfillmentActions
                            ownerId={ownerId}
                            submission={sub}
                            products={products}
                            order={orders.find((order) =>
                              sub.source === "claim"
                                ? order.claimSubmissionId === sub.id
                                : order.bundleClaimOrderId === sub.id,
                            )}
                            onPack={onPackOrder}
                            onReload={onReloadFulfillment ?? onReload}
                          />
                          <OrderItems
                            items={sub.items.map((item) => {
                              const product = products.find((product) =>
                                item.productId
                                  ? product.dbId === item.productId
                                  : product.id === item.sku,
                              );
                              return {
                                key: String(item.id),
                                name: item.name,
                                quantity: item.quantity,
                                amount: `$${(item.unitPrice * item.quantity).toLocaleString()}`,
                                imageUrl: product?.thumbnail || product?.image,
                                previewImageUrl:
                                  product?.image || product?.thumbnail,
                              };
                            })}
                            total={`$${subTotal.toLocaleString()}`}
                          />
                          <PaymentSection
                            simple
                            actions={
                              subOutstanding > 0 && (
                                <button
                                  type="button"
                                  className="primary min-h-9 text-[12px]"
                                  disabled={busy}
                                  onClick={() => openPaymentEditor(sub)}
                                >
                                  登記匯款
                                </button>
                              )
                            }
                          >
                            <PaymentHistory
                              simple
                              records={sub.payments.map((payment) => ({
                                key: String(payment.id),
                                amount: `$${payment.amount.toLocaleString()}`,
                                transferredAt: formatTaipeiDateTime(
                                  payment.transferredAt,
                                ),
                                lastFive: payment.payerAccountLastFive,
                                actions: (
                                  <button
                                    type="button"
                                    className="outline min-h-9 text-[12px] text-danger"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleDeletePayment(
                                        sub,
                                        payment.id,
                                        payment.amount,
                                      )
                                    }
                                    aria-label="刪除匯款紀錄"
                                  >
                                    {deletingPaymentId === payment.id ? (
                                      <Spinner size={14} />
                                    ) : (
                                      <Trash2 size={14} />
                                    )}
                                    撤銷匯款
                                  </button>
                                ),
                              }))}
                            />
                            {isPaymentEditorOpen && (
                              <div className="mt-3">
                                <PaymentRecordEditor
                                  values={{
                                    amount: paymentAmount,
                                    transferredAt: paymentTransferredAt,
                                    lastFive: paymentLastFive,
                                    note: paymentNote,
                                  }}
                                  onChange={(values) => {
                                    setPaymentAmount(values.amount);
                                    setPaymentTransferredAt(
                                      values.transferredAt,
                                    );
                                    setPaymentLastFive(values.lastFive);
                                    setPaymentNote(values.note);
                                  }}
                                  amountReadOnly={sub.source === "bundle"}
                                  maximumAmount={subOutstanding}
                                  presets={[
                                    {
                                      label: "剩餘全額",
                                      amount: subOutstanding,
                                    },
                                    ...(sub.source === "claim"
                                      ? [
                                          {
                                            label: "剩餘一半",
                                            amount:
                                              Math.round(subOutstanding * 50) /
                                              100,
                                          },
                                        ]
                                      : []),
                                  ]}
                                  saving={savingPayment}
                                  onSubmit={() => void handleRecordPayment(sub)}
                                  onCancel={() =>
                                    setPaymentEditorSubmissionKey(null)
                                  }
                                />
                              </div>
                            )}
                          </PaymentSection>
                          <div className="mt-4">
                            <RemoveRecordButton
                              ariaLabel={`移除 ${sub.nickname} 的${sub.source === "bundle" ? "配單" : "訂購明細"}`}
                              busy={isSubDeleting}
                              disabled={
                                busy ||
                                sub.payments.length > 0 ||
                                Boolean(
                                  sub.receivingCheckedAt ||
                                    sub.outboundCheckedAt,
                                )
                              }
                              reason={
                                sub.payments.length > 0
                                  ? "請先撤銷匯款紀錄再移除。"
                                  : sub.receivingCheckedAt ||
                                      sub.outboundCheckedAt
                                    ? "請先至配單管理撤銷入出庫核對，再移除。"
                                    : undefined
                              }
                              onClick={() => void handleDeleteSubmission(sub)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Card Actions Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="outline min-h-8 text-[12px]"
                        onClick={() => void handleCopyLineSummary(group)}
                      >
                        {isCopied ? (
                          <>
                            <Check size={14} className="text-success" />
                            已複製對帳單
                          </>
                        ) : (
                          <>
                            <Copy size={14} />
                            複製 LINE 對帳單
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
        </CustomerDetailsLayout>
      ) : (
        <div className="rounded-[8px] border border-line bg-white px-4 py-12 text-center shadow-sm">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-light text-muted">
            <Users size={22} aria-hidden="true" />
          </div>
          <h4 className="mb-0 mt-3 text-[15px] font-bold text-dark">
            {searchQuery
              ? "查無符合條件的顧客"
              : statusFilter === "unsettled"
                ? "所有顧客款項皆已結清！"
                : "目前尚無任何顧客訂購紀錄"}
          </h4>

          {searchQuery && (
            <button
              type="button"
              className="outline mt-4 min-h-8 text-[12px]"
              onClick={() => setSearchQuery("")}
            >
              清除搜尋條件
            </button>
          )}
        </div>
      )}
    </div>
  );
}
