import { setTimeout as wait } from "node:timers/promises";
import { parseQuestion } from "../claude/parse-question.ts";
import { rankActions } from "../claude/rank-actions.ts";
import { conversation } from "./session.ts";
import { subjectOf } from "./report.ts";
import { questions } from "../contract.ts";

const denied = (status) => ({ status, state: "denied", suggestions: [] });
// 422 依原因說明，讓使用者知道怎麼改問；訊息不含任何資料值。
function explain(reason, plan) {
  const category =
    plan.terms?.[plan.subject === "explicit" ? 1 : 0] ?? "這個";
  if (reason === "no-previous") return "這張表單還沒有上一批的結單快照。";
  if (reason === "category") return `這個庫藏沒有「${category}」分類的商品。`;
  if (reason === "filters") return "這類問題一次只能篩選一個商品分類。";
  if (reason === "period") return "這個問題不支援指定的期間。";
  if (reason === "invalid") return "這類問題目前尚未開放。";
  if (plan.action === "inventory.fanmade")
    return "這份試料未標註飯製來源。請切換「飯製、儲位與別名」情境。";
  if (plan.action?.startsWith("finance."))
    return "這個庫藏還沒有可核對的雙月結算快照（本專案帳期為雙月），暫時無法回答。";
  if (reason === "unverified") return "此庫藏的這項資料尚未核實，暫時無法回答。";
  return "資料缺少必要紀錄（例如付款或明細），暫時無法回答，不以 0 代替。";
}
const stale = () => ({ status: 409, state: "clarify", suggestions: [] });
export function chat(
  store,
  { scope, mode, user, page, session },
  clock = () => new Date(),
) {
  const identity = { scope, user, session };
  const reader = store.reader(() => identity);
  let revokeOnRead = false;
  const read = reader.read;
  reader.read = async (...args) => {
    const snapshot = await read(...args);
    if (revokeOnRead) identity.user = "revoked";
    return snapshot;
  };
  const now = () =>
    mode === "finance"
      ? new Date(Date.parse("2026-12-22T04:00Z") + clock().getTime() - started)
      : clock();
  const started = clock().getTime();
  const core = conversation(reader, now, rankActions);
  let current = {},
    version = 0;
  function clear() {
    version++;
    current = {};
    core.clear();
  }
  async function run(input, signal) {
    const ticket = ++version;
    const access = await reader.authorize(now());
    if (typeof access === "number") return denied(access);
    if (input.open) {
      const r = input.hint
        ? await core.select(page, input.hint)
        : await core.run(page);
      if (ticket !== version) return stale();
      current = {
        reference: r.reference,
        kind: r.reference ? page : undefined,
        suggestions: r.suggestions,
      };
      return r;
    }
    if (mode === "delay") await wait(500, undefined, { signal });
    if (ticket !== version) return stale();
    const context = {
      page,
      selected: current.kind ? [current.kind] : [],
      last: current.last,
      outcome: current.outcome,
    };
    let plan,
      reference = current.reference,
      offset = 0;
    if (input.order) {
      if (!current.orders?.includes(input.order)) return stale();
      reference = input.order;
      plan = {
        state: "ready",
        action: "order.items",
        subject: "selected",
        terms: [],
      };
    } else if (input.choice) {
      if (!current.choices?.includes(input.choice)) return stale();
      reference = input.choice;
      plan = current.choicePlan;
    } else if (input.next) {
      if (!current.next) return stale();
      plan = current.plan;
      offset = current.next;
    } else {
      if (
        input.action &&
        !current.suggestions?.some((s) => s.action === input.action)
      )
        return stale();
      plan = parseQuestion(
        input.action ? questions[input.action] : input.question,
        context,
      );
      if (input.action && plan.action !== input.action) return stale();
    }
    revokeOnRead = mode === "revoke";
    if (plan.state !== "ready") {
      let result;
      if (plan.state === "delegate_inventory") {
        if (
          !["products", "works", "characters"].every((g) =>
            access.grants.includes(g),
          )
        )
          return denied(403);
        const search = await store.search(scope, input.question, signal);
        result = {
          state: search.state,
          search,
          source: "商品名稱與欄位命中",
          scope,
          asOf: now().toISOString(),
        };
      } else result = { state: plan.state, message: plan.message };
      if (ticket !== version) return stale();
      if (revokeOnRead) identity.user = "revoked";
      // 拒絕、釐清或商品搜尋都不改變頁面上已選的對象：保留已驗證的引用，
      // 只把上一題標成未完成；引用失效（逾時、撤權）時才清空。
      const kept = current.reference;
      const opened = kept
        ? await core.run(page, undefined, kept)
        : await core.run(page);
      if (ticket !== version) return stale();
      if (opened.status === 409 && kept) {
        clear();
        const general = await core.run(page);
        if (general.status !== 200) return general;
        current = { suggestions: general.suggestions };
        return { ...general, ...result };
      }
      if (opened.status !== 200) {
        clear();
        return opened;
      }
      current = kept
        ? { kind: current.kind, reference: kept, suggestions: opened.suggestions }
        : { suggestions: opened.suggestions };
      return { ...opened, ...result };
    }
    if (plan.action.startsWith("procurement.") && plan.subject === "explicit") {
      // 隔離資料以 T 編表單，P/O 編商品與訂單。長句中表單可能排在商品後。
      const forms = input.question?.match(/(?<![a-z0-9])t\d+(?![a-z0-9])/gi);
      const terms = plan.terms.map((t) => t.replace(/^表單(?=t\d+$)/i, ""));
      if (forms?.length === 1 && /^[po]\d+$/i.test(terms[0]))
        terms[0] = forms[0].toLowerCase();
      plan = { ...plan, terms };
    }
    const result = await core.run(page, plan, reference, offset);
    if (ticket !== version || signal?.aborted) return stale();
    if (result.status === 401 || result.status === 403) {
      clear();
      return result;
    }
    if (result.status === 422) {
      clear();
      const general = await core.run(page);
      if (general.status !== 200) return general;
      current = { suggestions: general.suggestions };
      return {
        ...result,
        suggestions: general.suggestions,
        message: explain(result.reason, plan),
      };
    }
    const kind = subjectOf(plan.action);
    const repeat = kind
      ? {
          ...plan,
          subject: "selected",
          terms: plan.terms.slice(plan.subject === "explicit" ? 1 : 0),
        }
      : plan;
    current = {
      kind: result.reference ? kind : undefined,
      reference: result.reference,
      last: result.action,
      outcome: result.state,
      suggestions: result.suggestions,
      orders: result.rows?.map((row) => row.orderReference).filter(Boolean),
      choices: result.choices?.map((c) => c.reference),
      choicePlan: repeat,
      next: result.next,
      plan: repeat,
    };
    return result;
  }
  return { run, clear };
}
