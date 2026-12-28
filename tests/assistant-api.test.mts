import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// 助理 API 的權限檢查：打開助理不查資料庫；查詢時先讀資料，讀完才檢查一次庫藏權限與角色。
const bundle = await build({
  entryPoints: ["src/app/api/assistant/route.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "fixtures",
      setup(builder) {
        builder.onResolve({ filter: /api\/server-auth$/ }, () => ({ path: "auth", namespace: "fixture" }));
        builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents:
            path === "server-only"
              ? ""
              : `export const requireApiUser=async()=>globalThis.assistantAuth;export const apiSuccess=data=>Response.json({success:true,data});export const apiFailure=(error,status)=>Response.json({success:false,error},{status});`,
        }));
      },
    },
  ],
});
const { POST } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

const inventory = "00000000-0000-4000-8000-000000000001";
const g = globalThis as typeof globalThis & { assistantAuth: unknown };

/** 假的 Supabase client：記錄每次 rpc 與資料表讀取，資料表一律回空結果。 */
function client(access: () => Promise<{ error: unknown }>, rows: Record<string, unknown[]> = {}) {
  const log: string[] = [];
  const checks: Record<string, unknown>[] = [];
  const chain = (table: string): unknown =>
    new Proxy(() => {}, {
      get: (_, key) =>
        key === "then"
          ? (resolve: (v: unknown) => void) => resolve({ data: rows[table] ?? [], error: null, count: 0 })
          : () => chain(table),
    });
  return {
    log,
    checks,
    supabase: {
      rpc(name: string, args?: Record<string, unknown>) {
        log.push(`rpc:${name}`);
        if (name === "poster_search_allowed") checks.push(args ?? {});
        return { abortSignal: () => (name === "poster_search_allowed" ? access() : Promise.resolve({ data: null, error: null })) };
      },
      from(table: string) {
        log.push(`from:${table}`);
        return chain(table);
      },
    },
  };
}
const ask = (body: Record<string, unknown>) =>
  POST(new Request("http://test/api/assistant", { method: "POST", body: JSON.stringify({ inventory, ...body }) }));

test("打開助理只回建議問題，不再查資料庫", async () => {
  const c = client(async () => ({ error: null }));
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: inventory, supabase: c.supabase };
  const res = await ask({ page: "inventory" });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.state, "open");
  assert.ok(body.data.suggestions.length > 0);
  assert.deepEqual(c.log, []);
});

test("查詢時先讀資料，讀完才檢查一次庫藏權限，並確認角色沒變", async () => {
  const c = client(async () => ({ error: null }));
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: inventory, supabase: c.supabase };
  const res = await ask({ question: "誰還沒付款" });
  assert.equal(res.status, 200);
  const check = c.log.indexOf("rpc:poster_search_allowed");
  assert.ok(check > c.log.indexOf("from:orders"), c.log.join(","));
  assert.equal(c.log.filter((l) => l === "rpc:poster_search_allowed").length, 1);
  assert.deepEqual(c.checks, [{ target: inventory, expected_role: "staff" }]);
  assert.equal(c.log.includes("rpc:my_role"), false);
});

test("查詢中被移出或降級：讀完後的檢查回 403，不回傳查到的資料", async () => {
  const c = client(async () => ({ error: { code: "42501", message: "Inventory access denied" } }));
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: inventory, supabase: c.supabase };
  const res = await ask({ question: "誰還沒付款" });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.success, false);
  assert.equal(body.data, undefined);
});

test("其他庫藏與未登入維持原本的拒絕", async () => {
  const c = client(async () => ({ error: null }));
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: "00000000-0000-4000-8000-000000000002", supabase: c.supabase };
  assert.equal((await ask({ page: "inventory" })).status, 403);
  g.assistantAuth = { ok: false, response: Response.json({ success: false }, { status: 401 }) };
  assert.equal((await ask({ page: "inventory" })).status, 401);
  assert.deepEqual(c.log, []);
});

test("同一次請求裡，找對象與回答共用同一份客人清單", async () => {
  const c = client(async () => ({ error: null }), {
    customers: [{ id: "c1", owner_id: inventory, name: "林小晴", nickname: "小晴", contact: null }],
  });
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: inventory, supabase: c.supabase };
  const res = await ask({ question: "小晴買過哪些商品" });
  assert.equal(res.status, 200);
  assert.equal(c.log.filter((l) => l === "from:customers").length, 1, c.log.join(","));
});

test("客人買了什麼：喊單讀登記品項，配單每張商品圖算一件；已入庫用庫存 SKU，沒名稱的歸在配單標題", async () => {
  const customer = { id: "c1", owner_id: inventory, name: "林小晴", nickname: "小晴", contact: null };
  const base = {
    status: "pending", payment_status: "unpaid", created_at: "2026-12-20T02:00:00Z", shipped_at: null,
    discount: 0, shipping_income: 0, customers: customer, order_items: [],
    claim_submission_id: null, bundle_claim_order_id: null, claim_submissions: null, bundle_claim_orders: null,
  };
  const c = client(async () => ({ error: null }), {
    customers: [customer],
    orders: [
      { ...base, id: "o1", order_no: "A001", claim_submission_id: 5, claim_submissions: {
        claim_forms: { owner_id: inventory },
        claim_submission_items: [{ quantity: 2, unit_price: 300, product_name: "電次海報", product_sku: "P1" }],
        claim_submission_payments: [],
      } },
      { ...base, id: "o2", order_no: "A002", bundle_claim_order_id: 9, bundle_claim_orders: {
        owner_id: inventory, total_amount: 900, title: "雪梨福袋",
        bundle_claim_order_images: [
          { product_name: "蕾潔", sort_order: 1, products: { owner_id: inventory, sku: "A000801", name: "蕾潔小卡" } },
          { product_name: null, sort_order: 2, products: null },
          { product_name: null, sort_order: 3, products: null },
        ],
      } },
    ],
  });
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: inventory, supabase: c.supabase };
  const body = await (await ask({ question: "小晴買了什麼" })).json();
  assert.equal(body.data.answer, "林小晴（小晴）買過 3 種商品，共 5 件（2 筆有效訂單）。");
  assert.deepEqual(body.data.lines, ["P1 電次海報 × 2", "A000801 蕾潔小卡 × 1", "雪梨福袋 × 2"]);
});

test("包貨追加訂單在回答裡帶出原訂單與包裹，不只給訂單頁找不到的編號", async () => {
  const customer = { id: "c1", owner_id: inventory, name: "林小晴", nickname: "小晴", contact: null };
  const c = client(async () => ({ error: null }), {
    customers: [customer],
    orders: [{
      id: "o9", order_no: "ORDER-000090", notes: "包貨追加｜原訂單 HD-73617B3358｜包裹 PACK-000052",
      status: "pending", payment_status: "pending", created_at: "2026-12-18T03:55:17Z", shipped_at: null,
      discount: 0, shipping_income: 0, customers: customer,
      claim_submission_id: null, bundle_claim_order_id: null, claim_submissions: null, bundle_claim_orders: null,
      order_items: [{ quantity: 1, packed_quantity: 0, unit_price: 300, products: { owner_id: inventory, sku: "P1", name: "電次海報" } }],
    }],
  });
  g.assistantAuth = { ok: true, role: "staff", inventoryOwnerId: inventory, supabase: c.supabase };
  const body = await (await ask({ question: "小晴還沒付多少" })).json();
  assert.ok(
    body.data.lines.some((l: string) => l.includes("ORDER-000090（包貨追加：原訂單 HD-73617B3358、包裹 PACK-000052）")),
    JSON.stringify(body.data),
  );
});

test("敏感問題在登入查詢、資料讀取與重驗之前返回固定句", async () => {
  g.assistantAuth = undefined;
  const response = await ask({ question: "賴瑞買了什麼？他是中國人嗎" });
  assert.deepEqual(await response.json(), {
    success: true,
    data: { state: "unsupported", message: "AI 助手沒有理解這個問題，請換個方式重新問。", suggestions: [] },
  });
});

test("Proxy 在 session 前攔截，正常題仍驗證且保留原始 body", async () => {
  const bundle = await build({
    entryPoints: ["src/proxy.ts"],
    bundle: true, write: false, platform: "node", format: "esm",
    plugins: [{
      name: "session-fixture",
      setup(builder) {
        builder.onResolve({ filter: /supabase\/middleware$/ }, () => ({ path: "session", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: "export async function updateSession(req) { return Response.json({session: true, body: await req.json()}) }",
        }));
      },
    }],
  });
  const { proxy } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
  const send = async (question: string) => {
    const nextUrl = new URL("http://test/api/assistant");
    const request = Object.assign(new Request(nextUrl, { method: "POST", body: JSON.stringify({ inventory, question }) }), { nextUrl });
    return (await proxy(request)).json();
  };
  assert.deepEqual(await send("他是中國人嗎"), {
    success: true, data: { state: "unsupported", message: "AI 助手沒有理解這個問題，請換個方式重新問。", suggestions: [] },
  });
  assert.deepEqual(await send("他買了什麼"), { session: true, body: { inventory, question: "他買了什麼" } });
});
