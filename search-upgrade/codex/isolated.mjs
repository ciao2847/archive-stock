import { fixture, A, B } from "./fixture.mjs";
import { searchInventory } from "./service.mjs";
import suite from "../qa/cases.json" with { type: "json" };
export const posterCases = suite.cases.filter(
  (c) => ["A", "B"].includes(c.scope) && !c.question.startsWith("【"),
);
export const options = {
  base: "原始資料",
  many: "25 種星海海報",
  locations: "多儲位",
  update: "更新庫存與工藝",
  merge: "合併 F02",
  unknown: "無官方依據",
  revoke: "查詢中撤權",
  anonymous: "匿名帳號",
  signedout: "未登入",
};
export const scenarios = [
  ...Object.keys(options).map((key) => "A-" + key),
  "B-base",
];
export async function isolated(scenario) {
  if (!scenarios.includes(scenario)) throw Error("Invalid scenario");
  const [scope, mode] = scenario.split("-");
  if (mode === "signedout")
    return {
      run() {
        throw Object.assign(Error(), { code: "UNAUTHENTICATED" });
      },
    };
  const { db, ids, lookup } = await fixture({
    scope,
    verified: mode !== "unknown",
  });
  const target = scope === "A" ? A : B;
  await db.exec("reset role");
  if (mode === "many")
    await db.query(
      `insert into products(owner_id,name,category,stock,sku)
 select $1,'星海','海報',i,'SEA-'||lpad(i::text,2,'0') from generate_series(1,25) i`,
      [A],
    );
  if (mode === "locations") {
    await db.query("update products set stock=6 where id=$1", [ids.F01]);
    await db.query("insert into product_location_stocks values($1,'L3',1)", [
      ids.F01,
    ]);
  }
  if (mode === "update") {
    await db.query("update products set stock=stock+3 where id in ($1,$2)", [
      ids.F01,
      ids.F03,
    ]);
    await db.query(
      "update products set poster_crafts=array['燙金'] where id=$1",
      [ids.K02],
    );
  }
  if (mode === "merge")
    await db.query(
      "update products set merged_into_product_id=$1 where id=$2",
      [ids.F01, ids.F02],
    );
  if (mode === "anonymous") await db.exec("set test.anonymous='yes'");
  await db.exec("set role authenticated");
  return {
    close: () => db.close(),
    run(question, signal) {
      return searchInventory(
        target,
        question,
        lookup,
        async (id) => {
          if (mode !== "revoke")
            return void (await db.query("select public.poster_search_allowed($1)", [id]));
          // Revoke after the search, before the answer. A separate transaction rolls back,
          // so a later test can repeat the same revocation.
          await db.transaction(async (tx) => {
            await tx.exec(
              "reset role;delete from inventory_database_members;set role authenticated",
            );
            await tx.query("select public.poster_search_allowed($1)", [id]);
          });
        },
        signal,
      );
    },
  };
}
