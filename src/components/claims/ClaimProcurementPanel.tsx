"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ClipboardList, Download } from "lucide-react";
import { TypedDeleteDialog } from "@/components/ui/TypedDeleteDialog";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import type { ProcurementCatalogProduct } from "@/lib/procurement-excel";
import {
  ClaimProductTotals,
  type ClaimProductTotalsProps,
} from "./ClaimProductTotals";
import {
  buildClaimProcurementCsv,
  ClaimProcurementError,
  closeClaimProcurement,
  fetchClaimProcurement,
  type ClaimProcurementData,
  type CloseClaimProcurementInput,
} from "@/lib/claim-procurement";
import styles from "../../../styles/components/claims/ClaimProcurementPanel.module.scss";

type Props = {
  catalog?: ProcurementCatalogProduct[];
  getOrdersPath?: ClaimProductTotalsProps["getOrdersPath"];
  ownerId: string;
  formId: number;
  formTitle: string;
  showProductTotals?: boolean;
  previewData?: ClaimProcurementData;
  onClosed?: () => Promise<void> | void;
};
const money = (value: number) =>
  new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: "TWD",
    maximumFractionDigits: 2,
  }).format(value);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function readPending(
  key: string,
  ownerId: string,
  formId: number,
): CloseClaimProcurementInput | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || "null");
    return value?.ownerId === ownerId &&
      value.formId === formId &&
      uuid.test(value.roundId) &&
      uuid.test(value.requestId)
      ? { ownerId, formId, roundId: value.roundId, requestId: value.requestId }
      : null;
  } catch {
    return null;
  }
}
function persist(key: string, input: CloseClaimProcurementInput | null) {
  try {
    if (input) sessionStorage.setItem(key, JSON.stringify(input));
    else sessionStorage.removeItem(key);
  } catch {
    /* Mounted state still retains the idempotency key. */
  }
}
export function ClaimProcurementPanel(props: Props) {
  return (
    <ProcurementScope key={`${props.ownerId}:${props.formId}`} {...props} />
  );
}
function ProcurementScope({
  ownerId,
  formId,
  formTitle,
  catalog = [],
  getOrdersPath,
  showProductTotals = false,
  previewData,
  onClosed,
}: Props) {
  const [data, setData] = useState<ClaimProcurementData | null>(null),
    [loading, setLoading] = useState(true),
    [closing, setClosing] = useState(false),
    [reviewRoundId, setReviewRoundId] = useState<string | null>(null),
    [downloading, setDownloading] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [pending, setPending] = useState<CloseClaimProcurementInput | null>(
      null,
    ),
    [historyPage, setHistoryPage] = useState(1);
  const controller = useRef<AbortController | null>(null),
    sequence = useRef(0),
    mounted = useRef(false),
    closingRef = useRef(false);
  const storageKey = `archive-claim-procurement:${ownerId}:${formId}`;
  const load = useCallback(
    async (roundId?: string, page = 1, appendHistory = false) => {
      if (previewData) {
        setData(previewData);
        setLoading(false);
        return;
      }
      const ticket = ++sequence.current;
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      setLoading(true);
      setError("");
      try {
        const result = await fetchClaimProcurement(
          ownerId,
          formId,
          roundId,
          page,
          current.signal,
        );
        if (!current.signal.aborted && ticket === sequence.current) {
          setData((previous) => ({
            ...result,
            history: appendHistory
              ? [
                  ...new Map(
                    [...(previous?.history || []), ...result.history].map(
                      (item) => [item.id, item],
                    ),
                  ).values(),
                ]
              : result.history,
          }));
          setHistoryPage(page);
        }
      } catch (cause) {
        if (!current.signal.aborted && ticket === sequence.current)
          setError(cause instanceof Error ? cause.message : "叫貨資料讀取失敗");
      } finally {
        if (!current.signal.aborted && ticket === sequence.current)
          setLoading(false);
      }
    },
    [ownerId, formId, previewData],
  );
  useEffect(() => {
    mounted.current = true;
    const restored = previewData
      ? null
      : readPending(storageKey, ownerId, formId);
    setPending(restored);
    void load(restored?.roundId);
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, [ownerId, formId, storageKey, load, previewData]);
  const selectedClosed = data?.selected.status === "closed";
  const selectedRound = selectedClosed ? data?.selected.id : undefined;
  const productTotals =
    data?.selected.productTotals ??
    (selectedClosed
      ? data?.selected.lines.map((line) => ({
          ...line,
          paidQuantity: line.quantity,
        }))
      : undefined);
  const history = useMemo(() => {
    if (!data) return [];
    if (
      data.selected.status !== "closed" ||
      data.history.some((item) => item.id === data.selected.id)
    )
      return data.history;
    return [
      {
        ...data.selected,
        closedAt: data.selected.closedAt || data.selected.createdAt,
      },
      ...data.history,
    ];
  }, [data]);
  async function closeRound() {
    if (previewData || closingRef.current || loading || !data) return;
    const input = pending || {
      ownerId,
      formId,
      roundId: data.current.id,
      requestId: crypto.randomUUID(),
    };
    if (!pending && (reviewRoundId !== data.current.id || selectedClosed))
      return;
    setReviewRoundId(null);
    closingRef.current = true;
    setClosing(true);
    setError("");
    setMessage("");
    setPending(input);
    persist(storageKey, input);
    try {
      const result = await closeClaimProcurement(input);
      persist(storageKey, null);
      if (!mounted.current) return;
      setPending(null);
      setMessage(
        "本次已結單並保存叫貨明細。未付款訂單已留到下一批，之後的新訂單重新統計。",
      );
      await load(result.closedRoundId);
      try {
        if (mounted.current) await onClosed?.();
      } catch {
        if (mounted.current)
          setError("結單已完成，其他清單重新整理失敗；可稍後重新整理。");
      }
    } catch (cause) {
      const definitive =
        cause instanceof ClaimProcurementError &&
        [400, 404, 409].includes(cause.status);
      if (definitive) persist(storageKey, null);
      if (mounted.current) {
        if (definitive) {
          setPending(null);
          await load();
        }
        setError(
          cause instanceof Error
            ? cause.message
            : "無法確認結單結果，請使用原批次重試。",
        );
      }
    } finally {
      closingRef.current = false;
      if (mounted.current) setClosing(false);
    }
  }
  async function downloadExcel() {
    if (!data || !productTotals || downloading) return;
    setDownloading(true);
    setError("");
    try {
      const { buildPaidProcurementExcel } = await import(
        "@/lib/procurement-excel"
      );
      const { buffer, failedImageCount } = await buildPaidProcurementExcel(
        productTotals.map((product) => ({
          ...product,
          productId: product.productId ?? undefined,
        })),
        catalog,
      );
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${formTitle.replace(/[/\\?%*:|"<>]/g, "_").slice(0, 100)}-第${data.selected.number}批-採購統計.xlsx`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (failedImageCount)
        setMessage(
          `${failedImageCount} 張圖片載入失敗，Excel 已保留原圖連結。`,
        );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "採購檔案下載失敗");
    } finally {
      setDownloading(false);
    }
  }
  function download() {
    if (!data) return;
    const url = URL.createObjectURL(
      new Blob([buildClaimProcurementCsv(data.selected)], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${formTitle.replace(/[/\\?%*:|"<>]/g, "_").slice(0, 100)}-第${data.selected.number}批-${selectedClosed ? "結單叫貨單" : "本次已付款叫貨預覽"}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  const disabled = loading || closing || downloading;
  const closeAction =
    data && (!selectedClosed || pending) ? (
      <button
        type="button"
        className="primary min-h-10 min-w-0 px-2 text-[12px] sm:px-4"
        disabled={
          Boolean(previewData) ||
          disabled ||
          (!pending && data.current.itemCount === 0)
        }
        onClick={() =>
          pending ? void closeRound() : setReviewRoundId(data.current.id)
        }
      >
        {closing
          ? "正在確認結單…"
          : pending
            ? "重試確認本次結單"
            : "結單並產生叫貨單"}
      </button>
    ) : null;

  return (
    <section className={styles.panel} aria-label={`${formTitle}本次結單與叫貨`}>
      <div className={styles.header}>
        <div>
          <span className="eyebrow">
            <ClipboardList size={14} /> 分批叫貨
          </span>
          <h2>本次結單與叫貨</h2>
        </div>
        <RefreshButton
          label="重新載入結單資料"
          loading={loading}
          disabled={closing || Boolean(reviewRoundId)}
          onClick={() => void load(selectedRound)}
        />
      </div>
      {previewData && (
        <p className={styles.notice} role="status">
          示範假資料：飯製海報訂購。僅供排版預覽，不會建立訂單、扣庫存或執行結單。
        </p>
      )}
      {error && <ErrorMessage className={styles.error}>{error}</ErrorMessage>}
      {message && (
        <p className={styles.notice} role="status">
          <Check size={16} />
          {message}
        </p>
      )}
      {pending && (
        <p className={styles.notice} role="status">
          上次結單結果待確認。請按「重試確認本次結單」，會沿用同一批次，不會重複結單。
        </p>
      )}
      {!data && loading && <p role="status">正在載入本次叫貨數量…</p>}
      {reviewRoundId && data && (
        <TypedDeleteDialog
          title={"確認第 " + data.current.number + " 批結單"}
          busy={closing}
          confirmationText="結單"
          confirmLabel="確認結單並產生叫貨單"
          busyLabel="結單中…"
          closeLabel="關閉結單確認"
          confirmClassName="primary"
          onClose={() => setReviewRoundId(null)}
          onConfirm={() => void closeRound()}
        >
          <p>
            {formTitle}：第 {data.current.number} 批，共{" "}
            {data.current.paidSubmissionCount} 筆已付款訂單、
            {data.current.itemCount} 件，總額 {money(data.current.totalAmount)}
            。
          </p>
          <p>
            結單後會保存本批叫貨明細並開啟下一批。未付款與部分付款訂單移到下一批，表單維持原本的開放狀態。
          </p>
        </TypedDeleteDialog>
      )}
      {data && (
        <>
          <div className={styles.batches} role="group" aria-label="叫貨批次">
            <button
              type="button"
              className={styles.batch}
              aria-pressed={!selectedClosed}
              disabled={disabled || Boolean(pending)}
              onClick={() => void load()}
            >
              <strong>
                <span className={styles.openDot} />第 {data.current.number} 批
              </strong>
              <small>進行中 · {data.current.itemCount} 件</small>
            </button>
            {history.map((round) => (
              <button
                key={round.id}
                type="button"
                className={styles.batch}
                aria-pressed={selectedClosed && data.selected.id === round.id}
                disabled={disabled || Boolean(pending)}
                onClick={() => void load(round.id)}
              >
                <strong>
                  <span className={styles.closedDot} />第 {round.number} 批
                </strong>
                <small>
                  {new Intl.DateTimeFormat("zh-TW", {
                    timeZone: "Asia/Taipei",
                    month: "2-digit",
                    day: "2-digit",
                  }).format(new Date(round.closedAt))}{" "}
                  結單 · {round.itemCount} 件
                </small>
              </button>
            ))}
          </div>
          {data.historyHasMore && (
            <div className={styles.toolbar}>
              {data.historyHasMore && (
                <button
                  type="button"
                  className="outline"
                  disabled={disabled || Boolean(pending)}
                  onClick={() =>
                    void load(selectedRound, historyPage + 1, true)
                  }
                >
                  載入較早結單
                </button>
              )}
            </div>
          )}
          {(!showProductTotals || !productTotals) && (
            <div className={styles.detailHeading}>
              <h3>
                第 {data.selected.number} 批 ·{" "}
                {selectedClosed ? "已結單叫貨明細" : "商品訂購統計"}
              </h3>
              <span>
                {data.selected.itemCount} 件 ·{" "}
                {money(data.selected.totalAmount)}
              </span>
              <button
                type="button"
                className="outline"
                disabled={disabled || !data.selected.lines.length}
                onClick={download}
              >
                <Download size={15} />
                下載本批叫貨 CSV
              </button>
            </div>
          )}
          {showProductTotals && (
            <div
              className={styles.statistics}
              aria-label="本批商品統計"
              role="region"
            >
              {productTotals ? (
                <ClaimProductTotals
                  products={productTotals}
                  onDownload={() => void downloadExcel()}
                  downloading={downloading}
                  getOrdersPath={selectedClosed ? undefined : getOrdersPath}
                  loading={disabled}
                  hideHeading
                  unframed
                  description=""
                  hint=""
                  actions={closeAction}
                  emptyMessage="這一批目前尚無訂購商品。"
                />
              ) : (
                <ErrorMessage>
                  本批四項統計尚未安裝，請先套用最新的結單統計
                  migration。既有結單與叫貨功能仍可使用。
                </ErrorMessage>
              )}
            </div>
          )}
          {(!showProductTotals || !productTotals) && closeAction}
          {(!showProductTotals || !productTotals) &&
            (data.selected.lines.length ? (
              <div className={styles.lines}>
                {data.selected.lines.map((line, index) => (
                  <article
                    className={styles.line}
                    key={`${line.productId || line.sku}:${index}`}
                  >
                    <div>
                      <span className={styles.ip}>
                        {line.ip || "未分類 IP"}
                      </span>
                      <h4>{line.name}</h4>
                      {line.craft && (
                        <span className={styles.craft}>{line.craft}</span>
                      )}
                      <small>{line.sku}</small>
                    </div>
                    <dl>
                      <div>
                        <dt>叫貨數量</dt>
                        <dd>{line.quantity}</dd>
                      </div>
                      <div>
                        <dt>訂購人數</dt>
                        <dd>{line.customerCount} 人</dd>
                      </div>
                      <div>
                        <dt>金額</dt>
                        <dd>{money(line.amount)}</dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            ) : (
              <p className={styles.empty}>
                這一批目前沒有可結單的已付款商品。未付款訂單會保留，付款後再計入叫貨。
              </p>
            ))}
        </>
      )}
    </section>
  );
}
