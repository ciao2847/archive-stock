import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { productionExchange } from "../src/components/assistant/production-exchange.ts";

const state = globalThis as typeof globalThis & {
  startupAuth: unknown;
  signedImages: () => Promise<Map<string, string>>;
};
async function route(name: string) {
  const b = await build({
    entryPoints: ["src/app/api/" + name + "/route.ts"],
    write: false,
    bundle: true,
    platform: "node",
    format: "esm",
    plugins: [
      {
        name: "fixture",
        setup(builder) {
          builder.onResolve(
            { filter: /server-only$|api\/server-auth$|lib\/product-images$/ },
            ({ path }) => ({ path, namespace: "fixture" }),
          );
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: `
 export const requireApiUser=async()=>globalThis.startupAuth
 export const apiSuccess=data=>Response.json({success:true,data})
 export const apiFailure=(error,status)=>Response.json({error},{status})
 export const withApiErrorHandling=(_,f)=>f()
 export const getSignedImageUrls=()=>globalThis.signedImages()
 `,
          }));
        },
      },
    ],
  });
  return (
    await import(
      "data:text/javascript;base64," +
        Buffer.from(b.outputFiles[0].contents).toString("base64")
    )
  ).GET;
}
const account = await route("account"),
  products = await route("products");
const id = crypto.randomUUID();
function fixture(role = "admin", pause = Promise.resolve()) {
  const calls: string[] = [];
  const tables: Record<string, unknown[]> = {
    inventory_databases: [{ id, name: "A" }],
    products: [{ id: "p", sku: "TEST", stock: 2 }],
    product_location_stocks: [
      { product_id: "p", quantity: 2, locations: { code: "A-1" } },
    ],
  };
  state.signedImages = async () => {
    calls.push("images");
    await pause;
    return new Map();
  };
  state.startupAuth = {
    ok: true,
    userName: "測試",
    userId: "tester",
    inventoryOwnerId: id,
    role,
    supabase: {
      from(table: string) {
        const q: unknown = new Proxy(
          {},
          {
            get: (_, method) =>
              method === "then"
                ? async (resolve: (value: unknown) => void) => {
                    calls.push(table);
                    if (table !== "products") await pause;
                    resolve({ data: tables[table] ?? [], error: null });
                  }
                : () => q,
          },
        );
        return q;
      },
    },
  };
  return calls;
}
const request = (section: string) =>
  new Request("http://localhost/api/account?section=" + section);
test("庫藏清單只讀名稱，助理開啟和重設不發請求，點擊再驗權", async (t) => {
  const calls = fixture();
  const response = await account(request("basic"));
  const { data } = await response.json();
  assert.deepEqual(calls, ["inventory_databases"]);
  assert.deepEqual(data.availableOwners, [{ id, name: "A" }]);
  assert.match(
    response.headers.get("server-timing"),
    /auth;dur=.*inventories;dur=.*total;dur=/,
  );
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "拒絕" }, { status: 403 }),
  );
  const exchange = productionExchange(
    id,
    "orders",
    data.assistantSuggestions.orders,
  );
  const r = await exchange({ open: true });
  assert.equal(r.suggestions?.length, 3);
  assert.ok(r.suggestions?.every((s) => s.action.startsWith("orders.")));
  await exchange({ clear: true });
  await exchange({ open: true });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(
    (await exchange({ action: r.suggestions![0].action })).state,
    "denied",
  );
  assert.equal(fetch.mock.callCount(), 1);
});
test("設定不查帳務，非管理員不得取得多庫財務總覽，管理員總覽保留數值", async () => {
  let calls = fixture();
  await account(request("settings"));
  assert.deepEqual(calls.sort(), [
    "inventory_database_members",
    "inventory_databases",
    "profiles",
  ]);
  calls = fixture("staff");
  assert.equal((await account(request("finance"))).status, 403);
  assert.deepEqual(calls, []);
  // 自己庫的結算任何成員都能問助理；只有多庫財務總覽限管理員。
  const basic = await (await account(request("basic"))).json();
  assert.ok(
    basic.data.assistantSuggestions.finance.some(
      (s: { action: string }) => s.action === "finance.history",
    ),
  );
  calls = fixture();
  const financial = await (await account(request("finance"))).json();
  assert.deepEqual(financial.data.financeByOwner[id], {
    cost: 0,
    revenue: 0,
    profit: 0,
  });
  assert.ok(!calls.includes("profiles"));
});
test("圖片簽名、預留、飯製與儲位均在第一個附屬查詢完成前開始", async () => {
  let release!: () => void;
  const calls = fixture(
    "admin",
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const pending = products();
  await new Promise((resolve) => setImmediate(resolve));
  const started = calls.slice();
  release();
  const response = await pending;
  assert.deepEqual(started.sort(), [
    "fanmade_details",
    "images",
    "order_items",
    "product_location_stocks",
    "products",
  ]);
  assert.equal((await response.json()).data[0].location, "A-1");
  for (const category of [
    "auth",
    "products",
    "images",
    "reservations",
    "locations",
    "fanmade",
    "total",
  ])
    assert.ok(
      response.headers.get("server-timing").includes(category + ";dur="),
    );
});
