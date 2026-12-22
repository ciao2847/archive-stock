// Virtual records only. These projections are intentionally separate from Supabase.
import { PGlite } from "@electric-sql/pglite";
import sample from "../sample.json" with { type: "json" };
import { requirements, unique, previousPeriod } from "./report.ts";

export async function isolated(data = sample) {
  const db = new PGlite();
  await db.exec(`
 create role m6_reader;
 create table access_list(actor text, inventory text, grants text[], primary key(actor,inventory));
 create table records(inventory text, kind text, body jsonb);
 alter table access_list enable row level security;
 alter table records enable row level security;
 create policy self on access_list for select to m6_reader using(actor=current_setting('m6.actor',true));
 create policy member on records for select to m6_reader using(
 inventory=current_setting('m6.inventory',true) and exists(select from access_list a where a.inventory=records.inventory and
 case records.kind when 'order' then 'orders' when 'history' then 'procurement' when 'customer' then 'customers'
 when 'product' then 'products' when 'character' then 'characters' when 'work' then 'works'
 when 'settlement' then 'revenue' end=any(a.grants)));
 grant select on records,access_list to m6_reader;
 `);
  const all = [...new Set(Object.values(requirements).flat())];
  for (const [actor, inventory, grants] of [
    ["staff", "A", all.filter((x) => !["revenue", "settlements"].includes(x))],
    ["employee", "A", all],
    ["employee", "B", all],
    ["viewer", "A", ["products"]],
  ]) {
    await db.query("insert into access_list values($1,$2,$3)", [
      actor,
      inventory,
      grants,
    ]);
  }
  for (const scope of ["A", "B"]) {
    const local = (rows) => rows.filter((r) => r.scope === scope);
    const products = local(data.products);
    for (const [kind, rows] of Object.entries({
      settlement: local(data.settlements ?? []).map(
        ({ id, period_start, period_end, revenue }) => ({
          id,
          period_start,
          period_end,
          revenue,
        }),
      ),
      customer: local(data.customers).map((c) => ({
        id: c.id,
        label: c.display,
      })),
      product: products.map((p) => ({
        id: p.id,
        label: p.sku ?? p.id,
        work: p.work,
        character: p.character,
        stock: p.stock,
        category: p.category,
        unit: p.unit,
        fanmade: p.fanmade,
        locations: p.locations,
      })),
      work: data.works
        .filter((w) => products.some((p) => p.work === w.id))
        .map((w) => ({ id: w.id, label: w.title, aliases: w.aliases })),
      character: data.characters
        .filter((c) =>
          products.some((p) => p.character === c.id && p.work === c.work),
        )
        .map((c) => ({ id: c.id, label: c.name, work: c.work })),
      order: local(data.orders).map((o) => ({
        id: o.id,
        label: o.id,
        buyer: o.buyer,
        claim_submission_id: o.claim_submission_id,
        bundle_claim_order_id: o.bundle_claim_order_id,
        form: o.form,
        round: o.round,
        status: o.status,
        deleted: o.deleted,
        due: o.due,
        receipts: o.receipts ?? (o.paid == null ? [] : [o.paid]),
        manualPaid: o.manualPaid,
        created: o.created,
        items: o.items ?? [
          { id: o.id + "-1", sku: o.product, qty: o.qty, packed: o.packed },
        ],
      })),
      history: local(data.closedSnapshots).map((h) => ({
        form: h.form,
        round: h.round,
        closedAt: h.closedAt,
        sku: h.skuAtClose,
        quantity: h.qty,
        craft: h.craft ?? "",
      })),
    })) {
      await db.query(
        "insert into records select $1,$2,value from jsonb_array_elements($3::jsonb)",
        [scope, kind, JSON.stringify(rows)],
      );
    }
  }
  function reader(identity) {
    async function scoped(user, scope, fn) {
      return db.transaction(async (tx) => {
        await tx.exec("set local role m6_reader");
        await tx.query(
          "select set_config('m6.actor',$1,true),set_config('m6.inventory',$2,true)",
          [user, scope],
        );
        return fn(tx);
      });
    }
    return {
      async authorize(now) {
        const { user, scope, session } = identity();
        if (!user || !session) return 401;
        return scoped(user, scope, async (tx) => {
          const row = (
            await tx.query(
              "select grants,xmin::text revision from access_list where inventory=$1",
              [scope],
            )
          ).rows[0];
          if (!row) return 403;
          const verified = Object.keys(requirements).filter(
            (a) =>
              ![
                "finance.history",
                "orders.today",
                "inventory.fanmade",
                "product.locations",
              ].includes(a),
          );
          if (
            data.orders.some((o) => o.scope === scope) &&
            data.orders.filter((o) => o.scope === scope).every((o) => o.created)
          )
            verified.push("orders.today");
          if (
            row.grants.includes("revenue") &&
            row.grants.includes("settlements")
          ) {
            const { start, end } = previousPeriod(now);
            const snapshots = await tx.query(
              "select 1 from records where inventory=$1 and kind='settlement' and body->>'period_start'=$2 and body->>'period_end'=$3 limit 2",
              [scope, start, end],
            );
            if (snapshots.rows.length === 1) verified.push("finance.history");
          }
          const products = data.products.filter((p) => p.scope === scope);
          if (
            products.length &&
            products.every((p) => typeof p.fanmade === "boolean")
          )
            verified.push("inventory.fanmade");
          if (
            products.length &&
            products.some((p) => Array.isArray(p.locations))
          )
            verified.push("product.locations");
          return {
            user,
            scope,
            session,
            role: user === "employee" ? "admin" : "staff",
            verified,
            ...row,
          };
        });
      },
      async read({ user, scope }, action) {
        const need = requirements[action];
        return scoped(user, scope, async (tx) => {
          const kinds = [];
          for (const [grant, kind] of Object.entries({
            settlements: "settlement",
            products: "product",
            works: "work",
            characters: "character",
            customers: "customer",
            orders: "order",
          }))
            if (need.includes(grant)) kinds.push(kind);
          if (need.includes("procurement")) kinds.push("order", "history");
          const result = await tx.query(
            `select kind,jsonb_agg(case
 when kind='order' then body - $3::text[]
 when kind='product' then body - $4::text[]
 else body end) rows from records where inventory=$1 and kind=any($2::text[]) group by kind`,
            [
              scope,
              kinds,
              [
                ...(!need.includes("payments") && !need.includes("procurement")
                  ? ["due", "receipts", "manualPaid"]
                  : []),
                ...(!need.includes("customers") ? ["buyer"] : []),
              ],
              [
                ...(!need.includes("origin") ? ["fanmade"] : []),
                ...(!need.includes("locations") ? ["locations"] : []),
              ],
            ],
          );
          const out = Object.fromEntries(kinds.map((k) => [k, []]));
          for (const r of result.rows) out[r.kind] = r.rows;
          if (!need.includes("procurement")) return out;
          return { procurement: forms(out.order, out.history) };
        });
      },
    };
  }
  return { db, reader };
}

// Only the fixture has one current and one previous round per form.
function forms(orders, history) {
  const valid = unique(orders).filter(
    (o) => o.status !== "cancelled" && !o.deleted && o.round === "current",
  );
  return [
    ...new Set(
      [...orders.filter((o) => o.form != null), ...history].map((o) => o.form),
    ),
  ].map((id) => {
    const lines = new Map();
    for (const o of valid.filter((o) => o.form === id)) {
      if (
        !Number.isSafeInteger(o.due) ||
        (!o.receipts.length && o.manualPaid === undefined)
      )
        throw Error("missing payment");
      const full = o.receipts.length
        ? o.receipts.reduce((s, n) => s + n, 0) >= o.due
        : o.manualPaid;
      for (const i of unique(o.items)) {
        const row = lines.get(i.sku) ?? {
          sku: i.sku,
          craft: "",
          quantity: 0,
          paidQuantity: 0,
        };
        row.quantity += i.qty;
        if (full) row.paidQuantity += i.qty;
        lines.set(i.sku, row);
      }
    }
    const previous = history.filter(
      (h) => h.form === id && h.round === "previous",
    );
    return {
      id,
      label: id,
      current: { number: "current", lines: [...lines.values()] },
      previous: previous.length
        ? {
            number: "previous",
            closedAt: previous[0].closedAt,
            lines: previous.map((h) => ({ ...h, paidQuantity: h.quantity })),
          }
        : undefined,
    };
  });
}
