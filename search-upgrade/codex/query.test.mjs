import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, A, B } from "./fixture.mjs";
import { queryPosters } from "./query.ts";

const request = (intent, filters = {}, keywords = []) => ({
  state: "ready",
  normalizedQuery: keywords.join(" "),
  intent,
  filters,
  keywords,
});
const stock = { originType: "fanmade", stockStatus: "in_stock" };
const fan = { ...request("count_products", stock), normalizedQuery: "飯製" };
const unavailable = { code: "42501" };
async function setup(t, options) {
  const ctx = await fixture(options);
  t.after(() => ctx.db.close());
  return ctx;
}
function totals(result, products, units) {
  assert.equal(result.totalProducts, products);
  assert.equal(result.totalStock, units);
  assert.equal(result.returnedProducts, Math.min(products, 20));
  assert.equal(result.sources.length, result.returnedProducts);
  assert.equal(result.state, products ? "ok" : "no_results");
}

test("飯製在庫按商品計種，加總實體庫存，不扣預留、不乘工藝或儲位", async (t) => {
  const { run, db, ids } = await setup(t);
  assert.equal((await db.query("reset role")).rows.length, 0);
  assert.equal(
    (
      await db.query(
        "select count(*)::int as n from product_location_stocks where product_id=$1",
        [ids.F01],
      )
    ).rows[0].n,
    2,
  );
  assert.equal(
    (
      await db.query("select quantity from reservations where product_id=$1", [
        ids.F01,
      ])
    ).rows[0].quantity,
    2,
  );
  await db.exec("set role authenticated");
  const r = await run(fan);
  totals(r, 2, 7);
  assert.equal(r.answer, "飯製的商品目前有 2 種在庫，庫存數量共 7 件。");
  assert.deepEqual(
    r.sources.map((s) => s.sku),
    ["STAR-01", "STAR-02"],
  );
  const sum = await run(request("sum_stock", { originType: "fanmade" }));
  totals(sum, 3, 7);
  assert.equal(sum.answer, "飯製的商品庫存數量共 7 件，符合條件的有 3 種。");
  const empty = await run(
    request("availability", {
      originType: "fanmade",
      stockStatus: "out_of_stock",
    }),
  );
  totals(empty, 1, 0);
  assert.equal(empty.answer, "飯製目前無庫存。");
  assert.equal(empty.sources[0].sku, null);
  assert.match(empty.sources[0].text, /春季預購/);
  assert.doesNotMatch(
    JSON.stringify(sum),
    /9876|測試私密|star.jpg|B01|紫色樣品|[0-9a-f]{8}-[0-9a-f]{4}-/,
  );
});

test("國家、工藝完整項、尺寸、SKU、預購款和缺漏", async (t) => {
  const { run } = await setup(t);
  const filters = {
    country: "韓國",
    size: "a3",
    craft: "水波紋",
    stockStatus: "in_stock",
  };
  const exact = await run(request("availability", filters));
  totals(exact, 1, 4);
  assert.equal(exact.sources[0].sku, "KR-02");
  totals(await run(request("search", { ...filters, craft: "水波" })), 0, 0);
  totals(await run(request("search", { sku: "kr-01" })), 1, 0);
  totals(
    await run(request("search", { country: "日本" }, ["蕾潔", "電話亭"])),
    1,
    1,
  );
  totals(await run(request("search", {}, ["春季預購"])), 1, 0);
  for (const missing of ["size", "craft"]) {
    const r = await run(request("search", { missing }));
    totals(r, 1, 1);
    assert.equal(r.sources[0].sku, "JP-01");
  }
  for (const key of [
    "未知作品",
    "%",
    "_",
    "' OR TRUE --",
    "紫色樣品",
    "測試私密備註",
  ]) {
    totals(await run(request("search", { size: "A3" }, [key])), 0, 0);
  }
});

test("同名共圖保留版本、工藝去重、來源分組保留未知", async (t) => {
  const { run } = await setup(t);
  totals(await run(request("list_versions", {}, ["蕾潔"])), 3, 5);
  const crafts = await run(request("list_crafts", {}, ["蕾潔"]));
  assert.deepEqual(crafts.crafts.sort(), ["亮銀龍", "水波紋"].sort());
  assert.equal(crafts.missingCraftProducts, 1);
  const all = await run(request("list_crafts", { originType: "fanmade" }));
  assert.deepEqual(all.crafts.sort(), ["亮膜", "燙金", "霧膜"].sort());
  const groups = await run(request("group_by_origin"));
  totals(groups, 6, 12);
  assert.deepEqual(groups.groups, {
    fanmade: { totalProducts: 3, totalStock: 7 },
    official: { totalProducts: 2, totalStock: 4 },
    unknown: { totalProducts: 1, totalStock: 1 },
  });
  totals(
    await run(request("count_products", { originType: "official" })),
    2,
    4,
  );
  totals(await run(request("count_products", { originType: "unknown" })), 1, 1);
});

test("未建立官方分類依據時拒絕推算官方數量", async (t) => {
  const { run } = await setup(t, { verified: false });
  for (const q of [
    request("group_by_origin"),
    request("count_products", { originType: "official" }),
  ]) {
    const r = await run(q);
    assert.equal(r.state, "unsupported");
    assert.match(r.message, /無法判定/);
    assert.ok(!("totalProducts" in r));
  }
  totals(await run(request("count_products", { originType: "unknown" })), 3, 5);
});

test("25 筆同名先彙總後取前 20 筆，工藝涵蓋頁外商品，更新即時生效", async (t) => {
  const { db, run } = await setup(t);
  await db.exec("reset role");
  await db.query(
    `insert into products(owner_id,name,category,stock,sku,poster_crafts)
 select $1,'海風','海報',i,'SEA-'||lpad(i::text,2,'0'),array[case when i=25 then '局部光' else '亮膜' end]
 from generate_series(1,25) i`,
    [A],
  );
  await db.exec("set role authenticated");
  const q = request("list_crafts", {}, ["海風"]);
  const r = await run(q);
  totals(r, 25, 325);
  assert.equal(r.sources[19].sku, "SEA-20");
  assert.equal(r.sources[19].id, "S20");
  assert.ok(r.crafts.includes("局部光"));
  assert.match(r.answer, /前 20 筆/);
  await db.exec(
    "reset role; update products set stock=0 where sku='SEA-25'; update products set stock=0 where sku='STAR-01'; set role authenticated",
  );
  totals(await run(q), 25, 300);
  totals(await run(fan), 1, 2);
});

test("單獨的明細或 inventory_kind 也可判斷飯製，合併後移除", async (t) => {
  const { db, ids, run } = await setup(t);
  await db.exec("reset role");
  await db.query("update products set inventory_kind='standard' where id=$1", [
    ids.F01,
  ]);
  await db.query("update products set country='日本' where id=$1", [ids.F03]);
  await db.query("delete from fanmade_details where product_id=$1", [ids.F03]);
  await db.exec("set role authenticated");
  totals(await run(request("sum_stock", { originType: "fanmade" })), 3, 7);
  await db.exec("reset role");
  await db.query("update products set merged_into_product_id=$1 where id=$2", [
    ids.F01,
    ids.F02,
  ]);
  await db.exec("set role authenticated");
  totals(await run(fan), 1, 5);
});

test("匿名、匿名 JWT、跨庫、撤權一律回權限錯誤，管理員仍限選定庫藏", async (t) => {
  const { db, run } = await setup(t);
  await assert.rejects(run(fan, B), unavailable);
  await db.exec("reset role; set role anon");
  await assert.rejects(run(fan), unavailable);
  await db.exec("reset role;set role authenticated;set test.anonymous='yes'");
  await assert.rejects(run(fan), unavailable);
  await db.exec("set test.anonymous='no';set test.role='admin'");
  totals(await run(fan, A), 2, 7);
  totals(await run(fan, B), 1, 11);
  await assert.rejects(run(fan, crypto.randomUUID()), unavailable);
  await db.exec(
    "reset role;set test.role='staff';delete from inventory_database_members;set role authenticated",
  );
  await assert.rejects(run(fan, A), unavailable);
});

test("B 庫成員只能看 B 的資料", async (t) => {
  const { run } = await setup(t, { scope: "B" });
  totals(await run(fan), 1, 11);
  totals(await run(request("search", {}, ["星軌"])), 0, 0);
  await assert.rejects(run(fan, A), unavailable);
});

test("SQL 與 TypeScript 各自拒絕非白名單條件", async (t) => {
  const { lookup, run } = await setup(t);
  for (const filters of [
    { cost: 1 },
    { owner_id: B },
    { sku: null },
    { stockStatus: "all" },
    { craft: " " },
  ]) {
    await assert.rejects(run(request("search", filters)), { name: "ZodError" });
    await assert.rejects(
      lookup({ target: A, keywords: [], intent: "search", filters }),
      { code: "22023" },
    );
  }
  await assert.rejects(run({ ...fan, target: B }), { name: "ZodError" });
});

test("澄清、未支援和中止不觸發搜尋，晚到結果捨棄", async () => {
  const blocked = () => assert.fail("不應查詢");
  for (const q of [
    request("search"),
    request("search", { missing: "size", size: "A3" }),
    { state: "clarify", message: "請指定款式" },
  ]) {
    assert.equal((await queryPosters(A, q, blocked)).state, "clarify");
  }
  const unsupported = {
    state: "unsupported",
    message: "無法計算扣除預留後可售量",
  };
  assert.deepEqual(await queryPosters(A, unsupported, blocked), unsupported);
  await assert.rejects(queryPosters(A, fan, blocked, AbortSignal.abort()), {
    name: "AbortError",
  });
  const controller = new AbortController();
  await assert.rejects(
    queryPosters(
      A,
      fan,
      async () => {
        controller.abort();
        return {
          totalProducts: 0,
          totalStock: 0,
          hasOfficialEvidence: false,
          cards: [],
          groups: null,
          crafts: null,
          missingCraftProducts: 0,
        };
      },
      controller.signal,
    ),
    { name: "AbortError" },
  );
});

test("同一隔離庫保留舊版文字 RPC 與 SKU，統計 RPC 遵守額外 RLS 限制", async (t) => {
  const { db, run } = await setup(t);
  const { rows } = await db.query("select * from public.rag_search($1,$2)", [
    A,
    ["水波紋"],
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sku, "KR-02");
  assert.equal(rows[0].semantic, false);
  await db.exec(
    "reset role; create policy hidden_poster on products as restrictive for select to authenticated using (sku is distinct from 'STAR-01'); set role authenticated",
  );
  const scoped = await run(fan);
  totals(scoped, 1, 2);
  assert.equal(scoped.sources[0].sku, "STAR-02");
  assert.doesNotMatch(JSON.stringify(scoped), /STAR-01/);
});

test("第三輪修正：詞序顛倒、資料端全形與異體字、無工藝不列為工藝、權限重驗", async (t) => {
  const { db, run } = await setup(t);
  // 款式在前：電話亭蕾潔 → 蕾潔·電話亭 三筆。
  totals(await run(request("search", {}, ["電話亭蕾潔"])), 3, 5);
  await db.exec("reset role");
  await db.query(
    `insert into products(owner_id,name,category,stock,sku,country,poster_size,poster_crafts)
     values($1,'ＳＴＡＲ臺灣場','海報',2,'ＦＷ－０１','臺灣','Ａ３',array['無工藝'])`,
    [A],
  );
  await db.exec("set role authenticated");
  // 問句端已 NFKC、小寫、臺→台；資料端用同一套規則比對。
  const wide = await run(request("search", {}, ["star台灣場"]));
  totals(wide, 1, 2);
  assert.equal(wide.sources[0].sku, "ＦＷ－０１");
  totals(await run(request("search", { country: "台灣", size: "A3", sku: "FW-01" })), 1, 2);
  totals(await run(request("search", { craft: "無工藝" }, ["star"])), 1, 2);
  const crafts = await run(request("list_crafts", {}, ["台灣場"]));
  assert.deepEqual([crafts.crafts, crafts.missingCraftProducts], [[], 0]);
  // 重驗：成員資格移除後丟出 42501。
  await db.query("select public.poster_search_allowed($1)", [A]);
  await assert.rejects(db.query("select public.poster_search_allowed($1)", [B]), { code: "42501" });
  await db.exec("reset role;delete from inventory_database_members;set role authenticated");
  await assert.rejects(db.query("select public.poster_search_allowed($1)", [A]), { code: "42501" });
});

test("作品類型：AI 標籤只在後台、篩選動漫、作品名可搜尋、未標時不回 0 種", async (t) => {
  const { db, run } = await setup(t);
  const anime = request("search", { genre: "anime" });
  // 還沒有任何標籤：不能回「0 種」，要說明沒有類型資料。
  assert.equal((await run(anime)).state, "unsupported");
  await db.exec("reset role");
  const [w] = (
    await db.query(
      "insert into works(title_zh,title_ja) values('孤獨搖滾','ぼっち・ざ・ろっく！') returning id",
    )
  ).rows;
  await db.query(
    "insert into products(owner_id,name,category,stock,sku,work_id) values($1,'結束樂團','海報',3,'ANI-01',$2),($1,'結束樂團','海報',2,'ANI-02',$2)",
    [A, w.id],
  );
  // 一般帳號不能寫入標籤，也無法呼叫補標籤用的函式。
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select public.save_work_genres('[]'::jsonb,'x')"), { code: "42501" });
  await assert.rejects(db.query("select * from public.poster_works_without_genre()"), { code: "42501" });
  // 補標籤腳本（service role）：先列出缺類型的作品，再寫入。
  await db.exec("reset role; set role service_role");
  const todo = (await db.query("select id from public.poster_works_without_genre()")).rows;
  assert.deepEqual(todo.map((r) => r.id), [w.id]);
  const labels = JSON.stringify([{ work_id: w.id, genre: "anime" }]);
  assert.equal((await db.query("select public.save_work_genres($1::jsonb,'test')", [labels])).rows[0].save_work_genres, 1);
  assert.equal((await db.query("select * from public.poster_works_without_genre()")).rows.length, 0);
  // 手動標記不會被 AI 覆蓋。
  await db.exec("reset role");
  await db.query("update private.work_genres set source='manual'");
  await db.exec("set role service_role");
  const relabel = JSON.stringify([{ work_id: w.id, genre: "movie" }]);
  assert.equal((await db.query("select public.save_work_genres($1::jsonb,'test')", [relabel])).rows[0].save_work_genres, 0);
  await db.exec("reset role; set role authenticated");
  const result = await run(anime);
  totals(result, 2, 5);
  assert.equal(result.answer, "動漫的商品目前有 2 種，庫存數量共 5 件。");
  totals(await run(request("search", { genre: "drama" })), 0, 0);
  // 作品的日文名也能當關鍵字。
  totals(await run(request("search", {}, ["ぼっち"])), 2, 5);
});

test("全部分類：非海報（徽章、鑰匙圈）也算，卡片帶分類；角色名可拆開比對", async (t) => {
  const { db, run } = await setup(t, { nonPosters: true });
  const star = await run(request("search", {}, ["星軌", "徽章"]));
  totals(star, 1, 70);
  assert.equal(star.sources[0].category, "徽章");
  assert.match(star.sources[0].text, /分類：徽章/);
  await db.exec("reset role");
  await db.query(
    "insert into products(owner_id,name,category,stock,sku) values($1,'🇯🇵 波奇塔水母鑰匙圈 兩入組','吊飾',2,'CS-01'),($1,'🇯🇵 壓克力立牌 蕾潔','海報',1,'CS-02')",
    [A],
  );
  await db.exec("set role authenticated");
  const pochita = await run(request("availability", {}, ["波奇塔", "鑰匙圈"]));
  totals(pochita, 1, 2);
  assert.equal(pochita.answer, "波奇塔鑰匙圈有庫存，目前有 1 種，庫存數量共 2 件。");
  const reze = await run(request("count_products", {}, ["蕾潔", "壓克力立牌"]));
  totals(reze, 1, 1);
  assert.equal(reze.answer, "蕾潔壓克力立牌的商品目前有 1 種，庫存數量共 1 件。");
  await db.exec("reset role");
  await db.query("update products set stock=0 where sku='CS-01'");
  await db.exec("set role authenticated");
  const none = await run(request("availability", {}, ["波奇塔", "鑰匙圈"]));
  totals(none, 1, 0);
  assert.equal(none.answer, "波奇塔鑰匙圈目前無庫存。");
});
