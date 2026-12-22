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
