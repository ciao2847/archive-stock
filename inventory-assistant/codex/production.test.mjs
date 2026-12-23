import { build } from "esbuild";
import test from "node:test";
import assert from "node:assert/strict";
import { productionExchange } from "../../src/components/assistant/production-exchange.ts";
const owner = crypto.randomUUID();
const result = await build({
  entryPoints: ["src/app/api/assistant/route.ts"],
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "fixture",
      setup(b) {
        b.onResolve(
          { filter: /^(server-only|@\/lib\/api\/server-auth)$/ },
          ({ path }) => ({ path, namespace: "mock" }),
        );
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: `export const requireApiUser=()=>globalThis.m6Auth
 export const apiSuccess=data=>Response.json({success:true,data})
 export const apiFailure=(error,status)=>Response.json({success:false,error},{status})`,
        }));
      },
    },
  ],
});
const { POST } = await import(
  "data:text/javascript;base64," +
    Buffer.from(result.outputFiles[0].contents).toString("base64")
);
const request = (body) =>
  POST(
    new Request("http://localhost/api/assistant", {
      method: "POST",
      body: JSON.stringify({ inventory: owner, ...body }),
    }),
  );
const ask = async (body) => (await (await request(body)).json()).data;
function setup() {
  const customers = ["0912345678", "0987654321"].map((contact, i) => ({
    id: "c" + i,
    name: "同名",
    nickname: null,
    contact,
    owner_id: owner,
  }));
  const orders = customers.map((c, i) => ({
    customers: c,
    customer_id: c.id,
    owner_id: owner,
    id: "o" + i,
    order_no: "A00" + (i + 1),
    created_at: "2026-12-22T05:00Z",
    status: i ? "packed" : "pending",
    payment_status: i ? "paid" : "pending",
    discount: 0,
    shipping_income: 0,
    order_items: [
      {
        quantity: 2,
        packed_quantity: i ? 2 : 0,
        unit_price: 100,
        products: { owner_id: owner, sku: "P1", name: "海報" },
      },
    ],
  }));
  const state = { customers, orders, checks: 0, revokeOnRead: false, revoked: false };
  globalThis.m6Auth = {
    ok: true,
    role: "staff",
    inventoryOwnerId: owner,
    supabase: {
      rpc(name, args) {
        return {
          abortSignal: async () => {
            if (name === "my_role") return { data: "staff" };
            assert.equal(name, "poster_search_allowed");
            assert.deepEqual(args, { target: owner, expected_role: "staff" });
            state.checks++;
            return state.revoked
              ? { error: { code: "42501" } }
              : {};
          },
        };
      },
      from(table) {
        let rows = state[table];
        return {
          select() {
            return this;
          },
          eq(k, v) {
            rows = rows.filter((r) => r[k] === v);
            return this;
          },
          is() {
            return this;
          },
          neq() {
            return this;
          },
          order() {
            return this;
          },
          range(from, to) {
            rows = rows.slice(from, to + 1);
            return this;
          },
          abortSignal: async () => {
            if (state.revokeOnRead) state.revoked = true;
            return { data: rows };
          },
        };
      },
    },
  };
  return state;
}
test("網站路由在讀取完成後重驗會員與角色，拒絕撤權與跨庫", async () => {
  const db = setup();
  db.revokeOnRead = true;
  const res = await request({ question: "誰還沒付款" });
  assert.equal(res.status, 403);
  assert.equal(db.checks, 1);
  assert.ok(!(await res.json()).data);
  assert.equal((await request({ inventory: crypto.randomUUID() })).status, 403);
  assert.equal((await request({ allowed: true })).status, 400);
});
test("網站同名異人分選、只取本人，且不回傳電話", async () => {
  const db = setup();
  const r = await ask({ question: "同名買過哪些商品" });
  assert.equal(new Set(r.choices.map((c) => c.label)).size, 2);
  assert.doesNotMatch(JSON.stringify(r), /0912345678|0987654321/);
  const chosen = await ask({
    action: r.action,
    subject: { kind: "customer", id: "c0" },
  });
  assert.match(chosen.answer, /共 2 件/);
  db.customers[1].contact = db.customers[0].contact;
  assert.match((await ask({ question: "同名買過哪些商品" })).answer, /共 4 件/);
});
test("網站部分入帳、無明細配單、已包未寄的範圍", async () => {
  const db = setup();
  Object.assign(db.orders[0], {
    claim_submission_id: 1,
    claim_submissions: {
      claim_forms: { owner_id: owner },
      claim_submission_items: [{ quantity: 2, unit_price: 100 }],
      claim_submission_payments: [{ amount: 30 }, { amount: 50 }],
    },
  });
  assert.match((await ask({ question: "誰還沒付款" })).answer, /120 元/);
  assert.match(
    (await ask({ question: "訂單 A001 付清了嗎" })).answer,
    /已付 80 元，尚欠 120 元/,
  );
  assert.match(
    (await ask({ question: "還沒出貨的訂單" })).answer,
    /2 筆訂單尚未出貨/,
  );
  assert.match((await ask({ question: "待包貨訂單" })).answer, /目前沒有/);
  Object.assign(db.orders[1], {
    bundle_claim_order_id: 2,
    bundle_claim_orders: { owner_id: owner, total_amount: 350 },
    order_items: [],
  });
  assert.match(
    (await ask({ question: "訂單 A002 付清了嗎" })).answer,
    /350 元/,
  );
  db.orders[0].claim_submissions.claim_forms.owner_id = crypto.randomUUID();
  assert.equal((await request({ question: "誰還沒付款" })).status, 503);
});
test("網站對話串接真實路由，選擇後換題不承接舊客人，頁面與續頁生效", async (t) => {
  const db = setup();
  t.mock.method(globalThis, "fetch", (_, init) =>
    request(JSON.parse(init.body)),
  );
  const send = productionExchange(owner, "orders");
  const opened = await send({ open: true });
  assert.ok(opened.suggestions.every((s) => s.action.startsWith("orders.")));
  const r = await send({ question: "同名買過哪些商品" });
  await send({ choice: r.choices[0].reference });
  assert.match((await send({ question: "他還沒付多少" })).answer, /200 元/);
  await send({ question: "不存在客人買過哪些商品" });
  assert.notEqual((await send({ question: "他還沒付多少" })).state, "ok");
  for (let i = 0; i < 23; i++)
    db.orders.push({ ...db.orders[0], id: "extra" + i, order_no: "X" + i });
  const first = await send({ question: "還沒出貨的訂單" });
  assert.equal(first.lines.length, 20);
  assert.equal(first.total, 25);
  const second = await send({ next: true });
  assert.equal(second.lines.length, 5);
  assert.match(second.lines[4], /X22/);
});

test("網站拒絕跨庫的關聯客人，缺少明細時不回零件", async () => {
  const db = setup();
  db.orders[0].order_items = [];
  assert.equal(
    (await ask({ action: "order.items", subject: { kind: "order", id: "o0" } }))
      .state,
    "unsupported",
  );
  db.orders[0].customers.owner_id = crypto.randomUUID();
  assert.equal((await request({ question: "誰還沒付款" })).status, 503);
});
test("網站清空不接受晚到回應，重開後不沿用客人", async (t) => {
  setup();
  let resume;
  const pause = new Promise((resolve) => {
    resume = resolve;
  });
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const body = JSON.parse(init.body);
    if (body.action) await pause;
    return request(body);
  });
  const send = productionExchange(owner);
  const choices = await send({ question: "同名買過哪些商品" });
  const pending = send({ choice: choices.choices[0].reference });
  await send({ clear: true });
  resume();
  await assert.rejects(pending, { name: "AbortError" });
  assert.notEqual((await send({ question: "他還沒付多少" })).state, "ok");
});
