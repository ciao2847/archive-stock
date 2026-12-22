import { getCurrentPeriod, moneySchema } from "../../src/lib/accounting.ts";
import { getTaipeiDay } from "../../src/lib/stall-sales.ts";
import type { Action, Subject } from "../contract.ts";

// Internal projections only. IDs and matching fields never become response objects.
type Entity = { id: string; label: string; aliases?: string[] };
type Product = Entity & {
  work?: string;
  character?: string;
  category: string;
  stock: number;
  unit: string;
  fanmade?: boolean;
  locations?: { name: string; stock: number }[];
};
type Order = Entity & {
  buyer?: string;
  claim_submission_id?: number;
  bundle_claim_order_id?: number;
  created?: string;
  status: "pending" | "packing" | "packed" | "shipped" | "cancelled";
  deleted?: boolean;
  due?: number;
  receipts?: number[];
  manualPaid?: boolean;
  items: {
    id: string;
    sku: string;
    qty: number;
    packed: number;
    unit?: string;
  }[];
};
export type Batch = {
  number: number | "current" | "previous";
  closedAt?: string;
  lines: {
    sku: string;
    craft: string;
    quantity: number;
    paidQuantity: number;
  }[];
};
export type Snapshot = {
  settlement?: {
    id: string;
    period_start: string;
    period_end: string;
    revenue: number;
  }[];
  customer?: Entity[];
  order?: Order[];
  work?: Entity[];
  character?: (Entity & { work: string })[];
  product?: Product[];
  procurement?: (Entity & { current: Batch; previous?: Batch })[];
};
export const requirements = {
  "finance.history": ["settlements", "revenue"],
  "customer.purchases": ["customers", "orders"],
  "customer.payments": ["customers", "orders", "payments"],
  "customer.shipping": ["customers", "orders", "packing"],
  "order.items": ["orders"],
  "order.balance": ["orders", "payments"],
  "order.packing": ["orders", "packing"],
  "orders.today": ["orders"],
  "orders.pending": ["orders", "packing", "payments"],
  "orders.unpaid": ["orders", "payments"],
  "procurement.current": ["forms", "procurement"],
  "procurement.unpaid": ["forms", "procurement"],
  "procurement.previous": ["forms", "procurement"],
  "character.products": ["characters", "works", "products"],
  "character.stock": ["characters", "works", "products"],
  "character.works": ["characters", "works", "products"],
  "work.products": ["works", "products"],
  "work.stock": ["works", "products"],
  "work.characters": ["works", "characters", "products"],
  "product.stock": ["products"],
  "product.locations": ["products", "locations"],
  "inventory.available": ["products"],
  "inventory.empty": ["products"],
  "inventory.fanmade": ["products", "origin"],
} satisfies Partial<Record<Action, string[]>>;
export type Enabled = keyof typeof requirements;
export function subjectOf(action: Enabled) {
  const domain = action.split(".")[0];
  return domain === "inventory" || domain === "orders" || domain === "finance"
    ? undefined
    : (domain as Subject);
}
export function unique<T extends { id: string }>(rows: T[]) {
  const seen = new Map<string, T>();
  for (const row of rows) {
    if (
      !row.id ||
      (seen.has(row.id) &&
        JSON.stringify(seen.get(row.id)) !== JSON.stringify(row))
    )
      throw Error("inconsistent projection");
    seen.set(row.id, row);
  }
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}
function count(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error("invalid amount");
  return n;
}
function sum(values: number[]) {
  return count(values.reduce((s, n) => s + count(n), 0));
}
function payment(o: Order) {
  if (
    o.due === undefined ||
    (!o.receipts?.length && o.manualPaid === undefined)
  )
    return;
  const due = count(o.due);
  const paid = o.receipts?.length ? sum(o.receipts) : o.manualPaid ? due : 0;
  return { due, paid, balance: Math.max(0, due - paid) };
}
export function active(db: Snapshot) {
  const rows = unique(db.order ?? []);
  const linked = new Set<string>();
  for (const o of rows) {
    if (o.claim_submission_id != null && o.bundle_claim_order_id != null)
      throw Error("ambiguous origin");
    const source =
      o.claim_submission_id != null
        ? "claim:" + o.claim_submission_id
        : o.bundle_claim_order_id != null
          ? "bundle:" + o.bundle_claim_order_id
          : undefined;
    if (!source) continue;
    if (linked.has(source)) throw Error("duplicate conversion");
    linked.add(source);
  }
  return rows.filter((o) => !o.deleted && o.status !== "cancelled");
}
export function entities(db: Snapshot, kind: Subject): Entity[] {
  if (kind === "order") return active(db);
  if (kind === "work")
    return unique(db.work ?? []).filter((w) =>
      db.product?.some((p) => p.work === w.id),
    );
  if (kind === "character")
    return unique(db.character ?? [])
      .filter(
        (c) =>
          db.work?.some((w) => w.id === c.work) &&
          db.product?.some((p) => p.character === c.id && p.work === c.work),
      )
      .map((c) => ({
        ...c,
        workTitle: db.work?.find((w) => w.id === c.work)?.label,
      }));
  return unique<Entity>(db[kind] ?? []);
}
type Report = { source: string; rows: object[]; summary: object };
export function report(
  db: Snapshot,
  a: Enabled,
  id: string | undefined,
  now: Date,
  category?: string,
): Report | undefined {
  if (a === "finance.history") {
    if (!db.settlement) return;
    const { start, end } = previousPeriod(now);
    const matches = unique(db.settlement).filter(
      (s) => s.period_start === start && s.period_end === end,
    );
    if (matches.length !== 1) return;
    return {
      source: "雙月結算快照",
      rows: [{ revenue: moneySchema.parse(matches[0].revenue) }],
      summary: { start, end, currency: "TWD", timezone: "Asia/Taipei" },
    };
  }
  if (a.startsWith("procurement.")) {
    const form = db.procurement?.find((f) => f.id === id);
    const previous = a === "procurement.previous";
    const batch = previous ? form?.previous : form?.current;
    if (!batch) return;
    const rows = batch.lines
      .map((l) => {
        const unpaid = count(count(l.quantity) - count(l.paidQuantity));
        return {
          sku: l.sku,
          craft: l.craft,
          quantity: a === "procurement.unpaid" ? unpaid : l.paidQuantity,
        };
      })
      .filter((l) => l.quantity > 0);
    return {
      source: previous ? "叫貨結單快照" : "本批訂購明細",
      rows,
      summary: {
        round: batch.number,
        closedAt: batch.closedAt,
        quantity: sum(rows.map((r) => r.quantity)),
        unit: "件",
      },
    };
  }
  if (a.startsWith("order") || a.startsWith("customer.")) {
    if (!db.order) return;
    const day = getTaipeiDay(now);
    let orders = active(db).filter(
      (o) => !id || (a.startsWith("customer.") ? o.buyer === id : o.id === id),
    );
    if (a === "orders.today") {
      if (
        orders.some(
          (o) => !o.created || !Number.isFinite(Date.parse(o.created)),
        )
      )
        return;
      orders = orders.filter(
        (o) =>
          Date.parse(o.created!) >= Date.parse(day.start) &&
          Date.parse(o.created!) < Date.parse(day.end),
      );
      return {
        source: "有效訂單",
        rows: [],
        summary: { ...day, timezone: "Asia/Taipei", orders: orders.length },
      };
    }
    if (["customer.payments", "order.balance", "orders.unpaid"].includes(a)) {
      if (orders.some((o) => !payment(o))) return;
      const rows = orders
        .map((o, i) => ({ position: i + 1, ...payment(o)! }))
        .filter((r) => a !== "orders.unpaid" || r.balance > 0);
      return {
        source: "訂單與入帳",
        rows,
        summary: {
          orders: rows.length,
          currency: "TWD",
          balance: sum(rows.map((r) => r.balance)),
          due: sum(rows.map((r) => r.due)),
          paid: sum(rows.map((r) => r.paid)),
        },
      };
    }
    if (a === "orders.pending") {
      orders = orders.filter(
        (o) => o.status === "pending" || o.status === "packing",
      );
      if (orders.some((o) => !payment(o))) return;
      orders = orders.filter((o) => payment(o)?.balance === 0);
    }
    if (orders.some((o) => !o.items.length)) return;
    if (a === "order.items" || a === "customer.purchases") {
      const rows = orders.flatMap((o, i) =>
        unique(o.items).map((l) => ({
          position: i + 1,
          sku: l.sku,
          quantity: count(l.qty),
        })),
      );
      return {
        source: "有效訂單明細",
        rows,
        summary: {
          orders: orders.length,
          quantity: sum(rows.map((r) => r.quantity)),
          unit: "件",
        },
      };
    }
    const rows = orders
      .map((o, i) => {
        const items = unique(o.items),
          quantity = sum(items.map((l) => l.qty)),
          packed = sum(items.map((l) => l.packed));
        if (items.some((l) => l.packed > l.qty)) throw Error("packing");
        return {
          position: i + 1,
          status: o.status,
          quantity,
          packed,
          remaining: quantity - packed,
          ...(a === "order.packing" && items.some((i) => i.unit)
            ? {
                breakdown: items
                  .map(
                    (i) =>
                      i.sku +
                      " 已包 " +
                      i.packed +
                      "、未包 " +
                      (i.qty - i.packed) +
                      (i.unit ?? "件"),
                  )
                  .join(" ／ "),
              }
            : {}),
        };
      })
      .filter(
        (r) =>
          a === "order.packing" ||
          (r.status !== "shipped" &&
            (a === "customer.shipping" || r.remaining > 0)),
      );
    return {
      source: a === "orders.pending" ? "已付清待包訂單" : "訂單包貨進度",
      rows,
      summary: {
        orders: rows.length,
        remaining: sum(rows.map((r) => r.remaining)),
        unit: "件",
      },
    };
  }
  if (!db.product) return;
  const products = unique(db.product);
  if (a === "product.locations") {
    const locations = products.find((p) => p.id === id)?.locations;
    if (!locations) return;
    return {
      source: "商品儲位",
      rows: locations.map((l) => ({ name: l.name, stock: count(l.stock) })),
      summary: { locations: locations.length },
    };
  }
  if (a === "character.works" || a === "work.characters") {
    if (!db.character || !db.work) return;
    const chars = unique(db.character).filter((c) =>
      products.some((p) => p.character === c.id && p.work === c.work),
    );
    const rows =
      a === "character.works"
        ? unique(db.work)
            .filter((w) => chars.some((c) => c.id === id && c.work === w.id))
            .map((w) => ({ work: w.label }))
        : chars
            .filter((c) => c.work === id)
            .map((c) => ({ character: c.label }));
    return {
      source: "已確認作品角色關聯",
      rows,
      summary: { count: rows.length },
    };
  }
  if (
    a === "inventory.fanmade" &&
    products.some((p) => p.fanmade === undefined)
  )
    return;
  const totals = new Map<string, number>();
  const rows = products
    .filter((p) => {
      if (category && p.category !== category) return false;
      if (
        a.startsWith("character.") &&
        (p.character !== id ||
          !db.character?.some((c) => c.id === id && c.work === p.work))
      )
        return false;
      if (a.startsWith("work.") && p.work !== id) return false;
      if (a === "product.stock") return p.id === id;
      if (a === "inventory.empty") return p.stock === 0;
      if (a === "inventory.fanmade" && !p.fanmade) return false;
      return a.endsWith(".products") || count(p.stock) > 0;
    })
    .map((p) => {
      totals.set(p.unit, sum([totals.get(p.unit) ?? 0, p.stock]));
      return {
        sku: p.label,
        category: p.category,
        stock: p.stock,
        unit: p.unit,
      };
    });
  return {
    source: "商品實體庫存",
    rows,
    summary: { products: rows.length, units: Object.fromEntries(totals) },
  };
}

export function previousPeriod(now: Date) {
  const { start } = getCurrentPeriod(now);
  return getCurrentPeriod(new Date(Date.parse(start + "T00:00:00+08:00") - 1));
}
