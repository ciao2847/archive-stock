import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// requireApiUser：角色、綁定庫藏與名稱只查一次 profiles；拒絕的順序與訊息維持不變。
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
function fake(profile: () => Promise<Result>, user: unknown = { id: "u1" }) {
  const started: string[] = [];
  g.authClient = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    rpc: (name: string) => {
      started.push(`rpc:${name}`);
      return Promise.resolve({ data: null, error: null });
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

test("角色、綁定庫藏與名稱只查一次 profiles", async () => {
  const started = fake(ok({ role: "staff", inventory_owner_id: "inv", display_name: "小明" }));
  const auth = await requireApiUser();
  assert.deepEqual(started, ["profiles"]);
  assert.equal(auth.ok, true);
  assert.equal(auth.role, "staff");
  assert.equal(auth.inventoryOwnerId, "inv");
  assert.equal(auth.userId, "u1");
  assert.equal(auth.userName, "小明");
});

test("拒絕順序不變：未登入 401，角色不符優先於未綁定庫藏", async () => {
  fake(ok({ role: "staff", inventory_owner_id: "inv" }), null);
  assert.equal((await requireApiUser()).response.status, 401);

  fake(ok(null));
  const role = await requireApiUser();
  assert.equal(role.response.status, 403);
  assert.equal((await role.response.json()).error, "權限不足");

  fake(ok({ role: "staff", inventory_owner_id: null }));
  const unbound = await requireApiUser();
  assert.equal(unbound.response.status, 403);
  assert.equal((await unbound.response.json()).error, "帳號尚未綁定庫藏");

  fake(ok({ role: "staff", inventory_owner_id: "inv" }));
  assert.equal((await requireApiUser(["admin"])).response.status, 403);
});

test("被移出或停權（disabled）的帳號一律拒絕", async () => {
  fake(ok({ role: "disabled", inventory_owner_id: "inv" }));
  const disabled = await requireApiUser();
  assert.equal(disabled.response.status, 403);
  assert.equal((await disabled.response.json()).error, "權限不足");
});

test("認證分段計時不重查角色，未登入時不讀 profile", async () => {
  const { serverTiming } = await import("../src/lib/api/server-timing.ts");
  for (const user of [null, { id: "private-id" }]) {
    const started = fake(ok({ role: "staff", inventory_owner_id: "inv" }), user);
    const timing = serverTiming();
    const result = await timing.measure("auth", requireApiUser(undefined, timing));
    const header = timing.finish(result.response ?? new Response()).headers.get("Server-Timing")!;
    assert.deepEqual(started, user ? ["profiles"] : []);
    assert.deepEqual(header.split(", ").map(entry => entry.split(";")[0]),
      ["auth.client", "auth.user", ...(user ? ["auth.profile"] : []), "auth", "total"]);
    assert.doesNotMatch(header, /private-id/);
  }
});
