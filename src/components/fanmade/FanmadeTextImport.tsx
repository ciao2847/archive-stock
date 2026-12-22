"use client";

import { CloseButton } from "@/components/ui/CloseButton";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Spinner } from "@/components/ui/Spinner";
import { useEffect, useId, useRef, useState } from "react";
import { Plus, ScanText, Trash2 } from "lucide-react";
import { useDirtyBack } from "@/components/navigation/BackNavigation";
import { manageFanmade } from "@/lib/fanmade/api";
import {
  fanmadeBatchSchema,
  type FanmadeAction,
} from "@/lib/fanmade/validation";
import {
  FANMADE_DEFAULT_CRAFT,
  FANMADE_TEXT_EXAMPLE,
  MAX_FANMADE_TEXT_ITEMS,
  fanmadeTextRowErrors,
  fanmadeTextRowKey,
  parseFanmadeText,
  type FanmadeTextItem,
} from "@/lib/fanmade/text-batch";
// Same dialog layout as the order-management text import.
import styles from "../../../styles/components/claims/preorder-import/PreorderTextImport.module.scss";

type Pending = Extract<FanmadeAction, { action: "batch" }>;
type Row = FanmadeTextItem & { id: string };

function readPending(key: string) {
  try {
    const parsed = fanmadeBatchSchema.safeParse(
      JSON.parse(sessionStorage.getItem(key) || "null"),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
function persist(key: string, input: Pending | null) {
  try {
    if (input) sessionStorage.setItem(key, JSON.stringify(input));
    else sessionStorage.removeItem(key);
  } catch {
    /* The mounted dialog still retains the request ID for retries. */
  }
}

export function FanmadeTextImport({
  ownerId,
  price,
  formTitle,
  onClose,
  onCreated,
}: {
  ownerId: string;
  price: number | null;
  formTitle?: string;
  onClose: () => void;
  onCreated: (ids: string[]) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    headingId = useId(),
    craftsId = useId();
  const storageKey = `archive-fanmade-text-batch:${ownerId}`;
  const [pending, setPending] = useState<Pending | null>(() =>
    readPending(storageKey),
  );
  const [text, setText] = useState(""),
    [parsedText, setParsedText] = useState(""),
    [defaultCraft, setDefaultCraft] = useState(FANMADE_DEFAULT_CRAFT);
  const [rows, setRows] = useState<Row[]>(
    () =>
      pending?.items.map((item, index) => ({
        id: `saved-${index}`,
        ip: item.ip,
        title: item.title,
        craft: item.craft,
      })) ?? [],
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  const { requestBack } = useDirtyBack({
    onBack: onClose,
    busy,
    dirty: Boolean(text.trim() || rows.length),
    hideButton: true,
  });
  const repeated = new Map<string, number>();
  for (const row of rows) {
    const key = fanmadeTextRowKey(row);
    repeated.set(key, (repeated.get(key) ?? 0) + 1);
  }
  const errors = rows.map((row) => [
    ...fanmadeTextRowErrors(row),
    ...(repeated.get(fanmadeTextRowKey(row))! > 1
      ? ["同批次有重複的 IP、商品名稱與工藝，請移除重複列"]
      : []),
  ]);
  const changedText = text !== parsedText && !pending;
  const invalid =
    price === null ||
    rows.length === 0 ||
    rows.length > MAX_FANMADE_TEXT_ITEMS ||
    errors.some((list) => list.length > 0) ||
    changedText;
  const locked = busy || Boolean(pending);
  function parse() {
    const result = parseFanmadeText(text, defaultCraft);
    setRows(
      result.items.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
      })),
    );
    setParsedText(text);
    setError(result.error ?? "");
  }
  function updateRow(id: string, field: keyof FanmadeTextItem, value: string) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }
  async function submit() {
    if (busy || (!pending && invalid)) return;
    const checked = fanmadeBatchSchema.safeParse(
      pending ?? {
        action: "batch",
        requestId: crypto.randomUUID(),
        items: rows.map(({ ip, title, craft }) => ({ ip, title, craft })),
      },
    );
    if (!checked.success) {
      setError(checked.error.issues[0]?.message ?? "請確認商品資料");
      return;
    }
    setBusy(true);
    setError("");
    setPending(checked.data);
    persist(storageKey, checked.data);
    let created = false;
    try {
      const result = await manageFanmade(ownerId, checked.data);
      const ids = result.productIds;
      if (!ids || ids.length !== checked.data.items.length)
        throw new Error("上架結果待確認，請重試");
      created = true;
      await onCreated(ids);
      persist(storageKey, null);
      onClose();
    } catch (cause) {
      setError(
        created
          ? "本批商品已建立，但加入表單或重新載入失敗。請重試確認，同一批不會重複建立。"
          : cause instanceof Error &&
              cause.message.includes("請先上傳完整商品圖片")
            ? "資料庫尚未套用「文字先建立、圖片後上傳」的更新（20261220153000_fanmade_text_first_upload），請先套用後再按「重試確認這一批」；不會重複建立商品。"
            : cause instanceof Error
              ? `${cause.message}；重試不會重複建立商品。`
              : "目前無法確認結果，請重試確認這一批；同一批不會重複建立商品。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        requestBack();
      }}
    >
      <header className={styles.header}>
        <div>
          <span className="eyebrow">飯製海報</span>
          <h2 id={headingId}>飯製文字批量上架</h2>
        </div>
        <CloseButton
          aria-label="關閉飯製文字批量上架"
          onClick={requestBack}
          disabled={busy}
          size={20}
        />
      </header>
      <div className={styles.body}>
        {pending && (
          <p className={styles.notice} role="status">
            這一批的結果尚待確認，已保留原批次。請按「重試確認這一批」，不會重複建立商品。
          </p>
        )}
        {price === null && (
          <ErrorMessage className={`${styles.notice} ${styles.errors}`}>
            尚未儲存飯製統一售價，請先在表單基本設定儲存後再建立。
          </ErrorMessage>
        )}
        <div className={styles.defaults}>
          <label className={styles.field}>
            預設工藝
            <input
              value={defaultCraft}
              onChange={(e) => setDefaultCraft(e.target.value)}
              disabled={locked}
              list={craftsId}
              maxLength={100}
            />
          </label>
          <label className={styles.field}>
            統一售價 NT$
            <input value={price ?? ""} placeholder="尚未設定" readOnly />
          </label>
        </div>
        <datalist id={craftsId}>
          {["亮銀龍", "水波紋", "雷射", "燙金", "霧面"].map((craft) => (
            <option key={craft} value={craft} />
          ))}
        </datalist>
        <label className={styles.field}>
          貼上商品文字
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={locked}
            maxLength={20000}
            placeholder={FANMADE_TEXT_EXAMPLE}
          />
        </label>
        <div className={styles.actions}>
          <button
            type="button"
            className="primary"
            onClick={parse}
            disabled={locked || !text.trim()}
          >
            <ScanText size={16} />
            辨識商品
          </button>
          <button
            type="button"
            className="outline"
            disabled={locked}
            onClick={() => setText(FANMADE_TEXT_EXAMPLE)}
          >
            帶入範例
          </button>
          <span className={styles.intro}>
            第一行填
            IP，之後每行一件「商品名稱｜工藝」；同款多種工藝用「、」分開，未填工藝套用預設工藝。重新辨識會取代下方草稿。
          </span>
        </div>
        {changedText && rows.length > 0 && (
          <p className={styles.notice}>文字已變更，請重新辨識後再確認建立。</p>
        )}
        <div className={styles.actions}>
          <strong>商品預覽 · 共 {rows.length} 項</strong>
          <button
            type="button"
            className="outline"
            disabled={locked || rows.length >= MAX_FANMADE_TEXT_ITEMS}
            onClick={() =>
              setRows((current) => [
                ...current,
                {
                  id: crypto.randomUUID(),
                  ip: current.at(-1)?.ip ?? "",
                  title: "",
                  craft: defaultCraft,
                },
              ])
            }
          >
            <Plus size={15} />
            手動新增一列
          </button>
        </div>
        <div className={styles.rows}>
          {rows.map((row, index) => (
            <section
              key={row.id}
              className={styles.row}
              aria-label={`飯製商品第 ${index + 1} 項`}
            >
              <div className={styles.rowHead}>
                <strong>
                  {index + 1}.{" "}
                  {row.title.trim()
                    ? `${row.ip.trim() || "未填 IP"}／${row.title.trim()}｜${row.craft.trim() || "未填工藝"}`
                    : "待填商品"}
                </strong>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`移除第 ${index + 1} 項商品`}
                  disabled={locked}
                  onClick={() =>
                    setRows((current) =>
                      current.filter((item) => item.id !== row.id),
                    )
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
              <div className={styles.fields}>
                <label className={styles.field}>
                  IP
                  <input
                    value={row.ip}
                    onChange={(e) => updateRow(row.id, "ip", e.target.value)}
                    disabled={locked}
                    maxLength={200}
                  />
                </label>
                <label className={styles.field}>
                  商品名稱
                  <input
                    value={row.title}
                    onChange={(e) => updateRow(row.id, "title", e.target.value)}
                    disabled={locked}
                    maxLength={200}
                  />
                </label>
                <label className={styles.field}>
                  工藝
                  <input
                    value={row.craft}
                    onChange={(e) => updateRow(row.id, "craft", e.target.value)}
                    disabled={locked}
                    list={craftsId}
                    maxLength={100}
                  />
                </label>
              </div>
              {errors[index].length > 0 && (
                <ErrorMessage
                  as="ul"
                  className={`${styles.notes} ${styles.errors}`}
                >
                  {errors[index].map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ErrorMessage>
              )}
            </section>
          ))}
        </div>
        {error && (
          <ErrorMessage className={`${styles.notice} ${styles.errors}`}>
            {error}
          </ErrorMessage>
        )}
      </div>
      <footer className={styles.footer}>
        <p>
          預購不需庫存，圖片和實拍影片皆為選填，可於上架後補上。每批最多{" "}
          {MAX_FANMADE_TEXT_ITEMS} 項
          {formTitle ? `，建立後加入「${formTitle}」` : ""}。
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className="outline"
            onClick={requestBack}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void submit()}
            disabled={busy || (!pending && invalid)}
          >
            {busy ? (
              <>
                <Spinner size={16} />
                建立中…
              </>
            ) : pending ? (
              "重試確認這一批"
            ) : (
              `建立並加入 ${rows.length} 項`
            )}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
