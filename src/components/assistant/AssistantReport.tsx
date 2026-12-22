import type { SearchResult } from "@/lib/poster-search/contract";
import styles from "../../../styles/components/assistant/Assistant.module.scss";
export type RequestInput =
  | { question: string }
  | { action: string }
  | { choice: string }
  | { order: string }
  | { next: true }
  | { open: true }
  | { clear: true };
type Fields = Record<string, string | number | Record<string, number>>;
export type Reply = {
  state: string;
  message?: string;
  /** 正式站：一句完整的回答與逐筆明細。 */
  answer?: string;
  lines?: string[];
  more?: number;
  scope?: string;
  source?: string;
  asOf?: string;
  category?: string;
  suggestions?: { action: string; question: string }[];
  choices?: { label: string; reference: string }[];
  summary?: Fields;
  rows?: Fields[];
  total?: number;
  next?: number | null;
  search?: SearchResult;
};
export type Exchange = (
  input: RequestInput,
  signal?: AbortSignal,
) => Promise<Reply>;
const names: Record<string, string> = {
  orders: "訂單",
  quantity: "數量",
  products: "商品種類",
  due: "應付",
  paid: "已付",
  balance: "未付",
  remaining: "未包",
  packed: "已包",
  status: "狀態",
  category: "分類",
  sku: "SKU",
  stock: "庫存",
  round: "批次",
  closedAt: "結單時間",
  work: "作品",
  character: "角色",
  locations: "儲位數",
  name: "儲位",
  count: "筆數",
  craft: "工藝",
  position: "訂單序位",
  date: "日期",
  start: "起",
  end: "迄",
  revenue: "營收",
  breakdown: "明細",
};
const values: Record<string, string> = {
  pending: "待處理",
  packing: "包貨中",
  packed: "已包貨",
  shipped: "已寄出",
  current: "本批",
  previous: "上一批",
};
function time(s: string) {
  return new Date(s).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
  });
}
function describe(row: Fields) {
  return Object.entries(row)
    .flatMap(([key, value]) => {
      if (key === "units" && typeof value === "object")
        return Object.entries(value).map(([unit, n]) => n + " " + unit);
      if (
        !Object.hasOwn(names, key) ||
        value === "" ||
        typeof value === "object"
      )
        return [];
      const unit = ["due", "paid", "balance", "revenue"].includes(key)
        ? " 元"
        : key === "products"
          ? " 種"
          : key === "quantity" || key === "stock"
            ? String(row.unit ?? "")
            : "";
      const text =
        key === "closedAt" ||
        (["start", "end"].includes(key) && String(value).includes("T"))
          ? time(String(value))
          : ["status", "round"].includes(key)
            ? (values[value] ?? value)
            : value;
      return [names[key] + " " + text + unit];
    })
    .join(" · ");
}
export function AssistantReport({
  reply,
  active,
  send,
}: {
  reply: Reply;
  active: boolean;
  send: (input: RequestInput, text: string) => void;
}) {
  return (
    <>
      {reply.message && <p>{reply.message}</p>}
      {reply.answer && <p className={styles.answer}>{reply.answer}</p>}
      {reply.choices && !reply.answer && (
        <p>找到多個同名對象，請選擇要查詢的對象。</p>
      )}
      {reply.state === "empty" && !reply.answer && (
        <p>此庫藏沒有符合條件的資料。</p>
      )}
      {Boolean(reply.lines?.length) && (
        <ul className={styles.lines}>
          {reply.lines!.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
          {Boolean(reply.more) && <li>另外還有 {reply.more} 筆，請到對應頁面查看。</li>}
        </ul>
      )}
      {reply.summary && (
        <p className={styles.answer}>{describe(reply.summary)}</p>
      )}
      {reply.rows?.map((row, i) => (
        <div key={i}>
          <p>{describe(row)}</p>
          {active && typeof row.orderReference === "string" && (
            <div className={styles.options}>
              <button
                onClick={() =>
                  send({ order: String(row.orderReference) }, "查看這筆訂單")
                }
              >
                查看這筆訂單
              </button>
            </div>
          )}
        </div>
      ))}
      {reply.source && (
        <small>
          {[
            reply.source,
            reply.category,
            reply.scope && "庫藏 " + reply.scope,
            reply.asOf && time(reply.asOf) + " 台北時間",
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {active && (
        <div className={styles.options}>
          {reply.choices?.map((c) => (
            <button
              key={c.reference}
              onClick={() => send({ choice: c.reference }, c.label)}
            >
              {c.label}
            </button>
          ))}
          {reply.next != null && (
            <button onClick={() => send({ next: true }, "下一頁")}>
              下一頁（共 {reply.total} 筆）
            </button>
          )}
        </div>
      )}
    </>
  );
}
