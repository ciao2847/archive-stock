import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { chat } from "./chat.mjs";
import { environment } from "./scenarios.mjs";
import { questions } from "../contract.ts";
let base;
before(async () => {
  base = await environment("base");
});
after(() => base.close());
function create(props = {}, db = base) {
  return chat(db, {
    session: crypto.randomUUID(),
    user: "staff",
    scope: "A",
    mode: "base",
    page: "inventory",
    ...props,
  });
}
test("九頁使用實際解析和排序，建議逐題點擊後仍在原 action", async () => {
  const pages = {
    customer: "C1",
    order: "O2",
    orders: null,
    procurement: "T1",
    character: "R1",
    work: "W1",
    product: "P1",
    finance: null,
    inventory: null,
  };
  for (const [page, hint] of Object.entries(pages)) {
    const result = await create({ page }).run({ open: true, hint });
    assert.equal(result.suggestions.length, 3);
    assert.equal(new Set(result.suggestions.map((s) => s.action)).size, 3);
    for (const s of result.suggestions) {
      assert.deepEqual(s, { action: s.action, question: questions[s.action] });
      const c = create({ page });
      await c.run({ open: true, hint });
      const r = await c.run({ action: s.action });
      assert.equal(r.action, s.action);
      assert.ok(!r.suggestions.some((next) => next.action === s.action));
    }
  }
});
test("同名選擇和訂單引用只在原對話有效，取消後不得重放", async () => {
  const c = create(),
    other = create();
  const first = await c.run({ question: "小晴買過哪些商品" });
  const choice = first.choices[0].reference;
  assert.equal((await other.run({ choice })).status, 409);
  const r = await c.run({ choice });
  assert.doesNotMatch(
    JSON.stringify(r),
    /私密備註|0912-|U_FAKE|進貨底價|private\/|台北市|小晴/,
  );
  const order = r.rows[1].orderReference;
  assert.equal((await other.run({ order })).status, 409);
  assert.equal((await c.run({ order })).action, "order.items");
  assert.equal(
    (await c.run({ question: "這筆訂單還差多少付款？" })).summary.balance,
    120,
  );
  c.clear();
  assert.equal((await c.run({ choice })).status, 409);
  assert.equal((await c.run({ question: "他還沒付多少" })).state, "clarify");
});
test("未登入、匿名、非成員、無欄位權限和撤權都不回資料", async () => {
  for (const [user, scope, mode, status] of [
    ["", "A", "base", 401],
    ["anonymous", "A", "base", 403],
    ["staff", "B", "base", 403],
    ["viewer", "A", "base", 403],
    ["employee", "A", "revoke", 403],
  ]) {
    const c = create({ scope, user, mode });
    const r = await c.run({ question: "O2還差多少" });
    assert.equal(r.status, status);
    assert.deepEqual(r.suggestions, []);
    assert.ok(!r.rows);
  }
  const c = create({ user: "viewer" });
  assert.equal((await c.run({ open: true })).suggestions.length, 2);
  assert.equal((await c.run({ action: "orders.pending" })).status, 409);
});
test("委派舊版全品類搜尋只顯示同庫商品，拒絕個資和任意 action", async () => {
  const c = create();
  const r = await c.run({ question: "小藍的吊飾" });
  assert.equal(r.search.totalProducts, 1);
  assert.equal(r.search.sources[0].sku, "P2");
  assert.equal((await c.run({ action: r.suggestions[0].action })).status, 200);
  assert.equal((await c.run({ question: "小晴的電話" })).state, "unsupported");
  assert.equal((await c.run({ action: "customer.payments" })).status, 409);
});
for (const [mode, q, verify] of [
  [
    "advanced",
    "飯制目前有幾種在庫",
    (r) => assert.deepEqual(r.summary.units, { 張: 4, 個: 3 }),
  ],
  [
    "packing",
    "O1包貨到哪裡",
    (r) => assert.match(r.rows[0].breakdown, /未包 2張.*未包 1個/),
  ],
  [
    "receipt",
    "T1 本批可叫貨多少件",
    (r) => assert.equal(r.summary.quantity, 5),
  ],
  ["bundle", "O8還差多少付款", (r) => assert.equal(r.summary.balance, 0)],
  ["finance", "今天有幾筆有效訂單", (r) => assert.equal(r.summary.orders, 3)],
  ["many", "目前有哪些商品在庫？", (r) => assert.equal(r.total, 25)],
]) {
  test("QA 擴充情境 " + mode, async (t) => {
    const env = await environment(mode);
    t.after(() => env.close());
    const c = create({ mode }, env);
    const result = await c.run({ question: q });
    verify(result);
    if (mode === "many")
      assert.equal((await c.run({ next: true })).rows.length, 5);
    if (mode === "receipt") {
      assert.equal(
        (await c.run({ question: "T1哪些品項還沒付清" })).summary.quantity,
        4,
      );
      assert.equal(
        (await c.run({ question: "上一批呢？" })).summary.closedAt,
        "2026-12-10T18:00:00+08:00",
      );
    }
  });
}
test("拒絕或釐清後保留頁面已選的客人，追問仍可回答", async () => {
  const c = create({ page: "customer" });
  await c.run({ open: true, hint: "C1" });
  const refused = await c.run({ question: "他的電話是多少" });
  assert.equal(refused.state, "unsupported");
  assert.equal(refused.suggestions.length, 3);
  const shopped = await c.run({ question: "他買過哪些商品" });
  assert.equal(shopped.action, "customer.purchases");
  assert.equal((await c.run({ question: "這筆訂單還差多少" })).state, "clarify");
  assert.equal(
    (await c.run({ question: "他還沒付多少" })).summary.balance,
    120,
  );
  // 清空後才真的失效。
  c.clear();
  assert.equal((await c.run({ question: "他還沒付多少" })).state, "clarify");
});

// 第三輪 Antigravity 報告的重現步驟（qa/round3-report.md §4）。
test("P1-1 飯製海報只算海報，單位不合併", async (t) => {
  const env = await environment("advanced");
  t.after(() => env.close());
  const r = await create({ mode: "advanced" }, env).run({ question: "飯製海報有幾種在庫？" });
  assert.equal(r.action, "inventory.fanmade");
  assert.equal(r.category, "海報");
  assert.deepEqual(r.summary, { products: 1, units: { 張: 4 } });
});
test("P1-2 「作品的角色」直接鎖定該作品的角色", async () => {
  const c = create({ page: "character" });
  await c.run({ open: true });
  const r = await c.run({ question: "星海來信的小藍有哪些商品？" });
  assert.equal(r.state, "ok");
  assert.deepEqual(r.summary.units, { 張: 5, 個: 2 });
  const pendant = await c.run({ question: "星海來信的小藍有哪幾款吊飾？各款還剩多少？" });
  assert.deepEqual(pendant.summary.units, { 個: 2 });
  // 沒有作品限定時仍要選，不自動合併同名角色。
  assert.equal((await c.run({ question: "角色小藍有哪些商品" })).choices.length, 2);
});
test("P1-3 叫貨頁長句帶訂單或商品編號，仍查已選表單", async (t) => {
  const env = await environment("receipt");
  t.after(() => env.close());
  const c = create({ mode: "receipt", page: "procurement" }, env);
  await c.run({ open: true, hint: "T1" });
  const unpaid = await c.run({ question: "T1 加上 O6 後有哪些未付清件數？" });
  assert.equal(unpaid.action, "procurement.unpaid");
  assert.equal(unpaid.summary.quantity, 4);
  const previous = await c.run({ question: "P1 後來漲價到 150 元，T1 上一批快照金額會變嗎？" });
  assert.equal(previous.action, "procurement.previous");
  assert.equal(previous.summary.quantity, 6);
});
test("P1-4 作品頁「那它」與「還有現貨嗎」連續追問", async () => {
  const c = create({ page: "work" });
  await c.run({ open: true, hint: "W1" });
  assert.equal((await c.run({ question: "這部作品有哪些商品？" })).state, "ok");
  const roles = await c.run({ question: "那它有哪些已確認的角色？" });
  assert.equal(roles.action, "work.characters");
  assert.deepEqual(roles.rows, [{ character: "小藍" }]);
  const stock = await c.run({ question: "還有現貨嗎？" });
  assert.equal(stock.action, "work.stock");
  assert.deepEqual(stock.summary.units, { 張: 5, 個: 2 });
});
test("P2-2 422 依原因說明", async () => {
  const c = create({ page: "inventory" });
  await c.run({ open: true });
  const none = await c.run({ question: "目前有哪些拼圖在庫" });
  assert.equal(none.status, 422);
  assert.equal(none.message, "這個庫藏沒有「拼圖」分類的商品。");
  const t2 = create({ page: "procurement" });
  await t2.run({ open: true, hint: "T2" });
  const previous = await t2.run({ question: "上一批各品項叫了多少？" });
  assert.equal(previous.message, "這張表單還沒有上一批的結單快照。");
});
test("P2-3 雙月結算快照：只回本庫藏，無財務權限拒絕", async (t) => {
  const env = await environment("finance");
  t.after(() => env.close());
  const a = create({ mode: "finance", user: "employee", page: "finance" }, env);
  const r = await a.run({ question: "上期結算結果如何？" });
  assert.equal(r.action, "finance.history");
  assert.deepEqual(r.rows, [{ revenue: 4200 }]);
  assert.equal(r.summary.start, "2026-09-01");
  const b = create({ mode: "finance", user: "employee", scope: "B", page: "finance" }, env);
  assert.deepEqual((await b.run({ question: "上期結算結果如何？" })).rows, [{ revenue: 9900 }]);
  const staff = create({ mode: "finance", page: "finance" }, env);
  assert.equal((await staff.run({ question: "上期結算結果如何？" })).status, 403);
});
test("P2-5 不能依品類篩選的問題回釐清，不回 422", async () => {
  const c = create({ page: "customer" });
  await c.run({ open: true, hint: "C1" });
  const r = await c.run({ question: "他買過哪些吊飾" });
  assert.equal(r.state, "clarify");
  assert.match(r.message, /還不能依「吊飾」分類篩選/);
});
