import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import sample from "../sample.json" with { type: "json" };
import { isolated } from "./isolated.mjs";
import { conversation } from "./session.ts";
import { batches } from "./procurement.ts";
import { subjectOf } from "./report.ts";

let store;
before(async () => {
  store = await isolated();
});
after(async () => await store.db.close());
const plan = (action, ...terms) => ({
  state: "ready",
  action,
  terms,
  subject: !subjectOf(action) ? "none" : terms.length ? "explicit" : "selected",
});
function setup(source = store) {
  const who = {
    user: "employee",
    scope: "A",
    session: "first",
    time: Date.parse("2026-12-22T03:00Z"),
  };
  const reader = source.reader(() => who);
  const c = conversation(reader, () => new Date(who.time));
  const ask = (a, ...terms) => c.run(a.split(".")[0], plan(a, ...terms));
  const next = (a, t) => c.run(a.split(".")[0], plan(a), t);
  return { who, reader, ...c, ask, next };
}
test("同名遮罩、付款與寄送分開，選擇後不可重放舊引用", async () => {
  const { ask, next } = setup();
  const r = await ask("customer.purchases", "小晴");
  assert.equal(r.choices.length, 2);
  assert.doesNotMatch(JSON.stringify(r), /小晴|C[123]|客人丙/);
  const t = r.choices[0].reference;
  const p = await next("customer.purchases", t);
  assert.equal(p.summary.quantity, 5);
  const paid = await next("customer.payments", p.reference);
  assert.equal(paid.summary.balance, 120);
  assert.equal(
    (await next("customer.shipping", paid.reference)).summary.remaining,
    4,
  );
  assert.equal((await next("customer.payments", t)).state, "clarify");
});
test("本批全付、部分付款、跨表單、歷史快照及無快照", async () => {
  const { ask, next } = setup();
  const r = await ask("procurement.current", "T1");
  assert.equal(r.summary.quantity, 3);
  assert.equal(
    (await next("procurement.unpaid", r.reference)).summary.quantity,
    2,
  );
  const old = await ask("procurement.previous", "T1");
  assert.equal(old.rows[0].sku, "OLD-01");
  assert.equal(old.summary.quantity, 6);
  const t = await ask("procurement.current", "T2");
  assert.equal(t.summary.quantity, 1);
  assert.ok(!t.suggestions.some((s) => s.action === "procurement.previous"));
  assert.equal((await ask("procurement.previous", "T2")).state, "unsupported");
});
test("角色同名依作品消歧，指定吊飾，分列單位及缺貨", async () => {
  const { ask, next, run } = setup();
  const r = await ask("character.products", "小藍");
  assert.deepEqual(
    r.choices.map((c) => c.label),
    ["星海來信", "夏日航線"],
  );
  const p = await next("character.products", r.choices[0].reference);
  assert.deepEqual(p.summary.units, { 張: 5, 個: 2 });
  const f = await run(
    "character",
    { ...plan("character.stock"), terms: ["吊飾"] },
    p.reference,
  );
  assert.equal(f.rows[0].stock, 2);
  assert.equal(
    (await next("character.works", f.reference)).rows[0].work,
    "星海來信",
  );
  assert.equal(
    (await ask("work.characters", "夏日航線")).rows[0].character,
    "小藍",
  );
  assert.equal((await ask("work.stock", "夏日航線")).state, "empty");
  assert.equal((await ask("inventory.empty")).summary.products, 1);
  assert.equal((await ask("product.stock", "P3")).rows[0].stock, 0);
});
test("登入、權限、切庫再切回與 RLS 隔離", async () => {
  const { who, ask, next, run } = setup();
  const t = (await ask("order.items", "O1")).reference;
  who.scope = "B";
  assert.deepEqual((await ask("inventory.available")).summary.units, {
    張: 88,
  });
  assert.equal((await ask("order.items", "O1")).state, "empty");
  who.scope = "A";
  assert.equal((await next("order.balance", t)).state, "clarify");
  who.user = "viewer";
  assert.equal((await ask("orders.unpaid")).status, 403);
  assert.equal((await run("finance")).suggestions.length, 2);
  who.scope = "B";
  assert.equal((await run("product")).status, 403);
  who.user = "";
  assert.equal((await run("work")).status, 401);
  await store.db.transaction(async (tx) => {
    await tx.exec(
      "set local role m6_reader; set local m6.actor='viewer';set local m6.inventory='B'",
    );
    assert.equal((await tx.query("select * from records")).rows.length, 0);
  });
});
test("撤權、服務失敗與晚到結果不洩漏", async () => {
  const { reader, ask, clear } = setup();
  const read = reader.read;
  reader.read = async (...args) => {
    const result = await read(...args);
    reader.authorize = async () => 403;
    return result;
  };
  assert.deepEqual(await ask("orders.unpaid"), {
    status: 403,
    state: "denied",
    suggestions: [],
  });
  const other = setup();
  other.reader.read = async () => {
    other.clear();
    return {};
  };
  assert.equal((await other.ask("orders.pending")).state, "stale");
  other.reader.read = async () => {
    throw Error("private");
  };
  assert.deepEqual(await other.ask("orders.pending"), {
    status: 503,
    state: "unavailable",
    suggestions: [],
  });
  clear();
});
test("到期、清空、換登入、錯類型、越權計畫與未核准欄位", async () => {
  const { ask, next, run, who, clear } = setup();
  for (const reset of [
    clear,
    () => (who.time += 300000),
    () => (who.session = "second"),
  ]) {
    const r = await ask("order.items", "O1");
    assert.equal(
      (await next("customer.payments", r.reference)).state,
      "clarify",
    );
    reset();
    assert.equal((await next("order.balance", r.reference)).state, "clarify");
  }
  for (const input of [
    { ...plan("order.items", "O1"), allowed: true },
    plan("finance.history"),
    plan("product.variants", "P1"),
    plan("inventory.fanmade"),
    plan("orders.today"),
    plan("product.locations", "P1"),
    { ...plan("orders.unpaid"), period: "previous" },
  ]) {
    assert.equal((await run("order", input)).state, "unsupported");
  }
  assert.equal((await ask("order.items", "' OR 1=1")).state, "empty");
});
test("三題可點擊，每次重新授權，無實體時不推個資題", async () => {
  const { run, ask, next, who } = setup();
  const initial = await run("customer");
  assert.equal(initial.suggestions.length, 3);
  for (const s of initial.suggestions) {
    assert.equal(subjectOf(s.action), undefined);
    assert.equal((await ask(s.action)).status, 200);
  }
  const r = await ask("order.items", "O2");
  assert.equal(r.suggestions.length, 3);
  for (const s of r.suggestions) {
    const fresh = await ask("order.items", "O2");
    assert.equal((await next(s.action, fresh.reference)).status, 200);
  }
  who.user = "viewer";
  assert.equal((await next("order.balance", r.reference)).status, 403);
});
test("異動、跨頁完整統計、重複訂單與明細、手動付款及台北跨日", async (t) => {
  const d = structuredClone(sample);
  for (const o of d.orders) o.created = "2026-12-21T16:00:00Z";
  d.orders[3].created = "2026-12-22T16:00:00Z";
  d.orders[0].paid = null;
  d.orders[0].manualPaid = true;
  d.orders[1].manualPaid = true;
  d.orders[1].receipts = [30, 50];
  d.orders.push({ ...d.orders[0] });
  const item = { id: "i1", sku: "P1", qty: 3, packed: 1 };
  d.orders[0].items = [item, item];
  d.orders.at(-1).items = [item, item];
  for (let i = 0; i < 22; i++)
    d.products.push({ ...d.products[0], id: "test" + i });
  for (const p of d.products) {
    p.locations = [{ name: "一樓", stock: p.stock }];
    p.fanmade = p.id === "P2";
  }
  const extended = await isolated(d);
  t.after(() => extended.db.close());
  const { ask, run } = setup(extended);
  assert.equal((await ask("orders.today")).summary.orders, 2);
  assert.equal((await ask("order.balance", "O1")).summary.balance, 0);
  assert.equal((await ask("order.balance", "O2")).summary.balance, 120);
  assert.equal((await ask("orders.pending")).summary.remaining, 3);
  assert.equal((await ask("procurement.current", "T1")).summary.quantity, 3);
  assert.equal((await ask("inventory.fanmade")).summary.products, 1);
  assert.equal((await ask("product.locations", "P1")).rows[0].stock, 5);
  const page = await ask("inventory.available");
  assert.equal(page.total, 24);
  assert.equal(page.rows.length, 20);
  assert.equal(
    (await run("inventory", plan("inventory.available"), undefined, page.next))
      .rows.length,
    4,
  );
  await extended.db.query(
    "update records set body=jsonb_set(body,'{stock}','0') where inventory='A' and kind='product' and body->>'id'='P1'",
  );
  assert.equal((await ask("inventory.available")).total, 23);
  assert.equal((await ask("procurement.previous", "T1")).summary.quantity, 6);
});
test("唯讀 RPC 固定參數，快照變動拒絕混算，剔除額外欄位", async () => {
  const last = { id: "old", number: 1, closedAt: "2026-12-21" };
  const rpc = async (name, args) => {
    assert.equal(name, "get_claim_procurement");
    assert.deepEqual(
      [args.p_owner_id, args.p_form_id, args.p_history_page],
      ["A", 1, 1],
    );
    return {
      data: {
        current: { id: "new", number: 2, productTotals: [] },
        history: [last],
        selected: args.p_round_id
          ? {
              ...last,
              status: "closed",
              lines: [{ sku: "OLD", craft: "亮膜", quantity: 6, amount: 600 }],
            }
          : { id: "new", number: 2, status: "open", closedAt: null, lines: [] },
      },
    };
  };
  const r = await batches(rpc, "A", 1, true);
  assert.equal(r.previous.lines[0].quantity, 6);
  assert.ok(!("amount" in r.previous.lines[0]));
  await assert.rejects(
    batches(
      async (...args) => {
        const result = await rpc(...args);
        if (args[1].p_round_id) result.data.history = [];
        return result;
      },
      "A",
      1,
      true,
    ),
  );
});
test("選取頁面三題有相同實體，點擊時重查", async () => {
  const { ask, run, next } = setup();
  const choices = await ask("customer.purchases", "小晴");
  const t = choices.choices[1].reference;
  const r = await run("customer", undefined, t);
  assert.deepEqual(
    r.suggestions.map((s) => s.action),
    ["customer.purchases", "customer.payments", "customer.shipping"],
  );
  assert.equal((await next("customer.payments", t)).summary.due, 150);
});
test("上期雙月結算只投影已授權營收，不讀成本或跨庫快照", async (t) => {
  const row = {
    id: "s1",
    scope: "A",
    period_start: "2026-09-01",
    period_end: "2026-10-31",
    revenue: 123.45,
    cost: 100,
  };
  const extended = await isolated({
    ...sample,
    settlements: [row, { ...row, id: "s2", scope: "B", revenue: 999 }],
  });
  t.after(() => extended.db.close());
  const { ask, who } = setup(extended);
  const r = await ask("finance.history");
  assert.deepEqual(r.rows, [{ revenue: 123.45 }]);
  assert.equal(r.summary.start, row.period_start);
  assert.equal((await ask("finance.period")).state, "unsupported");
  who.user = "viewer";
  assert.equal((await ask("finance.history")).status, 403);
});
test("預購與配單已轉正式單，來源編號可同號且各算一次，衝突拒算", async (t) => {
  const d = structuredClone(sample);
  d.orders[0].claim_submission_id = 7;
  d.orders[3].bundle_claim_order_id = 7;
  delete d.orders[3].form;
  d.orders.push({ ...d.orders[3] });
  const e = await isolated(d);
  t.after(() => e.db.close());
  const { ask } = setup(e);
  assert.equal((await ask("orders.pending")).summary.orders, 2);
  assert.equal((await ask("orders.unpaid")).summary.balance, 120);
  assert.equal((await ask("procurement.current", "T2")).state, "empty");
  await e.db.query(
    "insert into records select inventory,kind,jsonb_set(body,'{id}','\"conflict\"') from records where body->>'id'='O1'",
  );
  assert.equal((await ask("orders.pending")).status, 503);
});
test("作品所有商品含零庫存，掃碼未完成不算已包，來源不帶個資", async () => {
  const { ask } = setup();
  assert.equal((await ask("work.products", "夏日航線")).summary.products, 1);
  const r = await ask("order.packing", "O1");
  assert.equal(r.rows[0].packed, 1);
  assert.equal(r.rows[0].remaining, 2);
  assert.doesNotMatch(JSON.stringify(r), /O1|小晴|buyer|due|receipt|contact/);
});
test("客人明細可用當輪訂單引用查餘額，引用不含單號", async () => {
  const { ask, next } = setup();
  const choices = await ask("customer.purchases", "小晴");
  const items = await next("customer.purchases", choices.choices[0].reference);
  const ref = items.rows[1].orderReference;
  assert.ok(ref && ref !== "O2");
  assert.equal((await next("order.balance", ref)).summary.balance, 120);
});
