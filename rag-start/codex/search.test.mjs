import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, A, B } from "./fixture.mjs";
import { search, sync, stillCurrent } from "./search.mjs";
import { localModel } from "./e5.mjs";

test("隔離庫藏、來源與權限撤銷", async (t) => {
  const db = await fixture();
  t.after(() => db.close());
  await db.exec(
    "insert into products(id,owner_id,name,category) select 'X01',owner_id,'蕾潔徽章','徽章' from products where id='P01';set role anon",
  );
  await assert.rejects(search(db, A, "蕾潔"), /permission denied/);
  await db.exec("set role authenticated");
  assert.deepEqual((await search(db, B, "紫色樣品")).sources, []);
  assert.deepEqual((await search(db, A, "徽章")).sources, []);
  const poster = await search(db, A, "亮銀龍");
  assert.equal(await stillCurrent(db, A, poster), true);
  assert.equal(poster.references.S1.originalId, "P01");
  assert.match(poster.sources[0].text, /亮銀龍/);
  const result = await search(db, A, "蕾潔");
  assert.deepEqual(
    Object.values(result.references).map((r) => r.originalId),
    ["P01", "P02", "P03"],
  );
  assert.doesNotMatch(JSON.stringify(result), /私密|321|shared.jpg/);
  await db.exec(
    "reset role; update products set preorder_item_name='春季預購' where id in ('P01','P02'); set role authenticated",
  );
  assert.equal((await search(db, A, "春季預購")).sources.length, 2);
  const current = await search(db, A, "亮銀龍");
  assert.equal(await stillCurrent(db, A, current), true);
  await db.exec(
    "reset role; delete from inventory_database_members; set role authenticated",
  );
  assert.deepEqual((await search(db, A, "蕾潔")).sources, []);
  assert.equal(await stillCurrent(db, A, current), false);
  assert.deepEqual((await search(db, A, "亮銀龍")).sources, []);
});

test("合成向量只測 pgvector、重試、版本與失效", async (t) => {
  const db = await fixture();
  t.after(() => db.close());
  let calls = 0;
  const model = {
    version: "synthetic-v1",
    encode(inputs) {
      if (!calls++) throw Error("retry");
      return inputs.map((s) => {
        assert.match(s, /^(passage|query): /);
        const v = Array(384).fill(0);
        v[s.startsWith("query: ") || s.includes("亮銀龍") ? 0 : 1] = 1;
        return v;
      });
    },
  };
  assert.equal(await sync(db, A, model), 3);
  assert.equal(calls, 2);
  assert.equal(await sync(db, A, model), 0);
  await db.exec("set role authenticated");
  const find = async () => search(db, A, "測試用字串", model);
  assert.equal((await find()).references.S1.originalId, "P01");
  assert.deepEqual(
    (await search(db, A, "測試用字串", { ...model, version: "v2" })).sources,
    [],
  );
  assert.equal(
    (await search(db, A, "蕾潔", { ...model, encode: () => [[0]] })).mode,
    "純文字搜尋",
  );
  await db.exec(
    "reset role; update products set name='新品' where id='P01'; set role authenticated",
  );
  assert.deepEqual((await find()).sources, []);
  await db.exec("reset role");
  assert.equal(await sync(db, A, model), 1);
  await db.exec(
    "update products set merged_into_product_id='P02' where id='P01'; set role authenticated",
  );
  assert.deepEqual((await find()).sources, []);
  await db.exec(
    "reset role; delete from products where id='P01'; set role authenticated",
  );
  assert.deepEqual((await find()).sources, []);
  assert.throws(() => localModel("main"));
});

test("25 筆同名海報回傳前 20 筆，模型只收到前 5 筆", async (t) => {
  const { ask } = await import("./assistant.mjs");
  const db = await fixture();
  t.after(() => db.close());
  await db.query(
    `insert into products(id,owner_id,name,category,sku)
 select gen_random_uuid()::text,$1,'銀河之旅','海報','GAL-'||lpad(n::text,2,'0')
 from generate_series(1,25) n`,
    [A],
  );
  await db.exec("set role authenticated");
  const lookup = async (tokens) =>
    (await db.query("select * from public.rag_search($1,$2)", [A, tokens]))
      .rows;
  assert.equal((await lookup(["銀河"])).length, 20);
  const args = ["銀河", new AbortController().signal, lookup];
  const pure = await ask(...args);
  assert.equal(pure.mode, "search_only");
  assert.equal(pure.sources.length, 20);
  assert.equal(pure.sources[0].sku, "GAL-01");
  assert.equal(pure.sources[19].sku, "GAL-20");
  assert.equal(pure.sources[19].id, "S20");
  assert.equal(pure.citationIds.length, 20);
  const generated = await ask(...args, null, async ({ sources }) => {
    assert.deepEqual(
      sources,
      pure.sources
        .slice(0, 5)
        .map(({ id, title, text }) => ({ id, title, text })),
    );
    return { mode: "generated", citationIds: ["S1"], answer: "銀河之旅 [S1]" };
  });
  assert.deepEqual(generated.sources, pure.sources);
  assert.deepEqual(generated.citationIds, ["S1"]);
});
