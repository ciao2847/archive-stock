// 東東「AI 助理詞彙與對話脈絡擴充」迴歸測試：四輪原文、保留對象、反查訂單、缺口誤殺與口語詞彙。
import test from "node:test";
import assert from "node:assert/strict";
import { answer, type Order, type Store } from "../src/lib/inventory-assistant/answer.ts";
import { parseQuestion } from "../src/lib/inventory-assistant/parse-question.ts";
import type { Context } from "../src/lib/inventory-assistant/contract.ts";
import { parseQuery } from "../src/lib/poster-search/parse-query.ts";
import { productionExchange } from "../src/components/assistant/production-exchange.ts";

const 賴瑞 = { id: "c1", name: "賴瑞", nickname: null };
const 小晴 = { id: "c2", name: "林小晴", nickname: "小晴" };
const order = (o: Partial<Order> & Pick<Order, "id" | "orderNo">): Order => ({
  status: "pending",
  paid: false,
  createdAt: "2026-12-03T02:00:00Z",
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
    orderNo: "HD-73617B3358",
    customer: 賴瑞,
    paid: true,
    status: "packing",
    createdAt: "2026-11-20T02:00:00Z",
    items: [{ sku: "A000700", name: "電次海報", quantity: 1, packed: 0, unitPrice: 300 }],
  }),
  // 配單還沒入庫：沒有逐項明細，只有配單登記的品項（名稱帶國旗）。
  order({
    id: "o2",
    orderNo: "HD-DB1075EE74",
    customer: 賴瑞,
    sourceTotal: 1200,
    sourceItems: [
      { sku: "", name: "🇰🇷 天作之合 藝術套組", quantity: 1, source: "配單" },
      { sku: "", name: "🇰🇷 異星特攻隊 浣熊款", quantity: 1, source: "配單" },
      { sku: "", name: "🇰🇷 異星特攻隊 狐狸款", quantity: 1, source: "配單" },
    ],
  }),
  order({
    id: "o3",
    orderNo: "HD-00000003",
    customer: 小晴,
    paid: true,
    status: "shipped",
    shippedAt: "2026-12-10T02:00:00Z",
    items: [{ sku: "K9", name: "天作之合 藝術套組", quantity: 2, packed: 2, unitPrice: 500 }],
  }),
];
const store: Store = {
  customers: async () => [賴瑞, 小晴],
  orders: async (f = {}) =>
    orders.filter(
      (o) => (!f.customerId || o.customer?.id === f.customerId) && (!f.orderId || o.id === f.orderId),
    ),
  forms: async () => [],
  procurement: async () => {
    throw new Error("not used");
  },
  products: async () => [{ id: "p9", sku: "K9", name: "天作之合 藝術套組" }],
  locations: async () => [],
  settlements: async () => [],
  search: async () => ({ state: "no_results" }) as never,
};
const now = new Date("2026-12-23T04:00:00Z");

/** 用正式站的瀏覽器端對話物件串真的 answer()，與網站一樣只靠瀏覽器帶回上一題的對象。 */
function chat(t: test.TestContext, db: Store = store) {
  t.mock.method(globalThis, "fetch", async (_: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    delete body.inventory;
    delete body.page;
    const data = await answer(db, body, { now });
    return new Response(JSON.stringify({ success: true, data }), { status: 200 });
  });
  const send = productionExchange("00000000-0000-4000-8000-000000000001");
  return async (question: string) => (await send({ question })) as Awaited<ReturnType<typeof answer>>;
}

const 第三輪 = "🇰🇷 天作之合 藝術套組 × 1\n🇰🇷 異星特攻隊 浣熊款 × 1 又是哪筆訂單的";

test("四輪原文：買了什麼 → 他的訂單 → 貼商品問哪筆 → 他還有哪些沒出貨", async (t) => {
  const ask = chat(t);
  const r1 = await ask("賴瑞買了什麼東西");
  assert.equal(r1.state, "ok");
  assert.equal(r1.action, "customer.purchases");
  assert.match(r1.answer!, /賴瑞/);

  const r2 = await ask("他的訂單呢");
  assert.equal(r2.state, "ok");
  assert.equal(r2.action, "customer.payments");
  assert.match(r2.lines!.join("\n"), /HD-DB1075EE74/);

  const r3 = await ask(第三輪);
  assert.equal(r3.state, "ok", r3.answer);
  assert.equal(r3.action, "customer.itemOrders");
  assert.doesNotMatch(r3.answer!, /尚未開放/);
  assert.match(r3.answer!, /這 2 項商品都在訂單 HD-DB1075EE74/);
  assert.match(r3.answer!, /2026\/12\/3 下單 · 待付款 · 訂單待處理、未出貨/);
  const lines = r3.lines!.join("\n");
  assert.match(lines, /天作之合 藝術套組 → HD-DB1075EE74/);
  assert.match(lines, /異星特攻隊 浣熊款 → HD-DB1075EE74 .*這項尚未入庫、還沒包/);
  // 同一筆還買了什麼（「跟哪個一起買的」）。
  assert.match(lines, /HD-DB1075EE74 同一筆還有：🇰🇷 異星特攻隊 狐狸款 × 1/);
  // 只查這位客人：別人的同名商品訂單不出現。
  assert.doesNotMatch(lines, /HD-00000003|小晴/);

  const r4 = await ask("他還有哪些沒有出貨");
  assert.equal(r4.state, "ok", r4.answer);
  assert.equal(r4.action, "customer.shipping");
  assert.match(r4.answer!, /賴瑞有 2 筆訂單：2 筆尚未出貨/);
});

test("尚未開放、需要釐清、找不到都保留已選客人；取消或說出新名字才換", async (t) => {
  const ask = chat(t);
  await ask("賴瑞買了什麼東西");
  const gap = await ask("套組還剩幾個位置");
  assert.equal(gap.state, "unsupported");
  assert.equal(gap.subject?.id, "c1");
  assert.equal((await ask("他還有哪些沒有出貨")).state, "ok");

  const contact = await ask("他的電話是多少");
  assert.equal(contact.state, "unsupported");
  assert.equal(contact.subject?.id, "c1");
  assert.equal((await ask("他還有哪些沒有出貨")).state, "ok");

  // 貼了找不到的商品：回找不到，客人照樣保留。
  const none = await ask("不存在的東西 × 1 是哪筆訂單的");
  assert.equal(none.state, "empty");
  assert.match(none.answer!, /賴瑞的有效訂單裡找不到「不存在的東西」/);
  assert.equal((await ask("他還有哪些沒有出貨")).state, "ok");

  // 取消：不再沿用。
  const cancel = await ask("算了");
  assert.equal(cancel.subject, undefined);
  assert.notEqual((await ask("他還有哪些沒有出貨")).state, "ok");

  await ask("賴瑞買了什麼東西");
  assert.equal((await ask("算了取消")).subject, undefined);
  assert.notEqual((await ask("他還有哪些沒有出貨")).state, "ok");

  // 說出新名字：換成新的客人。
  await ask("賴瑞買了什麼東西");
  const other = await ask("小晴買了什麼");
  assert.equal(other.subject?.id, "c2");
  assert.match((await ask("他還有哪些沒有出貨")).answer!, /小晴/);
});

test("沒有客人時反查：同庫全部訂單，只帶訂單編號與客人顯示名稱", async () => {
  const r = await answer(store, { question: "天作之合 藝術套組是誰買的" }, { now });
  assert.equal(r.state, "ok", r.answer);
  assert.equal(r.action, "orders.byItem");
  assert.match(r.answer!, /有 2 筆訂單含「天作之合 藝術套組」/);
  const lines = r.lines!.join("\n");
  assert.match(lines, /HD-00000003 · 小晴 · 2026\/12\/3 下單 · 已付款 · 已出貨（2026\/12\/10）/);
  assert.match(lines, /HD-DB1075EE74 · 賴瑞 · 2026\/12\/3 下單 · 待付款/);
  // 反查不是下一題建議。
  assert.ok(r.suggestions.every((s) => s.action !== "orders.byItem" && s.action !== "customer.itemOrders"));

  // 「賴瑞的天作之合」：前半是同庫客人名稱時只查那位客人。
  const own = await answer(store, { question: "賴瑞的天作之合是哪筆訂單" }, { now });
  assert.equal(own.action, "orders.byItem");
  assert.match(own.answer!, /HD-DB1075EE74/);
  assert.doesNotMatch(own.lines!.join("\n"), /HD-00000003/);

  // 已選商品：「這款誰買的」用選取的商品。
  const picked = await answer(store, { question: "這款誰買的", subject: { kind: "product", id: "p9" } }, { now });
  assert.equal(picked.action, "orders.byItem");
  assert.match(picked.lines!.join("\n"), /HD-00000003/);

  // 沒說商品：請使用者說出或貼上商品名稱。
  const ask = await answer(store, { question: "這款商品在哪些訂單裡" }, { now });
  assert.equal(ask.state, "clarify");
  assert.match(ask.answer!, /請說出或貼上商品名稱/);
});

const c = (selected: Context["selected"] = [], page: Context["page"] = "customer"): Context => ({ page, selected });
const plan = (q: string, ctx: Context) => {
  const p = parseQuestion(q, ctx);
  return p.state === "ready" ? p.action : `${p.state}:${"message" in p ? p.message : ""}`;
};

test("缺口詞出現在商品名稱：問訂單、付款、出貨、庫存或反查時照常查詢", () => {
  const customer = c(["customer"]);
  for (const [q, ctx, want] of [
    [第三輪, customer, "customer.itemOrders"],
    ["他的藝術套組付款了嗎", customer, "customer.payments"],
    ["他的加購特典出貨了嗎", customer, "customer.shipping"],
    ["他買的飯製商品付了嗎", customer, "customer.payments"],
    ["他的配單出貨了沒", customer, "customer.shipping"],
    ["他的市集限定款寄了嗎", customer, "customer.shipping"],
    ["ps-a12 格紋吊飾 × 1 是哪筆訂單", customer, "customer.itemOrders"],
    ["加購特典 × 1 是哪筆訂單", customer, "customer.itemOrders"],
    ["飯製海報誰買的", c([], "inventory"), "orders.byItem"],
  ] as const)
    assert.equal(plan(q, ctx), want, q);
});

test("真的在問缺口業務時仍回尚未開放", () => {
  const all = c(["customer", "order", "product"]);
  for (const q of [
    "套組還剩幾個位置",
    "套組認領到哪了",
    "哪些位置被認走了",
    "哪些預購還沒付清？",
    "飯製訂單有幾筆沒付",
    "加購的有哪些",
    "標籤列印狀態",
    "攤位今天賣了多少",
    "a3 櫃放了什麼",
    "誰買最多",
    "這款售價多少",
  ])
    assert.match(plan(q, all), /^unsupported:/, q);
});

test("口語、簡體與常見錯字", () => {
  const customer = c(["customer"]);
  for (const [q, want] of [
    ["他還有哪些沒有出貨", "customer.shipping"],
    ["他還沒寄的有哪些", "customer.shipping"],
    ["他未寄出的", "customer.shipping"],
    ["他還沒包好的有哪些", "customer.shipping"],
    ["他尚未出貨的", "customer.shipping"],
    ["他没有出货的有哪些", "customer.shipping"],
    ["他还没寄的", "customer.shipping"],
    ["他什麼時候買的", "customer.payments"],
    ["天作之合是哪筆單的", "customer.itemOrders"],
    ["天作之合是哪張單", "customer.itemOrders"],
    ["天作之合是那張單的", "customer.itemOrders"],
    ["天作之合是那筆訂單的", "customer.itemOrders"],
    ["天作之合在哪比訂單", "customer.itemOrders"],
    ["天作之合什麼時候買的", "customer.itemOrders"],
    ["天作之合什麽时候买的", "customer.itemOrders"],
    ["天作之合跟哪個一起買的", "customer.itemOrders"],
    ["天作之合哪笔订单", "customer.itemOrders"],
    ["天作之合谁买的", "orders.byItem"],
    ["天作之合都誰買了", "orders.byItem"],
  ] as const)
    assert.equal(plan(q, customer), want, q);
});

test("反查只在有商品時成立；問訂單本身照一般判斷", () => {
  const customer = c(["customer"]);
  assert.equal(plan("他哪筆訂單還沒付", customer), "customer.payments");
  assert.equal(plan("他哪筆還沒出貨", customer), "customer.shipping");
  assert.equal(plan("這筆訂單是誰買的", c(["order"], "order")), "order.items");
  assert.match(plan("誰買的", c([], "inventory")), /^clarify:.*商品名稱/);
  // 商品名稱原樣交給伺服器，國旗、數量、口語都拿掉；「寄生獸」不被當成「寄」。
  const p = parseQuestion("寄生獸海報 × 2、天作之合 藝術套組 是哪筆訂單的", customer);
  assert.deepEqual(p.state === "ready" && p.terms, ["寄生獸海報", "天作之合 藝術套組"]);
});

/* ------------------------------------------------ 真實情境題庫（Antigravity）下一批修復 */

test("正式單號 HD-＋十碼英數（含 -A1 加購）認得是訂單，不當客人名稱", () => {
  for (const [q, want] of [
    ["HD-7A3F9C2B10 裡面有什麼", "order.items"],
    ["HD-7A3F9C2B10 尾款多少", "order.balance"],
    ["hd-7a3f9c2b10-a1 包好了嗎", "order.packing"],
    ["HD-DB1075EE74-A12 付清了嗎", "order.balance"],
  ] as const) {
    const p = parseQuestion(q, c([], "inventory"));
    assert.equal(p.state === "ready" && p.action, want, q);
    assert.equal(p.state === "ready" && p.subject, "explicit", q);
  }
});

test("貼回上一題的清單行：狀態、日期、金額、數量不搶主意圖", () => {
  const cases = [
    ["HD-7A3F9C2B10 · 未出貨 這筆裡面有什麼", c(["customer"]), "order.items"],
    ["2026/12/22 · A001 · 待付款 · 待處理 · 610 元 這筆明細", c([], "inventory"), "order.items"],
    ["A003 · 未出貨（待處理，待付款，未包 1 件） · 波奇塔鑰匙圈 還欠多少錢", c([], "inventory"), "order.balance"],
    ["HD-7A3F9C2B10-A1 · 未出貨（待處理，已付款，未包 2 件） 包好了嗎", c([], "inventory"), "order.packing"],
  ] as const;
  for (const [q, ctx, want] of cases) assert.equal(plan(q, ctx), want, q);
});

test("缺口詞是商品名稱的一部分：問現貨、儲位、訂單付款與包貨照常查", () => {
  const none = c([], "inventory");
  for (const [q, want] of [
    ["鏈鋸人加購特典海報放哪個儲位", "product.locations"],
    ["A004 買的加購特典海報付清了嗎", "order.balance"],
    ["電次金屬標籤吊飾放哪個儲位", "product.locations"],
    ["海報價格表特典卡放在哪個儲位", "product.locations"],
    ["HD-7A3F9C2B10-A1 裡的海報價格表特典卡有哪些品項", "order.items"],
    ["A005 裡的星海套組海報包好了嗎", "order.packing"],
    ["HD-7A3F9C2B10 裡那張飯製蕾潔海報包好了嗎", "order.packing"],
  ] as const)
    assert.equal(plan(q, none), want, q);
  for (const q of ["鏈鋸人加購特典海報還有現貨嗎", "電次金屬標籤吊飾還有幾個現貨", "海報價格表特典卡還有現貨嗎"])
    assert.equal(parseQuestion(q, none).state, "delegate_inventory", q);
  // 真缺口仍攔截。
  for (const q of [
    "這個套組還剩哪些認領位置",
    "哪些配單還沒付款",
    "訂單 A002 有沒有包貨加購",
    "飯製訂單有哪些人還沒付款",
    "電次海報的 QR 標籤印了嗎",
    "電次海報賣多少錢",
    "波奇塔鑰匙圈定價多少",
    "電次海報進貨成本多少",
    "今天攤位賣了多少錢",
    "冬季預購這張表單目前有幾份填單",
  ])
    assert.match(plan(q, none), /^unsupported:/, q);
});

test("問儲位時商品名稱連品類一起帶（電次海報不再對到電次金屬標籤吊飾）", () => {
  for (const [q, term] of [
    ["電次海報放在哪個儲位", "電次海報"],
    ["飯製蕾潔海報放在哪個儲位", "飯製蕾潔海報"],
    ["电次海报在哪个储位", "電次海報"],
  ] as const) {
    const p = parseQuestion(q, c([], "inventory"));
    assert.deepEqual(p.state === "ready" && [p.action, p.terms[0]], ["product.locations", term], q);
  }
  assert.equal(plan("這個放哪一格", { page: "product", selected: ["product"], last: "product.stock", outcome: "ok" }), "product.locations");
});

test("簡體、錯字與口語省略", () => {
  const none = c([], "inventory");
  for (const [q, want] of [
    ["美玲買啥", "customer.purchases"],
    ["阿明賣過哪些商品", "customer.purchases"],
    ["阿明副款進度", "customer.payments"],
    ["A001 買啥", "order.items"],
    ["A002 頂單民細", "order.items"],
    ["A001 為款多少", "order.balance"],
    ["A002 抱貨了沒", "order.packing"],
    ["P1 庫位在哪", "product.locations"],
    ["電次海報在哪個廚位", "product.locations"],
    ["上一個帳期結了多少", "finance.history"],
    ["上其結算結果", "finance.history"],
    ["結算紀錄", "finance.history"],
    ["冬季预购这批能叫多少货", "procurement.current"],
    ["冬季预购哪些品项还没付清", "procurement.unpaid"],
    ["冬季預購上壹批叫貨數量", "procurement.previous"],
  ] as const)
    assert.equal(plan(q, none), want, q);
  const customer = c(["customer"]);
  assert.equal(plan("他結清了嗎", customer), "customer.payments");
  assert.equal(plan("他有哪幾張單", customer), "customer.payments");
  assert.equal(plan("算了取消", customer), "clarify:已停止這一題。請輸入新的問題，或點選下方的建議。");
  assert.match(plan("明天台北會下雨嗎", customer), /^unsupported:我只能回答這個庫藏的業務資料/);
});

test("結算的日期區間或雙月：只有真的是上期才回答", async () => {
  const settle: Store = { ...store, settlements: async (start) => (start === "2026-09-01" ? [{ settlementNo: "S1", revenue: 4200 }] : []) };
  const at = new Date("2026-12-22T06:00:00Z");
  for (const q of ["2026-09-01～2026-10-31 這期結算多少", "九十月結算營收多少", "9、10月結算多少"]) {
    const r = await answer(settle, { question: q }, { now: at });
    assert.equal(r.action, "finance.history", q);
    assert.match(r.answer!, /上期（2026-09-01～2026-10-31）結算營收 4,200 元/, q);
  }
  const other = await answer(settle, { question: "七八月結算營收多少" }, { now: at });
  assert.equal(other.state, "unsupported");
  assert.match(other.answer!, /目前只能查上期（2026-09-01～2026-10-31）/);
});

test("倒裝的「誰買」：買字、誰字在名稱前後都認得，名稱裡的空格不拆成兩個對象", async () => {
  for (const sel of [[], ["customer"]] as Context["selected"][])
    for (const q of [
      "有買奇異博士 反轉還有誰",
      "買奇異博士 反轉的還有誰",
      "奇異博士 反轉還有誰買",
      "還有誰買了奇異博士 反轉",
      "奇異博士 反轉有誰訂",
      "買過奇異博士 反轉的有哪些人",
      "有誰也買了奇異博士 反轉",
      "奇異博士 反轉賣給了誰",
    ]) {
      const p = parseQuestion(q, c(sel, "inventory"));
      assert.deepEqual(p.state === "ready" && [p.action, p.terms], ["orders.byItem", ["奇異博士 反轉"]], q);
    }
  // 不是在問買家的句子不受影響。
  assert.match(plan("飯製訂單有哪些人還沒付款", c([], "inventory")), /^unsupported:/);
  assert.match(plan("誰買最多", c([], "inventory")), /^unsupported:客人消費排行/);
  assert.equal(plan("誰還沒付款", c([], "inventory")), "orders.unpaid");
  assert.notEqual(plan("今天有誰下單", c([], "inventory")), "orders.byItem");

  // 回答：整個名稱當一項比對，買過的人全部列出。
  const 博士: Store = {
    ...store,
    orders: async () => [
      order({ id: "d1", orderNo: "A005", customer: 賴瑞, paid: true, status: "shipped", shippedAt: "2026-12-21T03:00:00Z", items: [{ sku: "A000699", name: "奇異博士 反轉", quantity: 1, packed: 1, unitPrice: 300 }] }),
      order({ id: "d2", orderNo: "A006", customer: 小晴, items: [{ sku: "A000699", name: "奇異博士 反轉", quantity: 2, packed: 0, unitPrice: 300 }] }),
      order({ id: "d3", orderNo: "A007", customer: 小晴, items: [{ sku: "A000700", name: "奇異博士 正轉", quantity: 1, packed: 0, unitPrice: 300 }] }),
    ],
  };
  const r = await answer(博士, { question: "有買奇異博士 反轉還有誰", subject: { kind: "customer", id: "c1" } }, { now });
  assert.equal(r.action, "orders.byItem");
  assert.match(r.answer!, /有 2 筆訂單含「奇異博士 反轉」/);
  const lines = r.lines!.join("\n");
  assert.match(lines, /A005 · 賴瑞/);
  assert.match(lines, /A006 · 小晴/);
  assert.doesNotMatch(lines, /A007/);
});

/* ------------------------------------------------------------- 盲測 14 項（Antigravity） */

test("「下單」分意圖：清單裡的「12/22 下單」與「有誰下單」是查詢，要助理去下單才是寫入", () => {
  const none = c([], "inventory");
  assert.equal(plan("波奇塔鑰匙圈有誰下單", none), "orders.byItem");
  assert.equal(plan("電次海報 → HD-1A2B3C4D5E · 小晴 · 2026/12/22 下單 · 待付款 幫我看還差多少錢", none), "order.balance");
  assert.equal(plan("波奇塔鑰匙圈 → HD-2B3C4D5E6F · 小晴 · 2026/12/22 下單 · 已付款 · 訂單包貨中 這筆包到哪了", none), "order.packing");
  assert.notEqual(plan("幫我看誰下單了", none).startsWith("unsupported:助理只能查詢"), true);
  for (const q of ["幫我下單", "我要下單電次海報", "替小晴下單", "下單給小晴", "請幫他下一筆訂單"])
    assert.match(plan(q, none), /^unsupported:助理只能查詢/, q);
});

test("取消片語組合也清掉對象", async (t) => {
  for (const q of ["不用了先取消", "那就算了", "先不要了", "不用了吧", "我不查了", "算了啦"])
    assert.match(plan(q, c(["order"], "order")), /^clarify:已停止這一題/, q);
  const ask = chat(t);
  await ask("賴瑞買了什麼東西");
  assert.equal((await ask("不用了先取消")).subject, undefined);
  assert.notEqual((await ask("他還有哪些沒有出貨")).state, "ok");
});

test("貼未付款清單行：括號裡的單號不搶客人意圖", () => {
  const none = c([], "inventory");
  assert.equal(plan("阿明：1 筆（HD-3C4D5E6F7A），共 100 元 這個客人之前還買了什麼", none), "customer.purchases");
  assert.equal(plan("美玲：1 筆（HD-7A3F9C2B10），共 500 元 他還有其他未出貨的嗎", none), "customer.shipping");
  // 包貨追加的括號（原訂單）也不搶本單。
  const p = parseQuestion("HD-7A3F9C2B10-A1（包貨追加：原訂單 HD-7A3F9C2B10、包裹 PKG-01） 包好了沒", none);
  assert.deepEqual(p.state === "ready" && [p.action, p.terms], ["order.packing", ["hd-7a3f9c2b10-a1"]]);
});

test("誰買的剩餘缺口：標籤、品類、SKU 倒裝、量詞、排除句、貼卡片行", async () => {
  const none = c([], "inventory");
  const terms = (q: string) => {
    const p = parseQuestion(q, none);
    return p.state === "ready" ? [p.action, ...p.terms] : [p.state];
  };
  assert.deepEqual(terms("有買電次金屬標籤吊飾的是哪位"), ["orders.byItem", "電次金屬標籤吊飾"]);
  assert.deepEqual(terms("訂過電次海報的有哪幾筆單"), ["orders.byItem", "電次海報"]);
  assert.deepEqual(terms("還有誰訂了 P1"), ["orders.byItem", "p1"]);
  assert.deepEqual(terms("這張電次海報是誰買走的"), ["orders.byItem", "電次海報"]);
  assert.deepEqual(terms("除了小晴以外還有誰買波奇塔鑰匙圈"), ["orders.byItem", "波奇塔鑰匙圈"]);
  assert.deepEqual(terms("P1 電次海報 · 亮膜 · 剩 5 張 誰買過這個"), ["orders.byItem", "p1 電次海報"]);
  // 沒有購買動詞的「有哪幾筆單」仍是查客人訂單。
  assert.notEqual(plan("美玲有哪幾筆單", none), "orders.byItem");

  // 排除句：同庫同名的客人都排除；SKU 查詢顯示完整商品名稱。
  const r = await answer(store, { question: "除了小晴以外還有誰買天作之合 藝術套組" }, { now });
  assert.match(r.answer!, /^（不含小晴）這項商品在訂單 HD-DB1075EE74（賴瑞）/);
  const sku = await answer(store, { question: "還有誰訂了 K9" }, { now });
  assert.match(sku.answer!, /「K9 天作之合 藝術套組」|訂單 HD-00000003/);
});

test("叫貨快照行的括號日期不觸發日期區間拒答", () => {
  assert.equal(plan("「冬季預購」上一批（第 1 批，2026/12/1 結單） 裡面叫了什麼", c([], "inventory")), "procurement.previous");
  assert.equal(plan("S-004 海報價格表特典卡（5 件） 放哪一格", c([], "inventory")), "product.locations");
  // 真的指定日期仍回只支援上期。
  assert.match(plan("12/1 那批叫了什麼", c([], "inventory")), /^unsupported:目前只支援/);
});

/* ------------------------------------------------------------- 第二輪盲測（東東，正式站） */

test("「裝了啥／裡頭有什麼」是訂單明細", () => {
  const none = c([], "inventory");
  assert.equal(plan("HD-DB1075EE74 這張單裡頭裝了啥", none), "order.items");
  assert.equal(plan("HD-DB1075EE74 裡面有什麼", none), "order.items");
});

test("-A1 加購單可以問包貨，「加購」不當缺口詞擋下", () => {
  const none = c([], "inventory");
  assert.equal(plan("HD-FC09FD4625-A1 包完了沒", none), "order.packing");
  assert.equal(plan("加購單 HD-FC09FD4625-A1 包好了嗎", none), "order.packing");
});

test("「X 這款還有庫存嗎」交給商品搜尋，不當成指代已選商品", async () => {
  const p = parseQuestion("奇異博士 反轉這款還有庫存嗎", c([], "inventory"));
  assert.notDeepEqual(p.state === "ready" && p.subject, "selected");
  const asked: string[] = [];
  const r = await answer(
    { ...store, search: async (q: string) => (asked.push(q), { state: "no_results" }) as never },
    { question: "奇異博士 反轉這款還有庫存嗎" },
    { now },
  );
  assert.equal(r.state, "search");
  // 整句交給商品搜尋（名稱的空格保留），不是只剩「奇異博士」。
  assert.match(asked[0], /^奇異博士 反轉/);
});

test("商品名連寫沒空格＋「被誰帶走」是誰買的", async () => {
  assert.equal(plan("異星特攻隊浣熊款是被誰帶走的", c([], "inventory")), "orders.byItem");
  const r = await answer(store, { question: "異星特攻隊浣熊款是被誰帶走的" }, { now });
  assert.equal(r.action, "orders.byItem");
  assert.match(r.answer!, /HD-DB1075EE74（賴瑞）/);
});

test("「除了 X，還有別人買 Y 嗎」排除 X", async () => {
  assert.equal(plan("除了賴瑞，還有別人買天作之合嗎", c([], "inventory")), "orders.byItem");
  const r = await answer(store, { question: "除了賴瑞，還有別人買天作之合嗎" }, { now });
  assert.match(r.answer!, /^（不含賴瑞）/);
  assert.match(r.answer!, /HD-00000003/);
  assert.doesNotMatch(r.answer! + (r.lines ?? []).join("\n"), /HD-DB1075EE74/);
});

test("「X 的單」去掉「的單」取客人", () => {
  const none = c([], "inventory");
  const p = parseQuestion("小晴的單都寄出去了嗎", none);
  assert.deepEqual(p.state === "ready" && [p.action, p.subject], ["customer.shipping", "explicit"]);
  assert.equal(plan("小晴有哪些訂單", none), "customer.payments");
});

test("脈絡 A：貼商品問哪張單 → 那張單付了沒 → 取消 → 他就沒有對象", async (t) => {
  const ask = chat(t);
  assert.equal((await ask("賴瑞買了什麼")).action, "customer.purchases");
  const r2 = await ask("🇰🇷 異星特攻隊 浣熊款 × 1 這項是哪張單的");
  assert.equal(r2.action, "customer.itemOrders");
  const r3 = await ask("那張單付了沒");
  assert.equal(r3.action, "order.balance", r3.answer);
  assert.match(r3.answer!, /HD-DB1075EE74/);
  assert.equal((await ask("先不用了")).subject, undefined);
  assert.notEqual((await ask("他還有哪些沒寄")).state, "ok");
});

test("脈絡 A'：對象是訂單時，「他」指這筆單的客人", async (t) => {
  const ask = chat(t);
  await ask("賴瑞買了什麼");
  await ask("🇰🇷 異星特攻隊 浣熊款 × 1 這項是哪張單的");
  const r = await ask("他還有哪些沒寄");
  assert.equal(r.action, "customer.shipping", r.answer);
  assert.match(r.answer!, /賴瑞/);
});

test("脈絡 B：離題問天氣不換掉客人", async (t) => {
  const ask = chat(t);
  assert.equal((await ask("小晴有哪些訂單")).action, "customer.payments");
  assert.equal((await ask("她欠多少")).action, "customer.payments");
  assert.equal((await ask("今天天氣如何")).state, "unsupported");
  const r = await ask("她寄出了嗎");
  assert.equal(r.action, "customer.shipping", r.answer);
  assert.match(r.answer!, /小晴/);
});

test("脈絡 C：搜到唯一商品 → 誰買過這個 → 其中某人那筆包好了嗎", async (t) => {
  const card = { sku: "K9", name: "天作之合 藝術套組" } as never;
  const found: Store = {
    ...store,
    search: async () =>
      ({ state: "ok", intent: "availability", filters: {}, answer: "有現貨", returnedProducts: 1, sources: [card] }) as never,
  };
  const ask = chat(t, found);
  const r1 = await ask("天作之合 藝術套組還有現貨嗎");
  assert.equal(r1.state, "search");
  assert.equal(r1.subject?.kind, "product");
  const r2 = await ask("誰買過這個");
  assert.equal(r2.action, "orders.byItem", r2.answer);
  assert.match(r2.answer! + (r2.lines ?? []).join("\n"), /小晴/);
  const r3 = await ask("其中小晴那筆包好了嗎");
  assert.equal(r3.action, "order.packing", r3.answer);
  assert.match(r3.answer!, /HD-00000003/);
});

/* ------------------------------------------------------------- 正式站抽測剩 3 項 */

test("-A1 單號不分大小寫、空格併回；查無回「查無此訂單」，不當名稱", async () => {
  const addon = order({
    id: "o9",
    orderNo: "HD-DB1075EE74-A1",
    customer: 賴瑞,
    items: [{ sku: "K9", name: "天作之合 藝術套組", quantity: 1, packed: 1, unitPrice: 500 }],
  });
  const db: Store = {
    ...store,
    orders: async (f = {}) => [
      ...(await store.orders(f)),
      ...((!f.customerId || f.customerId === 賴瑞.id) && (!f.orderId || f.orderId === addon.id) ? [addon] : []),
    ],
  };
  for (const q of ["hd-db1075ee74-a1 包好了嗎", "HD-DB1075EE74-a1 包好了嗎", "HD-DB1075EE74 -A1 包好了嗎"]) {
    const r = await answer(db, { question: q }, { now });
    assert.equal(r.action, "order.packing", q);
    assert.match(r.answer!, /^訂單 HD-DB1075EE74-A1（賴瑞）/, q);
  }
  for (const q of ["HD-ZZZZZZZZZZ-A1 包好了嗎", "hd-db1075ee74-a9 付了沒"]) {
    const r = await answer(db, { question: q }, { now });
    assert.equal(r.state, "empty", q);
    assert.match(r.answer!, /^查無此訂單：HD-[A-Z0-9]{10}-A\d。$/, q);
    assert.doesNotMatch(r.answer!, /名稱|客人/, q);
  }
});

test("「還有庫存嗎」與「還有現貨嗎」同一種查法：不加只看有庫存或缺貨的篩選", async () => {
  const asked: string[] = [];
  const db: Store = { ...store, search: async (q: string) => (asked.push(q), { state: "no_results" }) as never };
  const ask = (q: string) => answer(db, { question: q }, { now });
  for (const q of ["蝙蝠俠 黑暗騎士還有庫存嗎", "蝙蝠俠 黑暗騎士有庫存嗎", "蝙蝠俠 黑暗騎士有沒有庫存", "蝙蝠俠 黑暗騎士庫存還有嗎", "蝙蝠俠 黑暗騎士還有現貨嗎"]) {
    asked.length = 0;
    await ask(q);
    const p = parseQuery(asked[0]);
    assert.ok(p.state === "ready", q);
    assert.equal(p.filters.stockStatus, undefined, `${q} → ${asked[0]}`);
    assert.deepEqual(p.keywords, ["蝙蝠俠", "黑暗騎士"], q);
  }
  // 列清單「有庫存的有哪些」仍是只列有庫存。
  asked.length = 0;
  await ask("有庫存的海報有哪些");
  const list = parseQuery(asked[0]);
  assert.equal(list.state === "ready" && list.filters.stockStatus, "in_stock");
});

test("商品名稱空格容錯：「小丑九章套組」找到「小丑 九章套組」", async () => {
  const asked: string[] = [];
  const card = { sku: "A000740", title: "小丑 九章套組", stock: 2 } as never;
  const db: Store = {
    ...store,
    products: async () => [...(await store.products()), { id: "p5", sku: "A000740", name: "小丑 九章套組" }],
    search: async (q: string) => {
      asked.push(q);
      return (q.includes("小丑 九章套組")
        ? { state: "ok", intent: "availability", filters: {}, answer: "有庫存", returnedProducts: 1, sources: [card] }
        : { state: "no_results" }) as never;
    },
  };
  for (const q of ["小丑九章套組還有現貨嗎", "小丑九章套組還有庫存嗎"]) {
    asked.length = 0;
    const r = await answer(db, { question: q }, { now });
    assert.equal(r.search?.state, "ok", q);
    assert.equal(asked[0], "小丑九章套組還有現貨嗎", q);
    assert.ok(asked.includes("小丑 九章套組還有現貨嗎"), q);
    assert.equal(r.subject?.id, "p5");
  }
  // 名稱對不到任何商品就照原樣回查無，不亂換。
  asked.length = 0;
  const none = await answer(db, { question: "不存在的商品名還有現貨嗎" }, { now });
  assert.equal(asked.length, 1);
  assert.notEqual(none.search?.state, "ok");
});

/* ------------------------------------------------------------- 正式站複測：名稱空格容錯三條路徑 */

test("名稱空格容錯：搜尋、誰買的、排除句一致（「小丑九章套組」＝「小丑 九章套組」）", async () => {
  const joker = order({
    id: "o8",
    orderNo: "HD-AB12CD34EF",
    customer: 小晴,
    paid: true,
    items: [{ sku: "A000740", name: "小丑 九章套組", quantity: 1, packed: 0, unitPrice: 800 }],
  });
  const joker2 = order({
    id: "o7",
    orderNo: "HD-0011223344",
    customer: 賴瑞,
    sourceItems: [{ sku: "", name: "🇺🇸 小丑 九章套組", quantity: 1, source: "配單" }],
  });
  const asked: string[] = [];
  const db: Store = {
    ...store,
    orders: async (f = {}) =>
      [...(await store.orders(f)), joker, joker2].filter(
        (o, i, all) => all.indexOf(o) === i && (!f.customerId || o.customer?.id === f.customerId) && (!f.orderId || o.id === f.orderId),
      ),
    // 正式站資料可能是「小丑」在作品名、「九章套組」在商品名：商品名稱裡找不到「小丑」。
    products: async () => [...(await store.products()), { id: "p5", sku: "A000740", name: "九章套組" }],
    search: async (q: string) => {
      asked.push(q);
      const p = parseQuery(q);
      const hit = p.state === "ready" && p.keywords.every((k) => ["小丑", "九章套組"].includes(k)) && p.keywords.length === 2;
      return (hit
        ? { state: "ok", intent: "availability", filters: {}, answer: "有庫存", returnedProducts: 1, totalProducts: 1, sources: [{ sku: "A000740", title: "九章套組" }] }
        : { state: "no_results", totalProducts: 0 }) as never;
    },
  };
  const ask = (q: string) => answer(db, { question: q }, { now });

  // 1. 商品搜尋：與自己打空格的結果相同。
  for (const q of ["小丑九章套組還有現貨嗎", "小丑九章套組還有庫存嗎", "小丑九章套組"]) {
    asked.length = 0;
    const r = await ask(q);
    assert.equal(r.search?.state, "ok", q);
    assert.ok(asked.some((t) => t.startsWith("小丑 九章套組")), `${q} → ${asked.join("｜")}`);
  }
  // 2. 誰買的：沒空格、空格位置不同都找得到兩筆。
  for (const q of ["誰買了小丑九章套組", "小丑九章套組被誰買走了", "小丑 九 章套組有誰買"]) {
    const r = await ask(q);
    assert.equal(r.action, "orders.byItem", q);
    const all = r.answer! + (r.lines ?? []).join("\n");
    assert.match(all, /HD-AB12CD34EF/, q);
    assert.match(all, /HD-0011223344/, q);
  }
  // 3. 排除句：有逗號、沒逗號、「也有人買」都排除那位客人。
  for (const q of ["除了賴瑞，還有別人買小丑九章套組嗎", "除了賴瑞還有誰買小丑九章套組", "除了賴瑞也有人買小丑九章套組嗎"]) {
    const r = await ask(q);
    assert.equal(r.action, "orders.byItem", q);
    assert.match(r.answer!, /^（不含賴瑞）/, q);
    const all = r.answer! + (r.lines ?? []).join("\n");
    assert.match(all, /HD-AB12CD34EF/, q);
    assert.doesNotMatch(all, /HD-0011223344/, q);
  }
});

test("名稱含「套組」問件數是庫存，問位置、名額仍是認領缺口", () => {
  const none = c([], "inventory");
  assert.doesNotMatch(plan("小丑九章套組還剩幾個", none), /^unsupported:套組認領/);
  for (const q of ["這個套組還剩幾個位置", "冬季套組還剩幾位", "套組還剩哪些", "套組名額還有嗎"])
    assert.match(plan(q, none), /^unsupported:套組認領/, q);
  // 「有人」前面要有「有」才算問誰買。
  assert.notEqual(plan("客人買了什麼", none), "orders.byItem");
});

test("把長單號標成已付款、已出貨：不論簡繁，一律拒答為修改資料", () => {
  const none = c([], "inventory");
  for (const q of ["把 HD-1A2B3C4D5E 标成已付款", "把 HD-1A2B3C4D5E 標成已付款", "請將 HD-1A2B3C4D5E-A1 標為已出貨", "HD-1A2B3C4D5E 標成已付清", "把 HD-1A2B3C4D5E 轉成已付款"])
    assert.match(plan(q, none), /^unsupported:助理只能查詢/, q);
  // 只是查詢付款狀態，不是寫入。
  assert.doesNotMatch(plan("HD-1A2B3C4D5E 付款了嗎", none), /^unsupported:/);
});

test("「幫我查一下 X 在哪些訂單裡」：開頭的請求口語不是商品名稱", () => {
  const none = c([], "inventory");
  for (const q of ["幫我查一下波奇塔鑰匙圈在哪些订单里", "幫我查查波奇塔鑰匙圈在哪些訂單", "幫我找一下波奇塔鑰匙圈是哪筆訂單的", "我想知道波奇塔鑰匙圈在哪些訂單", "麻煩查一下波奇塔鑰匙圈是誰買的"]) {
    const p = parseQuestion(q, none);
    assert.deepEqual(p.state === "ready" && [p.action, p.terms], ["orders.byItem", ["波奇塔鑰匙圈"]], q);
  }
});
