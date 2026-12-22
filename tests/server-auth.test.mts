import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// requireApiUser：角色與綁定庫藏同時查；拒絕的順序與訊息維持不變。
const bundle = await build({
  entryPoints: ["src/lib/api/server-auth.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "fixtures",
      setup(builder) {
        builder.onResolve({ filter: /utils\/supabase\/server$/ }, () => ({ path: "supabase", namespace: "fixture" }));
        builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "server-only" ? "" : `export const createClient=async()=>globalThis.authClient;`,
        }));
      },
    },
  ],
});
const { requireApiUser } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
const g = globalThis as typeof globalThis & { authClient: unknown };

type Result = { data: unknown; error: unknown };
function fake(role: () => Promise<Result>, profile: () => Promise<Result>, user: unknown = { id: "u1" }) {
  const started: string[] = [];
  g.authClient = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    rpc: (name: string) => {
      started.push(name);
      return role();
    },
    from: (table: string) => {
      started.push(table);
      const q = { select: () => q, eq: () => q, maybeSingle: () => profile() };
      return q;
    },
  };
  return started;
}
const ok = (data: unknown) => async () => ({ data, error: null });

test("角色與綁定庫藏同時查", async () => {
  let release!: () => void;
  const gate = new Promise<Result>((r) => (release = () => r({ data: "staff", error: null })));
  const started = fake(() => gate, ok({ inventory_owner_id: "inv" }));
  const pending = requireApiUser();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(started, ["my_role", "profiles"]);
  release();
  const auth = await pending;
  assert.equal(auth.ok, true);
  assert.equal(auth.role, "staff");
  assert.equal(auth.inventoryOwnerId, "inv");
  assert.equal(auth.userId, "u1");
});

test("拒絕順序不變：未登入 401，角色不符優先於未綁定庫藏", async () => {
  fake(ok("staff"), ok({ inventory_owner_id: "inv" }), null);
  assert.equal((await requireApiUser()).response.status, 401);

  fake(ok(null), ok(null));
  const role = await requireApiUser();
  assert.equal(role.response.status, 403);
  assert.equal((await role.response.json()).error, "權限不足");

  fake(ok("staff"), ok(null));
  const unbound = await requireApiUser();
  assert.equal(unbound.response.status, 403);
  assert.equal((await unbound.response.json()).error, "帳號尚未綁定庫藏");

  fake(ok("staff"), ok({ inventory_owner_id: "inv" }));
  assert.equal((await requireApiUser(["admin"])).response.status, 403);
});
