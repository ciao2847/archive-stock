/**
 * 正式站助理的問題題庫：同一個意思的各種口語說法都要得到同一個查詢。
 * 新的說法查錯時，先加進這裡再修規則，避免一題一題上線試。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseQuestion } from "../src/lib/inventory-assistant/parse-question.ts";

type Expect = string | { action: string; name?: string };
// 「動作 → 說法」；name 是應該抓到的客人、訂單或表單名稱。
const BANK: Record<string, Expect[] | string[]> = {
  "orders.unpaid": [
    "現在沒付款的人有誰",
    "誰還沒付款",
    "誰還沒付錢",
    "誰欠款",
    "撈取沒有付款的客人資料",
    "撈出沒付款的客人",
    "列出還沒付款的客人",
    "給我未付款的客人名單",
    "幫我查還沒付清的客人",
    "幫我看一下誰還沒付",
    "有哪些客人還沒付款",
    "還沒付款的客人有哪些",
    "沒有付款的訂單",
    "有哪些訂單還沒付清",
    "未付款訂單",
    "未付款的有哪些",
    "還有誰沒匯款",
    "尚未付款的客人",
    "欠款名單",
    "哪些人還欠錢",
  ],
  "orders.pending": [
    "有哪些訂單等候包貨",
    "有誰還沒包貨",
    "哪些客人還沒出貨",
    "還沒出貨的訂單",
    "列出待出貨的訂單",
    "撈取還沒出貨的客人",
    "待包貨訂單",
    "還有哪些要包",
    "哪些訂單還沒寄",
  ],
  "orders.today": ["今天有幾筆訂單", "今天的訂單有幾筆", "今日訂單數", "今天接了幾單"],
  "customer.payments": [
    { action: "customer.payments", name: "賴瑞" },
  ],
  "customer.purchases": [],
  "customer.shipping": [],
  "finance.history": ["上期結算結果如何", "上期營收多少", "上一期結算"],
  "inventory.empty": ["哪些商品缺貨", "缺貨的商品有哪些", "列出缺貨商品"],
};
// 帶客人名稱的說法（名字放在不同位置、前後有指令詞）。
const CUSTOMER: [string, string][] = [
  ["賴瑞還沒付多少", "customer.payments"],
  ["賴瑞付款了嗎", "customer.payments"],
  ["賴瑞付清了沒", "customer.payments"],
  ["幫我查賴瑞的付款", "customer.payments"],
  ["撈取賴瑞的訂單", "customer.payments"],
  ["幫我撈取賴瑞總歷史訂單", "customer.payments"],
  ["賴瑞的歷史訂單", "customer.payments"],
  ["列出賴瑞所有訂單", "customer.payments"],
  ["客人賴瑞的訂單", "customer.payments"],
  ["賴瑞欠多少", "customer.payments"],
  ["賴瑞買過哪些商品", "customer.purchases"],
  ["賴瑞買了什麼", "customer.purchases"],
  ["幫我看賴瑞買過什麼", "customer.purchases"],
  ["撈取賴瑞購買紀錄", "customer.purchases"],
  ["賴瑞有哪些訂單還沒出貨", "customer.shipping"],
  ["賴瑞的貨寄了沒", "customer.shipping"],
  ["賴瑞還有幾件沒包", "customer.shipping"],
];
const ctx = { page: "inventory" as const, selected: [] };

for (const [action, phrases] of Object.entries(BANK))
  for (const p of phrases) {
    if (typeof p !== "string") continue;
    test(`${action}：${p}`, () => {
      const plan = parseQuestion(p, ctx);
      assert.equal(plan.state === "ready" && plan.action, action, JSON.stringify(plan));
    });
  }

for (const [q, action] of CUSTOMER)
  test(`${action}：${q}`, () => {
    const plan = parseQuestion(q, ctx);
    assert.equal(plan.state, "ready", JSON.stringify(plan));
    if (plan.state !== "ready") return;
    assert.equal(plan.action, action, JSON.stringify(plan));
    assert.deepEqual(plan.terms, ["賴瑞"], JSON.stringify(plan));
  });

// 商品問題仍交給商品搜尋。
for (const q of ["電次的商品有幾個", "波奇塔鑰匙圈還有貨嗎", "飯製海報有幾張", "電次明信片"])
  test(`商品搜尋：${q}`, () => {
    const plan = parseQuestion(q, ctx);
    assert.ok(
      plan.state === "delegate_inventory" || (plan.state === "ready" && plan.action.startsWith("inventory.")),
      JSON.stringify(plan),
    );
  });

// 接著上一題的客人追問（瀏覽器會帶回上一題的客人）。
const FOLLOW: [string, string][] = [
  ["什麼時候出庫的", "customer.shipping"],
  ["什麼時候出酷的", "customer.shipping"],
  ["何時寄出", "customer.shipping"],
  ["哪天出貨的", "customer.shipping"],
  ["寄了沒", "customer.shipping"],
  ["還沒付多少", "customer.payments"],
  ["他付清了嗎", "customer.payments"],
  ["他還買了什麼", "customer.purchases"],
];
for (const [q, action] of FOLLOW)
  test(`追問 ${action}：${q}`, () => {
    const plan = parseQuestion(q, { page: "customer", selected: ["customer"], last: "customer.purchases", outcome: "ok" });
    assert.equal(plan.state === "ready" && plan.action, action, JSON.stringify(plan));
    assert.equal(plan.state === "ready" && plan.subject, "selected", JSON.stringify(plan));
  });

