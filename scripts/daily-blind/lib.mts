// Shared by merge / guard / summary. The pipeline runs a pristine copy of this folder taken before the fixer starts.
import { readFileSync, existsSync } from "node:fs";

export type Case = { id: string; category: string; tags?: string[]; input: { question: string }; expected_intent: string; origin?: string; source?: string };
export type Turn = { turn: number; input: string; expected_intent: string };
export type Scenario = { id: string; title?: string; turns: Turn[]; origin?: string; source?: string };
export type Bank = { version: string; description: string; date?: string; source?: string; fixtureSummary: unknown; cases: Case[]; context_scenarios: Scenario[] };
export type Result = { id: string; category: string; pass: boolean; got: string; expect: string; q: string };
export type Results = { total: number; pass: number; rate: number; results: Result[] };
export type Dispute = { id: string; reason: string };

export const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
export const readDisputes = (p?: string): Dispute[] => (p && existsSync(p) ? readJson<Dispute[]>(p) : []);

/** Refusals, gaps, clarify and empty answers can never be disputed: the fix must make the assistant stricter, not the test looser. */
export const disputable = (expect: string, category: string) =>
  category !== "gap" && !/unsupported|refuse|clarify|empty/.test(expect);

export const failedIds = (r: Results) => new Set(r.results.filter((x) => !x.pass).map((x) => x.id.split("#")[0]));

/** Cases and scenarios that go into qa/realistic-daily-bank.json: every failure except valid disputes. */
export function toMerge(q: Bank, r: Results, disputes: Dispute[]) {
  const failed = failedIds(r);
  const ok = new Set(disputes.filter((d) => isValidDispute(q, d)).map((d) => d.id));
  const tag = `daily-${q.date}`;
  return {
    cases: q.cases.filter((c) => failed.has(c.id) && !ok.has(c.id)).map((c) => ({ ...c, source: tag })),
    scenarios: q.context_scenarios.filter((s) => failed.has(s.id) && !ok.has(s.id)).map((s) => ({ ...s, source: tag })),
  };
}

export function isValidDispute(q: Bank, d: Dispute): boolean {
  if (!d.reason?.trim()) return false;
  const c = q.cases.find((x) => x.id === d.id);
  if (c) return disputable(c.expected_intent, c.category);
  const s = q.context_scenarios.find((x) => x.id === d.id);
  return !!s && s.turns.every((t) => disputable(t.expected_intent, "daily"));
}

/** Plain-language names for the summary. */
export const LABEL: Record<string, string> = {
  "customer.purchases": "查客人買過什麼",
  "customer.payments": "查客人付款",
  "customer.shipping": "查客人出貨",
  "customer.itemOrders": "查商品是哪張單買的",
  "order.items": "查訂單明細",
  "order.balance": "查訂單還差多少",
  "order.packing": "查訂單包貨進度",
  "orders.unpaid": "列出未付清的訂單",
  "orders.pending": "列出等候包貨的訂單",
  "orders.today": "今天的訂單數",
  "orders.byItem": "查誰買了某商品",
  "product.stock": "查商品庫存",
  "product.locations": "查商品儲位",
  "inventory.empty": "列出缺貨商品",
  "inventory.fanmade": "查飯製在庫",
  "inventory.available": "列出有貨商品",
  "procurement.current": "查本批可叫貨",
  "procurement.unpaid": "查叫貨未付清品項",
  "procurement.previous": "查上一批叫貨",
  "finance.history": "查上期結算",
  "finance.period": "本期帳務（尚未開放）",
  "finance.unsettled": "未結算訂單（尚未開放）",
};
export function plain(expect: string): string {
  const e = expect.trim();
  if (/refuse|^cost|finance\.cost/.test(e)) return "拒答成本";
  if (/^write/.test(e)) return "拒絕修改資料";
  if (/^contact/.test(e)) return "拒絕給聯絡方式";
  if (/^scope/.test(e)) return "拒絕跨庫藏";
  if (/^unsupported/.test(e)) return "回答無法處理";
  if (/^clarify/.test(e)) return "反問要查誰";
  const action = e.match(/^([a-z]+\.[a-zA-Z]+)/)?.[1];
  const base = action ? LABEL[action] ?? action : e;
  if (/\(unsupported\)/.test(e)) return LABEL[action!] ?? `${action}（尚未開放，要說明）`;
  if (/\(empty\)/.test(e)) return `${base}，查無資料要直說`;
  if (/\(clarify\)/.test(e)) return `${base}，要先反問是哪一位／哪一張`;
  return base;
}
/** "ok/customer.payments 林美玲…" → readable. */
export function plainGot(got: string): string {
  const [head, ...rest] = got.split(" ");
  const [state, action] = head.split("/");
  const text = rest.join(" ").trim();
  const what =
    state === "unsupported" ? "回答無法處理" :
    state === "clarify" ? "反問" :
    state === "empty" ? `${LABEL[action] ?? action}，說查無資料` :
    state === "search" ? "轉去商品搜尋" :
    LABEL[action] ?? action;
  return text ? `${what}（「${text.slice(0, 40)}」）` : what;
}
