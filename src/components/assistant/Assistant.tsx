"use client";
import {
  useId,
  useRef,
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { BookOpen, RotateCcw, Send } from "lucide-react";
import { CloseButton } from "@/components/ui/CloseButton";
import { GENRE_LABELS } from "@/lib/poster-search/contract";
import type { Filters, SearchResult } from "@/lib/poster-search/contract";
import styles from "../../../styles/components/assistant/Assistant.module.scss";

type Props = { inventory: string; name: string };
type PanelProps = Props & {
  /** 在彈窗內才提供：顯示表頭的關閉按鈕。 */
  onClose?: () => void;
  headingId?: string;
};
export function AssistantButton(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const headingId = useId();
  useEffect(() => setMounted(true), []);
  return (
    <>
      {/* 頂欄有 backdrop-filter，固定定位要掛到 body 才會以視窗為準。 */}
      {mounted &&
        createPortal(
          <button
            type="button"
            className="fixed bottom-[76px] right-6 z-40 grid h-10 w-10 place-items-center rounded-full bg-linear-to-br from-violet-600 to-pink-600 text-sm font-bold text-white shadow-lg shadow-pink-500/50 ring-2 ring-white transition hover:scale-110 hover:shadow-pink-500/70 focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-300"
            aria-label="商品搜尋"
            title="商品搜尋"
            onClick={() => {
              setOpen(true);
              dialog.current?.showModal();
            }}
          >
            AI
          </button>,
          document.body,
        )}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={headingId}
        onClose={() => setOpen(false)}
      >
        {open && (
          <Assistant
            {...props}
            headingId={headingId}
            onClose={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </>
  );
}

// 舊版 RAG 示範站（rag-start）的回應格式；正式站只回 SearchResult。
type Result = {
  mode: "generated" | "search_only" | "no_evidence";
  answer: string;
  citationIds: string[];
  searchMode: string;
  sources: {
    id: string;
    title: string;
    text: string;
    sku: string | null;
    href: string;
  }[];
};

type Turn = {
  id: number;
  question: string;
  result?: Result | SearchResult;
  error?: string;
};

function summaryText(result: Result) {
  if (result.mode === "generated") return result.answer;
  if (result.mode === "no_evidence")
    return result.sources.length
      ? "資料不足，請展開下方海報核對。"
      : "找不到符合的海報，請確認庫藏或換個關鍵字。";
  return "找到以下海報，點選卡片可展開或收合詳細資料。";
}

function filterLabels(f: Filters) {
  const origin = { fanmade: "飯製", official: "官方", unknown: "來源未確認" };
  return [
    f.originType && origin[f.originType],
    f.genre && GENRE_LABELS[f.genre],
    f.country,
    f.size,
    f.craft,
    f.sku && "SKU " + f.sku,
    f.stockStatus && (f.stockStatus === "in_stock" ? "在庫" : "缺貨"),
    f.missing && (f.missing === "size" ? "尺寸未填" : "工藝未填"),
  ].filter(Boolean);
}

function InventoryResult({ result }: { result: SearchResult }) {
  if ("message" in result) return <p>{result.message}</p>;
  const labels = filterLabels(result.filters);
  return (
    <>
      {labels.length > 0 && <small>條件　{labels.join(" · ")}</small>}
      <p className={styles.answer}>{result.answer}</p>
      {result.totalProducts > 0 && (
        <small>
          顯示 {result.returnedProducts} / {result.totalProducts} 種
        </small>
      )}
      {result.sources.map((s) => (
        <details key={s.id} open={result.returnedProducts === 1}>
          <summary>
            <BookOpen size={16} /> {s.title} ·{" "}
            {s.stock > 0 ? s.stock + " 件" : "缺貨"}
          </summary>
          <small>{[s.category ?? "海報", s.sku].filter(Boolean).join(" · ")}</small>
          <p>{s.text}</p>
        </details>
      ))}
    </>
  );
}

export function Assistant({ inventory, name, onClose, headingId }: PanelProps) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const pending = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const log = useRef<HTMLDivElement>(null);
  const busy = turns.some((t) => !t.result && !t.error);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const el = log.current;
    const latest = el?.lastElementChild;
    if (el && latest)
      el.scrollTop +=
        latest.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        12;
  }, [turns]);

  function reset() {
    pending.current?.abort();
    pending.current = null;
    setTurns([]);
    setQuestion("");
  }

  function update(id: number, patch: Partial<Turn>) {
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }

  async function send() {
    const text = question.trim();
    if (!text || busy) return;
    const id = nextId.current++;
    const controller = new AbortController();
    pending.current = controller;
    setTurns((all) => [...all, { id, question: text }]);
    setQuestion("");
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inventory, question: text }),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) {
        setTurns([
          { id, question: text, error: payload.error || "無法讀取此庫藏" },
        ]);
        return;
      }
      if (!response.ok || !payload.success)
        update(id, { error: payload.error || "無法查詢，請稍後再試" });
      else update(id, { result: payload.data });
    } catch {
      if (!controller.signal.aborted)
        update(id, { error: "無法查詢，請檢查連線後重試" });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // 中文選字中的 Enter 不送出；Shift+Enter 換行。
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void send();
  }

  return (
    <section className={styles.panel} aria-label="海報小天地">
      <div className={styles.header}>
        {/* 只顯示目前查詢的庫藏名稱；切換庫藏時元件會重建。 */}
        <h2 id={headingId}>{name}</h2>
        <div className={styles.actions}>
          {turns.length > 0 && (
            <button type="button" className={styles.reset} onClick={reset}>
              <RotateCcw size={15} />
              清空對話
            </button>
          )}
          {onClose && (
            <CloseButton onClick={onClose} aria-label="關閉海報小天地" />
          )}
        </div>
      </div>

      <div ref={log} className={styles.log} role="log" aria-live="polite">
        {turns.length === 0 && (
          <p className={styles.empty}>
            可用片名、款式或 SKU 搜尋，也可以問「飯製目前有幾種在庫？」
          </p>
        )}
        {turns.map((turn) => (
          <div key={turn.id} className={styles.turn}>
            <p className={styles.user}>{turn.question}</p>
            <div className={styles.bot}>
              {!turn.result && !turn.error && (
                <p className={styles.thinking}>查詢中…</p>
              )}
              {turn.error && <p role="alert">{turn.error}</p>}
              {turn.result && "state" in turn.result && (
                <InventoryResult result={turn.result} />
              )}
              {turn.result && "mode" in turn.result && (
                <>
                  <small>
                    {turn.result.searchMode} · {turn.result.sources.length}{" "}
                    筆來源
                  </small>
                  <p>{summaryText(turn.result)}</p>
                  {turn.result.sources.map((s) => (
                    <details
                      id={`t${turn.id}-${s.href.slice(1)}`}
                      key={s.id}
                      open={
                        turn.result &&
                        "mode" in turn.result &&
                        turn.result.mode === "search_only"
                      }
                    >
                      <summary>
                        <BookOpen size={16} /> [{s.id}] {s.title}
                        {turn.result &&
                        "mode" in turn.result &&
                        turn.result.mode === "generated" &&
                        turn.result.citationIds.includes(s.id)
                          ? " · 已引用"
                          : ""}
                      </summary>
                      {s.sku && <small>海報 · {s.sku}</small>}
                      <p>{s.text}</p>
                    </details>
                  ))}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <form className={styles.composer} onSubmit={submit}>
        <textarea
          rows={2}
          aria-label="搜尋商品"
          maxLength={500}
          placeholder="輸入商品、角色或庫存問題…"
          title="Enter 送出，Shift+Enter 換行"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="submit"
          aria-label="查詢"
          title="查詢"
          disabled={!question.trim() || busy}
        >
          <Send size={18} />
        </button>
      </form>
    </section>
  );
}
