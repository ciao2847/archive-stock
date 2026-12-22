import { fixture } from "./fixture.mjs";
const scope = process.argv[2] ?? "A";
if (!["A", "B"].includes(scope)) throw Error("請指定 A 或 B");
const { run, db } = await fixture({ scope });
try {
  const base = { state: "ready", normalizedQuery: "飯製", keywords: [] };
  for (const query of [
    {
      ...base,
      intent: "count_products",
      filters: { originType: "fanmade", stockStatus: "in_stock" },
    },
    { ...base, intent: "sum_stock", filters: { originType: "fanmade" } },
  ]) {
    const result = await run(query);
    console.log(
      result.answer,
      result.sources.map((s) => s.sku ?? s.title),
    );
  }
} finally {
  await db.close();
}
