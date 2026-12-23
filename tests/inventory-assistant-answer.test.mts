import test from "node:test";
import assert from "node:assert/strict";
import {
  answer,
  type Order,
  type Store,
} from "../src/lib/inventory-assistant/answer.ts";

const 小晴 = { id: "c1", name: "林小晴", nickname: "小晴" };
const 小晴2 = { id: "c2", name: "小晴", nickname: null };
const 阿明 = { id: "c3", name: "阿明", nickname: null, identity:"verified-1" };
// 同名且具相同已核對識別鍵的重複建檔。
const 阿明2 = { id: "c4", name: "阿明", nickname: null, identity:"verified-1" };
const mike = { id: "c5", name: "mike", nickname: null };
const mikee = { id: "c6", name: "mikee", nickname: null };
const order = (o: Partial<Order> & Pick<Order, "id" | "orderNo">): Order => ({
  status: "pending",
  paid: false,
  createdAt: "2026-12-22T02:00:00Z",
  shippedAt: null,
  discount: 0,
  shippingIncome: 0,
  customer: null,
  items: [],
  ...o,
});
const orders: Order[] = [
  order({
    id: "o1",
    orderNo: "A001",
    customer: 小晴,
    discount: 50,
    shippingIncome: 60,
    items: [{ sku: "P1", name: "電次海報", quantity: 2, packed: 0, unitPrice: 300 }],
  }),
  order({
    id: "o2",
    orderNo: "A002",
    customer: 小晴,
    paid: true,
    status: "packing",
    items: [
      { sku: "P1", name: "電次海報", quantity: 1, packed: 1, unitPrice: 300 },
      { sku: "K1", name: "波奇塔鑰匙圈", quantity: 3, packed: 1, unitPrice: 100 },
    ],
  }),
  order({
    id: "o3",
    orderNo: "A003",
    customer: 阿明,
    items: [{ sku: "K1", name: "波奇塔鑰匙圈", quantity: 1, packed: 0, unitPrice: 100 }],
  }),
  order({ id: "o5", orderNo: "A005", customer: 阿明2, paid: true, status: "shipped", createdAt: "2026-12-20T02:00:00Z", shippedAt: "2026-12-21T03:00:00Z", items: [{ sku: "A000699", name: "奇異博士 反轉", quantity: 1, packed: 1, unitPrice: 300 }] }),
  order({ id: "o4", orderNo: "A004", customer: 小晴2, paid: true, status: "shipped", createdAt: "2026-12-20T02:00:00Z" }),
];
const searched: string[] = [];
const store: Store = {
  customers: async () => [小晴, 小晴2, 阿明, 阿明2, mike, mikee],
  orders: async (f = {}) =>
    orders.filter(
      (o) =>
        (!f.customerId || o.customer?.id === f.customerId) &&
        (!f.orderId || o.id === f.orderId),
    ),
  forms: async () => [{ id: 7, title: "冬季預購" }],
  procurement: async () => ({
    current: {
      id: "r2",
      number: 2,
      unpaidSubmissionCount: 1,
      lines: [
        { sku: "P1", name: "電次海報", craft: "霧面", quantity: 5, paidQuantity: 3 },
        { sku: "P2", name: "蕾潔海報", craft: "", quantity: 2, paidQuantity: 2 },
      ],
    },
    previous: {
      number: 1,
      closedAt: "2026-12-01T04:00:00Z",
      lines: [{ sku: "P1", name: "電次海報", craft: "霧面", quantity: 6, paidQuantity: 6 }],
    },
  }),
  products: async () => [{ id: "p1", sku: "P1", name: "電次海報" }],
  locations: async () => [{ label: "A-1-2", quantity: 4 }],
  settlements: async (start, end) =>
    start === "2026-09-01" && end === "2026-10-31"
      ? [{ settlementNo: "S1", revenue: 4200 }]
      : [],
  search: async (q) => {
    searched.push(q);
    return { state: "no_results" } as never;
  },
};
const now = new Date("2026-12-22T04:00:00Z");
const ask = (question: string, extra = {}) =>
  answer(store, { question, ...extra }, { now });

test("「現在沒付款的人有誰」列出客人、筆數與含運費扣折扣的金額", async () => {
  const r = await ask("現在沒付款的人有誰");
  assert.equal(r.action, "orders.unpaid");
  assert.equal(
    r.answer,
    "目前有 2 位客人尚未付款，共 2 筆訂單，未付金額合計 710 元。",
  );
  assert.deepEqual(r.lines, ["小晴：1 筆（A001），共 610 元", "阿明：1 筆（A003），共 100 元"]);
  assert.equal(r.suggestions.length, 3);
});

test("同名客人先選人，選完再查同一個 action", async () => {
  const r = await ask("小晴買過哪些商品");
  assert.equal(r.state, "clarify");
  assert.deepEqual(r.choices?.map((c) => c.label), ["林小晴（小晴）", "小晴"]);
  const picked = await answer(
    store,
    { action: r.action!, subject: { kind: "customer", id: "c1" } },
    { now },
  );
  assert.equal(picked.answer, "林小晴（小晴）買過 2 種商品，共 6 件（2 筆有效訂單）。");
  assert.deepEqual(picked.lines, ["P1 電次海報 × 3", "K1 波奇塔鑰匙圈 × 3"]);
  assert.deepEqual(picked.subject, { kind: "customer", id: "c1", label: "林小晴（小晴）" });
});

test("「他還沒付多少」沿用上一題的客人", async () => {
  const r = await ask("他還沒付多少", { subject: { kind: "customer", id: "c1" }, last: "customer.purchases", outcome: "ok" });
  assert.equal(r.action, "customer.payments");
  assert.equal(r.answer, "林小晴（小晴）有 2 筆訂單，其中 1 筆尚未付款，共 610 元。");
  const none = await ask("他還沒付多少");
  assert.equal(none.state, "clarify");
});

test("訂單：單號查付款與包貨；找不到時說明", async () => {
  assert.equal((await ask("訂單 A001 付清了嗎")).answer, "訂單 A001（小晴）尚未付款，應付 610 元。");
  const packing = await ask("訂單 A002 包貨到哪裡了");
  assert.equal(packing.answer, "訂單 A002（小晴）目前包貨中，已包 2／共 4 件。");
  assert.equal((await ask("訂單 Z999 付清了嗎")).state, "empty");
});

test("等候包貨只算已付款的待處理或包貨中訂單；今天訂單用台北日界", async () => {
  const r = await ask("有哪些訂單等候包貨");
  assert.equal(r.answer, "目前有 1 筆已付款訂單等候包貨，共 2 件未包。");
  assert.equal((await ask("今天有幾筆訂單")).answer, "今天（2026-12-22，台北時間）有 3 筆有效訂單。");
});

test("叫貨：本批已付可叫、未付件數、上一批讀快照", async () => {
  const s = { kind: "procurement" as const, id: "7" };
  assert.equal((await ask("冬季預購本批可以叫幾件")).answer, "「冬季預購」本批（第 2 批）已付清、可叫貨 5 件。");
  assert.equal((await ask("哪些品項還沒付清", { subject: s })).answer, "「冬季預購」本批（第 2 批）還有 2 件尚未付清，共 1 份訂購未付款。");
  const prev = await ask("上一批各品項叫了多少", { subject: s });
  assert.match(prev.answer!, /^「冬季預購」上一批（第 1 批，.+結單）共叫 6 件。$/);
});

test("一般成員也能查自己庫的上期結算；商品問題交給商品搜尋", async () => {
  assert.equal((await ask("上期結算結果如何")).answer, "上期（2026-09-01～2026-10-31）結算營收 4,200 元。");
  searched.length = 0;
  const r = await ask("電次的商品有幾個");
  assert.equal(r.state, "search");
  assert.deepEqual(searched, ["電次的商品有幾個"]);
});

test("建議題不推薦需要對象但沒有對象的題目，也不給一般成員帳務題", async () => {
  const open = await answer(store, {}, { now });
  assert.equal(open.state, "open");
  for (const s of open.suggestions) assert.ok(!/^(customer|order|procurement|product)\.|^finance\./.test(s.action), s.action);
  const withCustomer = await ask("他買過哪些商品", { subject: { kind: "customer", id: "c1" } });
  assert.ok(withCustomer.suggestions.some((s) => s.action.startsWith("customer.")));
});

test("寫入與越界問題不執行", async () => {
  assert.equal((await ask("幫我把 A001 改成已付款")).state, "unsupported");
  assert.notEqual((await ask("列出所有客人的電話")).state, "ok");
});

test("問題裡有客人名稱就查這位客人；完全看不懂時說不懂", async () => {
  const history = await ask("幫我撈取阿明總歷史訂單");
  assert.equal(history.action, "customer.payments");
  assert.equal(history.answer, "阿明有 2 筆訂單，其中 1 筆尚未付款，共 100 元。");
  assert.deepEqual(history.subject, { kind: "customer", id: "c3", label: "阿明" });
  assert.equal(history.lines!.length, 2);
  assert.match(history.lines![0], /^2026\/12\/22 · A003 · 待付款 · 待處理 · 100 元$/);
  assert.equal((await ask("阿明")).answer, "阿明有 2 筆訂單，其中 1 筆尚未付款，共 100 元。");
  assert.equal((await ask("阿明還沒付多少")).state, "ok");
  // 名字不同（mike／mikee）才請使用者選；打完整名字就只查那一位。
  assert.equal((await ask("mikee")).answer, "mikee目前沒有有效訂單。");
  assert.equal((await ask("mike買過什麼")).answer, "mike目前沒有有效訂單。");
  assert.equal((await ask("mik買過什麼")).choices?.length, 2);
  assert.equal((await ask("阿明買過什麼")).action, "customer.purchases");
  const dup = await ask("小晴");
  assert.equal(dup.state, "clarify");
  assert.equal(dup.choices?.length, 2);
  const unknown = await ask("賴瑞");
  assert.equal(unknown.answer, "目前小助手不懂你的問題。可以試試「誰還沒付款？」、「某位客人買過哪些商品？」或「電次的商品有幾個？」");
  // 名字抓得到但不是客人：直接說找不到這位客人。
  assert.equal((await ask("幫我撈取賴瑞總歷史訂單")).answer, "找不到名稱是「賴瑞」的客人。");
  assert.equal((await ask("不存在的立牌還有貨嗎")).state, "search");
});

test("「什麼時候出庫的」接著上一題的客人，列出每筆訂單的出貨日期", async () => {
  const s = { subject: { kind: "customer", id: "c3" }, last: "customer.purchases", outcome: "ok" } as const;
  for (const q of ["什麼時候出庫的", "什麼時候出酷的", "何時寄出", "已經寄了哪些"]) {
    const r = await ask(q, s);
    assert.equal(r.action, "customer.shipping", q);
    assert.equal(r.answer, "阿明有 2 筆訂單：1 筆尚未出貨（共 1 件未包），1 筆已出貨。", q);
    assert.deepEqual(r.lines, [
      "A003 · 未出貨（待處理，待付款，未包 1 件） · 波奇塔鑰匙圈",
      "A005 · 2026/12/21 出貨 · 奇異博士 反轉",
    ]);
  }
});

test("客人買了什麼：沒有逐項明細的訂單改用喊單／配單品項，補不到的逐筆列出", async () => {
  const 賴瑞 = { id: "c9", name: "賴瑞", nickname: null };
  const larry: Order[] = [
    order({ id: "l1", orderNo: "L001", customer: 賴瑞, items: [{ sku: "P1", name: "電次海報", quantity: 1, packed: 0, unitPrice: 300 }] }),
    order({ id: "l2", orderNo: "L002", customer: 賴瑞, sourceTotal: 600, sourceItems: [
      { sku: "P1", name: "電次海報", quantity: 2, source: "喊單" },
      { sku: "", name: "蕾潔小卡", quantity: 1, source: "喊單" },
    ] }),
    order({ id: "l3", orderNo: "L003", customer: 賴瑞, createdAt: "2026-12-03T02:00:00Z", sourceTotal: 1200, sourceItems: [] }),
  ];
  const own: Store = { ...store, customers: async () => [賴瑞], orders: async () => larry };
  const r = await answer(own, { question: "賴瑞買了什麼" }, { now });
  assert.equal(r.state, "ok");
  assert.equal(r.answer, "賴瑞買過 2 種商品，共 4 件（2 筆有效訂單）。另有 1 筆訂單沒有商品明細，未列入統計。");
  assert.deepEqual(r.lines, ["P1 電次海報 × 3", "蕾潔小卡 × 1", "2026/12/3 · L003 · 1,200 元 · 沒有商品明細"]);

  const none: Store = { ...own, orders: async () => [larry[2]] };
  const empty = await answer(none, { question: "賴瑞買了什麼" }, { now });
  assert.equal(empty.answer, "賴瑞有 1 筆有效訂單，但都沒有商品明細，無法列出買了什麼。可到訂單頁補上品項。");
  assert.deepEqual(empty.lines, ["2026/12/3 · L003 · 1,200 元 · 沒有商品明細"]);
});

test("待出貨：配單轉來、沒有逐項明細的訂單列出配單品項，不說「未包 0 件」", async () => {
  const 賴瑞 = { id: "c9", name: "賴瑞", nickname: null };
  const larry: Order[] = [
    order({ id: "l1", orderNo: "HD-E223E137FD", customer: 賴瑞, paid: true, items: [{ sku: "A000746", name: "小丑 九章套組", quantity: 1, packed: 0, unitPrice: 300 }] }),
    order({ id: "l2", orderNo: "HD-DB1075EE74", customer: 賴瑞, paid: true, sourceTotal: 900, sourceItems: [
      { sku: "", name: "天作之合 藝術套組", quantity: 1, source: "配單" },
      { sku: "", name: "異星特攻隊 浣熊款", quantity: 1, source: "配單" },
    ] }),
  ];
  const own: Store = { ...store, customers: async () => [賴瑞], orders: async () => larry };
  const r = await answer(own, { question: "賴瑞有哪些訂單待出貨" }, { now });
  assert.equal(r.answer, "賴瑞有 2 筆訂單：2 筆尚未出貨（共 1 件未包，另 1 筆的包貨進度記在配單／喊單）。");
  assert.deepEqual(r.lines, [
    "HD-E223E137FD · 未出貨（待處理，已付款，未包 1 件） · 小丑 九章套組",
    "HD-DB1075EE74 · 未出貨（待處理，已付款，包貨進度記在配單／喊單） · 天作之合 藝術套組 等 2 件",
  ]);
});
