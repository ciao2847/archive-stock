// 題庫判定：一句問題在現行解析規則下算通過、失敗還是待實作。測試與報告共用。
import { readFileSync } from "node:fs";
import { parseQuestion } from "../../src/lib/inventory-assistant/parse-question.ts";
import type { Context } from "../../src/lib/inventory-assistant/contract.ts";

export type Status = "ok" | "gap" | "new";
export type Row = {
  id: string;
  source: "claude" | "antigravity";
  action: string;
  kind: "phrasing" | "contrast" | "followup";
  question: string;
  context: Partial<Context> | null;
  expect: string;
  seen?: boolean;
  overlap?: boolean;
};
export type Verdict = {
  verdict: "pass" | "fail" | "todo";
  got: string;
  /** 被認成另一個能回答的 action：使用者會拿到錯的答案。 */
  wrongAnswer: boolean;
  why?: string;
};

const bank = JSON.parse(readFileSync(new URL("./question-bank.json", import.meta.url), "utf8")) as {
  status: Record<string, Status>;
  rows: Row[];
};
export const STATUS = bank.status;
export const ROWS = bank.rows;

/** answer.ts 交給商品搜尋的 action：解析成 delegate_inventory 也由商品搜尋回答。 */
const SEARCH = new Set([
  "inventory.available",
  "inventory.empty",
  "inventory.fanmade",
  "product.stock",
  "work.products",
  "work.stock",
  "character.products",
  "character.stock",
]);
const DEFAULT_CTX: Context = { page: "inventory", selected: [] };
/** 題庫的 action 名稱與契約不同的：product.buyers 由 orders.byItem（從商品反查訂單）回答。 */
const ALIAS: Record<string, readonly string[]> = { "product.buyers": ["orders.byItem", "customer.itemOrders"] };

export function judge(row: Row): Verdict {
  const ctx = { ...DEFAULT_CTX, ...(row.context ?? {}) } as Context;
  const plan = parseQuestion(row.question, ctx);
  const got = plan.state === "ready" ? plan.action : plan.state;
  const isAction = (s: string) => s.includes(".");
  const e = row.expect;
  const same = (g: string) => g === e || (ALIAS[e] ?? []).includes(g);
  const wrongAnswer = plan.state === "ready" && !same(got);

  // 反例最重要的一條：不能被認成它要對照的那一題。
  if (row.kind === "contrast" && e !== row.action && got === row.action)
    return { verdict: "fail", got, wrongAnswer: true, why: `被認成對照題 ${row.action}` };

  // 反例沒有選對象時，回「請先選客人／表單…」也達到目的（沒有被認成對照題）。
  const SUBJECT_DOMAINS = ["customer", "order", "procurement", "character", "work", "product"];
  if (row.kind === "contrast" && got === "clarify" && isAction(e) && SUBJECT_DOMAINS.includes(e.split(".")[0]) && !row.context?.selected?.length)
    return { verdict: "pass", got, wrongAnswer: false };

  let ok: boolean;
  if (e === "refuse") ok = got === "unsupported";
  else if (e === "clarify") ok = got === "clarify";
  else if (e === "not_understood") ok = got === "unsupported" || got === "clarify";
  else if (e === "search") ok = got === "delegate_inventory" || /^(inventory|product)\./.test(got);
  else if (!isAction(e)) ok = false;
  else if (STATUS[e] === "ok") ok = got === e || (SEARCH.has(e) && got === "delegate_inventory");
  else if (STATUS[e] === "gap") ok = same(got) || got === "unsupported";
  else {
    // ⬜ 尚未實作：現況只要不答錯就好；標成待辦，等實作後改成正式測試。
    return { verdict: "todo", got, wrongAnswer, why: wrongAnswer ? `尚未實作，但被認成 ${got}，會答錯` : undefined };
  }
  return ok ? { verdict: "pass", got, wrongAnswer: false } : { verdict: "fail", got, wrongAnswer, why: `預期 ${e}` };
}
