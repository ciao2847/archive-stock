import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchResult } from "@/lib/poster-search/contract";
import type {
  Customer,
  Order,
  Procurement,
  ProcurementLine,
  Store,
} from "./answer";

const PAGE = 1000;
type Rows<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** 逐頁讀完（PostgREST 每次最多 1000 筆）。 */
async function all<T>(query: (from: number, to: number) => Rows<T>) {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}
const one = <T>(v: T | T[] | null): T | null =>
  Array.isArray(v) ? (v[0] ?? null) : v;
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

type OrderRow = {
  id: string;
  order_no: string;
  status: string;
  payment_status: string;
  created_at: string;
  discount: number | string;
  shipping_income: number | string;
  customers: Customer | Customer[] | null;
  order_items: {
    quantity: number;
    packed_quantity: number;
    unit_price: number | string;
    products: { sku: string; name: string } | { sku: string; name: string }[] | null;
  }[];
};
type RawLine = {
  sku?: string;
  name?: string;
  craft?: string;
  quantity?: number;
  paidQuantity?: number;
};
type RawRound = { number: number; closedAt?: string; productTotals?: RawLine[] };
type RawProcurement = {
  current: RawRound & { unpaidSubmissionCount?: number; id: string };
  selected?: RawRound & { status?: string };
  history?: { id: string; number: number; closedAt: string }[];
};
const lines = (rows: RawLine[] | undefined): ProcurementLine[] =>
  (rows ?? []).map((l) => ({
    sku: l.sku ?? "",
    name: l.name ?? "",
    craft: l.craft ?? "",
    quantity: num(l.quantity),
    paidQuantity: num(l.paidQuantity),
  }));

/**
 * client 必須是登入者本人的 Supabase client（不可用 service role），
 * 由 RLS 決定能讀什麼；這裡另外把每個查詢都限定在 owner 這個庫藏。
 */
export function supabaseStore(
  client: SupabaseClient,
  owner: string,
  search: (question: string) => Promise<SearchResult>,
  signal?: AbortSignal,
): Store {
  const db = client;
  const abort = <Q extends { abortSignal: (s: AbortSignal) => Q }>(q: Q) =>
    signal ? q.abortSignal(signal) : q;
  return {
    search,
    customers: () =>
      all<Customer>((from, to) =>
        abort(
          db
            .from("customers")
            .select("id,name,nickname")
            .eq("owner_id", owner)
            .order("id")
            .range(from, to),
        ),
      ),
    async orders(filter = {}) {
      const rows = await all<OrderRow>((from, to) => {
        let q = db
          .from("orders")
          .select(
            "id,order_no,status,payment_status,created_at,discount,shipping_income,customers(id,name,nickname),order_items(quantity,packed_quantity,unit_price,products(sku,name))",
          )
          .eq("owner_id", owner)
          .is("deleted_at", null)
          .neq("status", "cancelled");
        if (filter.customerId) q = q.eq("customer_id", filter.customerId);
        if (filter.orderId) q = q.eq("id", filter.orderId);
        return abort(q.order("created_at").order("id").range(from, to));
      });
      return rows.map(
        (o): Order => ({
          id: o.id,
          orderNo: o.order_no,
          status: o.status,
          paid: o.payment_status === "paid",
          createdAt: o.created_at,
          discount: num(o.discount),
          shippingIncome: num(o.shipping_income),
          customer: one(o.customers),
          items: (o.order_items ?? []).map((i) => {
            const p = one(i.products);
            return {
              sku: p?.sku ?? "",
              name: p?.name ?? "",
              quantity: num(i.quantity),
              packed: num(i.packed_quantity),
              unitPrice: num(i.unit_price),
            };
          }),
        }),
      );
    },
    forms: () =>
      all<{ id: number; title: string }>((from, to) =>
        abort(
          db
            .from("claim_forms")
            .select("id,title")
            .eq("owner_id", owner)
            .order("id")
            .range(from, to),
        ),
      ),
    async procurement(formId) {
      const call = async (roundId: string | null) => {
        const { data, error } = await abort(
          db.rpc("get_claim_procurement", {
            p_owner_id: owner,
            p_form_id: formId,
            p_round_id: roundId,
            p_history_page: 1,
          }),
        );
        if (error) throw error;
        return data as RawProcurement;
      };
      const now = await call(null);
      const result: Procurement = {
        current: {
          id: now.current.id,
          number: now.current.number,
          unpaidSubmissionCount: num(now.current.unpaidSubmissionCount),
          lines: lines(now.current.productTotals),
        },
      };
      // 上一批：同一張表單最近一次結單，讀結單當時的快照。
      const last = now.history?.[0];
      if (last) {
        const then = await call(last.id);
        if (then.selected?.status === "closed")
          result.previous = {
            number: then.selected.number,
            closedAt: then.selected.closedAt ?? last.closedAt,
            lines: lines(then.selected.productTotals),
          };
      }
      return result;
    },
    products: () =>
      all<{ id: string; sku: string; name: string }>((from, to) =>
        abort(
          db
            .from("products")
            .select("id,sku,name")
            .eq("owner_id", owner)
            .is("merged_into_product_id", null)
            .order("id")
            .range(from, to),
        ),
      ),
    async locations(productId) {
      const { data, error } = await abort(
        db
          .from("product_location_stocks")
          .select("quantity,locations(code,cabinet,shelf,bin)")
          .eq("owner_id", owner)
          .eq("product_id", productId),
      );
      if (error) throw error;
      type Loc = { code: string; cabinet: string | null; shelf: number | null; bin: number | null };
      return ((data ?? []) as { quantity: number; locations: Loc | Loc[] | null }[])
        .map((r) => ({ quantity: num(r.quantity), loc: one(r.locations) }))
        .filter((r) => r.loc)
        .map(({ quantity, loc }) => ({ quantity, label: loc!.code }))
        .sort((a, b) => a.label.localeCompare(b.label));
    },
    async settlements(start, end) {
      const { data, error } = await abort(
        db
          .from("settlements")
          .select("settlement_no,revenue")
          .eq("owner_id", owner)
          .eq("period_start", start)
          .eq("period_end", end)
          .order("created_at"),
      );
      if (error) throw error;
      return (data ?? []).map((s) => ({
        settlementNo: String(s.settlement_no),
        revenue: num(s.revenue),
      }));
    },
  };
}
