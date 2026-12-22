import sample from "../sample.json" with { type: "json" };
import qa from "../qa/extra-fixtures.json" with { type: "json" };
import { isolated } from "./isolated.mjs";
import { fixture, A, B } from "../../search-upgrade/codex/fixture.mjs";
import { searchInventory } from "../../src/lib/poster-search/service.ts";
import { previousPeriod } from "./report.ts";

export const modes = {
  base: "基準與隱私",
  advanced: "飯製、儲位與別名",
  packing: "包貨與加購",
  receipt: "入帳與快照",
  bundle: "配單轉單",
  many: "25 種商品",
  finance: "今日訂單",
  delay: "延遲 500 ms",
  revoke: "查詢中撤權",
};
const extra = (name) => qa.scenarios["EXT-" + name].records;
export function dataset(mode) {
  const data = structuredClone(sample);
  const { customerSecrets, productSecrets } = extra("CUSTOMER-PRIVACY");
  Object.assign(data.customers[0], customerSecrets[0]);
  Object.assign(data.products[0], productSecrets[0]);
  if (mode === "advanced") {
    for (const p of extra("INVENTORY-ADVANCED").products) {
      if (p.mergedInto) continue;
      const row = data.products.find((x) => x.id === p.id);
      if (row)
        row.locations = p.locations.map((l) => ({
          name: l.code,
          stock: l.qty,
        }));
      else data.products.push({ ...p, stock: p.physicalStock });
    }
    const aliases = extra("WORK-CHARACTER-DISAMBIGUATION");
    data.works[0].aliases = aliases.workAliases[0].aliases;
    data.products.push(...aliases.unverifiedCharacterHit);
    for (const p of data.products.filter((p) => p.scope === "A")) {
      p.fanmade = p.inventoryKind === "fanmade";
    }
  }
  if (mode === "packing") {
    data.orders[0].items = extra("PACKING-SCAN-DEDUP").packages[0].items.map(
      (i) => ({
        id: i.product,
        sku: i.product,
        qty: i.orderedQty,
        packed: i.packedQty,
        unit: i.unit,
      }),
    );
  }
  if (mode === "bundle") {
    const { orders, bundleClaims } = extra("ORDER-CONVERT-ONCE");
    for (const o of orders) {
      const link = bundleClaims.find(
        (b) => b.confirmed && b.convertedOrderId === o.id,
      );
      if (link)
        data.orders.push({
          ...o,
          bundle_claim_order_id: link.id,
          status: "pending",
          packed: 0,
        });
    }
  }
  if (mode === "receipt") {
    const { orders, snapshotMutationTest } = extra(
      "PROCUREMENT-RECEIPT-AND-SNAPSHOT",
    );
    data.orders.push(
      ...orders.map((o) => ({
        ...o,
        packed: 0,
        manualPaid: o.manualPaidFlag,
        receipts: o.receiptPaid === null ? [] : [o.receiptPaid],
      })),
    );
    data.closedSnapshots[0].closedAt =
      snapshotMutationTest.closedSnapshot.closedAt;
  }
  if (mode === "finance") {
    for (const o of data.orders.filter((o) => o.scope === "A"))
      o.created = "2026-12-22T10:00:00+08:00";
    // 虛構雙月結算快照：上一個完整雙月（以業務日 2026-12-22 計），A、B 各一筆。
    // 專案帳期為雙月；QA 的月結試料（EXT-FINANCE-SETTLEMENT）仍列未支援。
    const { start, end } = previousPeriod(new Date("2026-12-22T04:00:00Z"));
    data.settlements = [
      { scope: "A", id: "SET-A-PREV", period_start: start, period_end: end, revenue: 4200 },
      { scope: "B", id: "SET-B-PREV", period_start: start, period_end: end, revenue: 9900 },
    ];
  }
  if (mode === "many") {
    data.products = data.products.filter((p) => p.scope === "B");
    for (let i = 1; i <= 25; i++)
      data.products.push({
        id: "SEA-" + String(i).padStart(2, "0"),
        work: "W1",
        scope: "A",
        category: "海報",
        stock: 2,
        unit: "張",
      });
    data.characters = [];
    data.orders = data.orders.filter((o) => o.scope === "B");
    data.closedSnapshots = [];
  }
  return data;
}

// Reuse the actual M4 migrations and RPC with exactly the M6 catalog.
async function catalog(data, scope) {
  const { db, lookup } = await fixture({ scope, verified: false });
  const target = scope === "A" ? A : B;
  try {
    await db.exec("reset role;truncate products cascade");
    for (const p of data.products.filter((p) => p.scope === scope)) {
      const w = data.works.find((w) => w.id === p.work);
      const c = data.characters.find((c) => c.id === p.character);
      await db.query(
        "insert into products(owner_id,name,style_name,sku,category,stock,inventory_kind,poster_crafts) values($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          target,
          [p.name, w?.title, ...(w?.aliases ?? []), c?.name, p.category]
            .filter(Boolean)
            .join(" "),
          p.id,
          p.id,
          p.category,
          p.stock,
          p.fanmade ? "fanmade" : "standard",
          p.craft ? [p.craft] : [],
        ],
      );
    }
    await db.exec("set role authenticated");
    return {
      run: (question, signal) =>
        searchInventory(
          target,
          question,
          lookup,
          async (id) => {
            await db.query("select public.poster_search_allowed($1)", [id]);
          },
          signal,
        ),
      close: () => db.close(),
    };
  } catch (e) {
    await db.close();
    throw e;
  }
}
export async function environment(mode) {
  const data = dataset(mode);
  const store = await isolated(data);
  const catalogs = new Map();
  return {
    ...store,
    async search(scope, question, signal) {
      if (!catalogs.has(scope)) catalogs.set(scope, catalog(data, scope));
      return (await catalogs.get(scope)).run(question, signal);
    },
    async close() {
      await store.db.close();
      for (const c of catalogs.values()) await (await c).close();
    },
  };
}
