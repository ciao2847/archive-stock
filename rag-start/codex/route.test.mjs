import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fixture, A, B } from "../../search-upgrade/codex/fixture.mjs";

test("Next POST with isolated Supabase, no model calls", async (t) => {
  const { db, lookup } = await fixture();
  const previous = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = previous;
    delete globalThis.testClient;
    await db.close();
  });
  await db.exec("set role authenticated");
  // Bundle the real API guard and route. Replace only the SDK boundary.
  const { outputFiles } = await build({
    entryPoints: ["src/app/api/assistant/route.ts"],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    define: {
      "process.env.RAG_GENERATION": '"ollama"',
      "process.env.E5_REVISION": '"invalid"',
    },
    plugins: [
      {
        name: "fixture",
        setup(b) {
          b.onResolve(
            { filter: /^(server-only|@\/utils\/supabase\/server)$/ },
            (a) => ({ path: a.path, namespace: "fixture" }),
          );
          b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: "export const createClient=()=>globalThis.testClient",
          }));
        },
      },
    ],
  });
  const { POST } = await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
  const send = (inventory, question = "亮銀龍") =>
    POST(
      new Request("http://localhost/api/assistant", {
        method: "POST",
        body: JSON.stringify({ inventory, question }),
      }),
    );
  let signedIn = false,
    queries = 0;
  globalThis.testClient = {
    auth: {
      getUser: () => ({ data: { user: signedIn ? { id: "staff" } : null } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => ({ data: { inventory_owner_id: A } }),
        }),
      }),
    }),
    rpc(name, args) {
      if (name === "my_role") return { data: "staff" };
      assert.ok(["search_poster_inventory", "poster_search_allowed"].includes(name));
      return {
        abortSignal: async () => {
          queries++;
          // Odd calls search, even calls recheck. Revoke between them on the second request.
          if (revoke && queries === 4)
            await db.exec(
              "reset role;delete from inventory_database_members;set role authenticated",
            );
          try {
            if (name === "poster_search_allowed") {
              await db.query("select public.poster_search_allowed($1)", [args.target]);
              return { data: null };
            }
            assert.equal(args.filters.craft, "亮銀龍");
            return { data: await lookup(args) };
          } catch (error) {
            return { error };
          }
        },
      };
    },
  };
  assert.equal((await send(A)).status, 401);
  signedIn = true;
  assert.equal((await send(B)).status, 403);
  assert.equal((await send(A, " ")).status, 400);
  assert.equal(queries, 0);
  let revoke = false;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    throw Error("Unexpected model request");
  };
  const response = await send(A);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const { data } = await response.json();
  assert.equal(data.state, "ok");
  assert.equal(data.sources[0].sku, "KR-01");
  assert.equal(queries, 2);
  assert.equal(requests, 0);
  revoke = true;
  assert.equal((await send(A)).status, 403);
});
