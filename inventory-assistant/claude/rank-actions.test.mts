import { test } from "node:test";
import assert from "node:assert/strict";
import { questions, type Action, type Context, type Subject } from "../contract.ts";
import { rankActions, explainRanking, PAGE_START, FLOW } from "./rank-actions.ts";
import { parseQuestion } from "./parse-question.ts";
import { recommend } from "../codex/recommend.ts";

const ALL = Object.keys(questions) as Action[];
const PAGES = Object.keys(PAGE_START) as Context["page"][];
const SUBJECTS: Subject[] = ["customer", "order", "procurement", "character", "work", "product"];
const subjectFor = (page: Context["page"]): Subject[] =>
  (SUBJECTS as string[]).includes(page) ? [page as Subject] : [];
const top3 = (c: Context, cands: readonly Action[] = ALL) => rankActions(c, cands).slice(0, 3);
const server = (c: Context, allowed: Iterable<Action> = ALL) => ({
  ...c,
  authorized: true,
  allowed: new Set<Action>(allowed),
  available: new Set<Action>(ALL),
});

test("只重排，不新增、不刪除、不重複", () => {
  const cands: Action[] = ["inventory.empty", "customer.payments", "finance.period", "customer.payments"];
  const r = rankActions({ page: "customer", selected: ["customer"] }, cands);
  assert.deepEqual([...r].sort(), ["customer.payments", "finance.period", "inventory.empty"]);
  assert.deepEqual(rankActions({ page: "customer", selected: [] }, []), []);
  // 不在契約內的 ID 不會被帶出來。
  assert.deepEqual(rankActions({ page: "customer", selected: [] }, ["x.y" as Action]), []);
});

test("9 個頁面首次開啟：依頁面推薦三題，且都能回到原 action", () => {
  assert.equal(PAGES.length, 9);
  for (const page of PAGES) {
    const c: Context = { page, selected: subjectFor(page) };
    const r = top3(c);
    assert.deepEqual(r, PAGE_START[page], page);
    for (const action of r) {
      const plan = parseQuestion(questions[action], c);
      assert.ok(plan.state === "ready" && plan.action === action, `${page} ${action} ${JSON.stringify(plan)}`);
    }
  }
});

test("每一題問完後：前三題不含剛問過的題目，且依流程延續", () => {
  for (const last of ALL) {
    const page = last.split(".")[0] as Context["page"];
    const c: Context = { page, selected: SUBJECTS, last, outcome: "ok" };
    const r = top3(c);
    assert.ok(!r.includes(last), last);
    assert.equal(new Set(r).size, 3);
    assert.equal(r[0], FLOW[last][0], `${last} → ${r.join(",")}`);
  }
});

test("情境範例：客人、叫貨、角色", () => {
  assert.deepEqual(top3({ page: "customer", selected: ["customer"] }), [
    "customer.purchases",
    "customer.payments",
    "customer.shipping",
  ]);
  assert.deepEqual(top3({ page: "customer", selected: ["customer"], last: "customer.purchases", outcome: "ok" }).slice(0, 2), [
    "customer.payments",
    "customer.shipping",
  ]);
  assert.equal(top3({ page: "procurement", selected: ["procurement"], last: "procurement.current", outcome: "ok" })[0], "procurement.unpaid");
  assert.equal(top3({ page: "character", selected: ["character"], last: "character.products", outcome: "ok" })[0], "character.stock");
});

test("上一題沒有結果：不推薦必然也沒結果的題，改看較寬範圍", () => {
  const c: Context = { page: "character", selected: ["character"], last: "character.products", outcome: "empty" };
  const r = rankActions(c, ALL);
  assert.ok(r.indexOf("character.stock") > 2, r.slice(0, 3).join(","));
  assert.equal(r[0], "character.works");
  const cust = top3({ page: "customer", selected: ["customer"], last: "customer.purchases", outcome: "empty" });
  assert.ok(!cust.includes("customer.payments") && !cust.includes("customer.shipping"), cust.join(","));
});

test("切換或清空對象：不沿用舊引用，需要對象的題目排在後面", () => {
  const c: Context = { page: "inventory", selected: [], last: "customer.purchases", outcome: "ok" };
  const r = top3(c);
  assert.deepEqual(r, PAGE_START.inventory);
  const why = explainRanking(c, ALL);
  assert.ok(why[0].reasons.some((x) => x.includes("不沿用上一題")), JSON.stringify(why[0]));
  // 換成選角色：客人的流程不再優先。
  const switched = top3({ page: "character", selected: ["character"], last: "customer.purchases", outcome: "ok" });
  assert.deepEqual(switched, PAGE_START.character);
});

test("上一題需要釐清：依頁面重新推薦", () => {
  const r = top3({ page: "order", selected: ["order"], last: "order.items", outcome: "clarify" });
  // 上一題本身仍排在最後（recommend 也會濾掉），其餘依頁面順序。
  assert.deepEqual(r.slice(0, 2), ["order.balance", "order.packing"]);
});

test("結果穩定：輸入順序不影響，重複呼叫相同", () => {
  const c: Context = { page: "work", selected: ["work", "character"], last: "work.products", outcome: "ok" };
  const a = rankActions(c, ALL);
  const b = rankActions(c, [...ALL].reverse());
  const shuffled = [...ALL].sort((x, y) => (x.length * 7 + y.charCodeAt(2)) % 3 - 1);
  assert.deepEqual(a, b);
  assert.deepEqual(a, rankActions(c, shuffled));
  assert.deepEqual(a, rankActions(c, ALL));
});

test("只看 Context 欄位：混入姓名、金額等也不影響（型別外的欄位被忽略）", () => {
  const c: Context = { page: "customer", selected: ["customer"], last: "customer.payments", outcome: "ok" };
  const leaky = { ...c, name: "小晴", phone: "0900", balance: 120, history: ["finance.period"] } as unknown as Context;
  assert.deepEqual(rankActions(leaky, ALL), rankActions(c, ALL));
});

test("每一題都有理由", () => {
  for (const page of PAGES)
    for (const r of explainRanking({ page, selected: subjectFor(page) }, ALL)) assert.ok(r.reasons.length > 0, r.action);
});

test("接上 Codex recommend：權限仍由伺服器濾，三題不重複、不含上一題", () => {
  for (const page of PAGES) {
    const c: Context = { page, selected: subjectFor(page) };
    const r = recommend(server(c), rankActions);
    assert.equal(r.length, 3, page);
    assert.equal(new Set(r.map((x) => x.action)).size, 3);
    assert.ok(r.every((x) => x.question === questions[x.action]));
  }
  const c: Context = { page: "customer", selected: ["customer"], last: "customer.purchases", outcome: "ok" };
  const allowed = ALL.filter((a) => a !== "customer.payments");
  const r = recommend(server(c, allowed), rankActions).map((x) => x.action);
  assert.ok(!r.includes("customer.payments") && !r.includes("customer.purchases"), r.join(","));
  assert.equal(r[0], "customer.shipping");
  assert.deepEqual(recommend({ ...server(c), authorized: false }, rankActions), []);
});

test("推薦題點選後：在同一上下文解析回原 action（含追問情境）", () => {
  for (const last of ALL) {
    const page = last.split(".")[0] as Context["page"];
    const c: Context = { page, selected: subjectFor(page), last, outcome: "ok" };
    for (const s of recommend(server(c), rankActions)) {
      const plan = parseQuestion(s.question, c);
      assert.ok(plan.state === "ready" && plan.action === s.action, `${last} → ${s.action} ${JSON.stringify(plan)}`);
    }
  }
});

test("第三輪：未選對象或沒有領域權限時，依頁面補訂單總覽（QA NT-10/11/12/27/31）", () => {
  const general = ALL.filter((a) => /^(inventory|orders|finance)\./.test(a));
  const noFinance = general.filter((a) => !a.startsWith("finance."));
  const top = (c: Context, cands: readonly Action[]) => rankActions(c, cands)[0];
  assert.equal(top({ page: "customer", selected: [] }, general), "orders.unpaid");
  assert.equal(top({ page: "order", selected: [] }, general), "orders.pending");
  assert.equal(top({ page: "procurement", selected: [] }, general), "orders.unpaid");
  assert.equal(top({ page: "customer", selected: [], last: "customer.payments", outcome: "clarify" }, general), "orders.unpaid");
  assert.equal(top({ page: "finance", selected: [] }, noFinance), "orders.unpaid");
  // 有財務權限時，帳務頁仍以帳務題優先。
  assert.deepEqual(rankActions({ page: "finance", selected: [] }, general).slice(0, 3), PAGE_START.finance);
});
