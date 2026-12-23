import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchResult } from "@/lib/poster-search/contract";
import { getPackingAddon } from "@/lib/order-source";
import type {
  Customer,
  Order,
  Procurement,
  ProcurementLine,
  SourceLine,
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
/** 同一次請求裡，同一個查詢只送一次（找對象與回答常讀同一份清單）。 */
function memo<A, T>(load: (arg: A) => Promise<T>, key: (arg: A) => string) {
  const seen = new Map<string, Promise<T>>();
  return (arg: A) => {
    const k = key(arg);
    if (!seen.has(k)) seen.set(k, load(arg));
    return seen.get(k)!;
  };
}
const one = <T>(v: T | T[] | null): T | null =>
  Array.isArray(v) ? (v[0] ?? null) : v;
const num = (v: unknown) => {
  if (
    (typeof v !== "string" && typeof v !== "number") ||
    String(v).trim() === "" ||
    !Number.isFinite(Number(v))
  )
    throw Error("Missing numeric value");
  return Number(v);
};

type CustomerRow = Customer & { owner_id: string; contact: string | null };
type ClaimRow = {
  claim_forms: { owner_id: string } | { owner_id: string }[];
  claim_submission_items: {
    quantity: number;
    unit_price: number | string;
    product_name: string | null;
    product_sku: string | null;
  }[];
  claim_submission_payments: { amount: number | string }[];
};
type BundleRow = {
  owner_id: string;
  total_amount: number | string;
  title: string | null;
  bundle_claim_order_images:
    | {
        product_name: string | null;
        sort_order: number;
        products: ProductRef | ProductRef[] | null;
      }[]
    | null;
};
type OrderRow = {
  claim_submission_id: number | null;
  bundle_claim_order_id: number | null;
  claim_submissions: ClaimRow | ClaimRow[] | null;
  bundle_claim_orders: BundleRow | BundleRow[] | null;
  id: string;
  order_no: string;
  notes: string | null;
  status: string;
  payment_status: string;
  created_at: string;
  shipped_at: string | null;
  discount: number | string;
  shipping_income: number | string;
  customers: CustomerRow | CustomerRow[] | null;
  order_items: {
    quantity: number;
    packed_quantity: number;
    unit_price: number | string;
    products:
      | { owner_id: string; sku: string; name: string }
      | { owner_id: string; sku: string; name: string }[]
      | null;
  }[];
};
// Match existing mobile numbers only within one request. Never expose contact data.
function customerProjection(owner: string) {
  const aliases = new Map<string, string>();
  return ({ id, owner_id, name, nickname, contact }: CustomerRow): Customer => {
    if (owner_id !== owner) throw Error("Customer scope mismatch");
    const mobile = contact?.trim().replace(/[ -]/g, "");
    if (!mobile || !/^09[0-9]{8}$/.test(mobile)) return { id, name, nickname };
    if (!aliases.has(mobile)) aliases.set(mobile, id);
    return { id, name, nickname, identity: aliases.get(mobile) };
  };
}
type ProductRef = { owner_id: string; sku: string; name: string };
/**
 * 喊單：每個登記品項。配單：每張商品圖算一件；已入庫的圖用入庫商品的 SKU 與名稱，
 * 未入庫的用圖上名稱，沒填名稱的歸在配單標題下。
 * 讀不到（沒有品項或沒有權限）就回空陣列，由回答列為缺明細。
 */
function sourceItems(row: OrderRow, owner: string): SourceLine[] {
  const claim = one(row.claim_submissions);
  if (row.claim_submission_id != null && claim)
    return (claim.claim_submission_items ?? [])
      .filter((i) => num(i.quantity) > 0)
      .map((i) => ({
        sku: i.product_sku?.trim() ?? "",
        name: i.product_name?.trim() ?? "",
        quantity: num(i.quantity),
        source: "喊單",
      }));
  const bundle = one(row.bundle_claim_orders);
  if (row.bundle_claim_order_id != null && bundle) {
    const images = [...(bundle.bundle_claim_order_images ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    const lines = new Map<string, SourceLine>();
    for (const image of images) {
      const product = one(image.products);
      if (product && product.owner_id !== owner)
        throw Error("Product scope mismatch");
      const sku = product?.sku?.trim() ?? "";
      const name =
        product?.name?.trim() ||
        image.product_name?.trim() ||
        bundle.title?.trim() ||
        "";
      if (!sku && !name) continue;
      const key = sku || `name:${name}`;
      const prev = lines.get(key);
      lines.set(key, {
        sku,
        name,
        quantity: (prev?.quantity ?? 0) + 1,
        source: "配單",
      });
    }
    return [...lines.values()];
  }
  return [];
}
function addonOf(notes: string | null) {
  const addon = getPackingAddon(notes);
  return addon ? { addonOf: addon } : {};
}
function sourcePayment(row: OrderRow, owner: string) {
  const claim = one(row.claim_submissions),
    bundle = one(row.bundle_claim_orders);
  if (row.claim_submission_id != null) {
    if (
      !claim ||
      one(claim.claim_forms)?.owner_id !== owner ||
      !claim?.claim_submission_items?.length ||
      !Array.isArray(claim.claim_submission_payments)
    )
      throw Error("Missing claim");
    const total = claim.claim_submission_items.reduce(
      (n, i) => n + num(i.quantity) * Math.round(num(i.unit_price) * 100),
      0,
    );
    const payments = claim.claim_submission_payments;
    const paid = payments.reduce(
      (n, p) => n + Math.round(num(p.amount) * 100),
      0,
    );
    return {
      sourceTotal: total / 100,
      ...(payments.length ? { received: paid / 100, paid: paid >= total } : {}),
    };
  }
  if (row.bundle_claim_order_id != null) {
    if (!bundle || bundle.owner_id !== owner) throw Error("Missing bundle");
    return { sourceTotal: num(bundle.total_amount) };
  }
  return {};
}
type RawLine = {
  sku?: string;
  name?: string;
  craft?: string;
  quantity?: number;
  paidQuantity?: number;
};
type RawRound = {
  id: string;
  number: number;
  closedAt?: string;
  productTotals?: RawLine[];
};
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
  const customer = customerProjection(owner);
  const abort = <Q extends { abortSignal: (s: AbortSignal) => Q }>(q: Q) =>
    signal ? q.abortSignal(signal) : q;
  const store: Store = {
    search,
    customers: async () =>
      (
        await all<CustomerRow>((from, to) =>
          abort(
            db
              .from("customers")
              .select("id,owner_id,name,nickname,contact")
              .eq("owner_id", owner)
              .order("id")
              .range(from, to),
          ),
        )
      ).map(customer),
    async orders(filter: { customerId?: string; orderId?: string } = {}) {
      const rows = await all<OrderRow>((from, to) => {
        let q = db
          .from("orders")
          .select(
            "id,order_no,notes,status,payment_status,created_at,shipped_at,discount,shipping_income,claim_submission_id,bundle_claim_order_id,claim_submissions(claim_forms(owner_id),claim_submission_items(quantity,unit_price,product_name,product_sku),claim_submission_payments(amount)),bundle_claim_orders(owner_id,total_amount,title,bundle_claim_order_images(product_name,sort_order,products!bundle_claim_order_images_received_product_id_fkey(owner_id,sku,name))),customers(id,owner_id,name,nickname,contact),order_items(quantity,packed_quantity,unit_price,products(owner_id,sku,name))",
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
          ...addonOf(o.notes),
          status: o.status,
          paid: o.payment_status === "paid",
          ...sourcePayment(o, owner),
          createdAt: o.created_at,
          shippedAt: o.shipped_at,
          discount: num(o.discount),
          shippingIncome: num(o.shipping_income),
          customer: one(o.customers) ? customer(one(o.customers)!) : null,
          ...(o.order_items?.length ? {} : { sourceItems: sourceItems(o, owner) }),
          items: (o.order_items ?? []).map((i) => {
            const p = one(i.products);
            if (p && p.owner_id !== owner)
              throw Error("Product scope mismatch");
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
      if (
        !Array.isArray(now.current.productTotals) ||
        now.selected?.id !== now.current.id ||
        now.selected.status !== "open" ||
        !Array.isArray(now.history)
      )
        throw Error("Invalid current batch");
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
        if (
          then.selected?.status !== "closed" ||
          then.current.id !== now.current.id ||
          then.history?.[0]?.id !== last.id ||
          then.selected.id !== last.id ||
          then.selected.number !== last.number ||
          then.selected.closedAt !== last.closedAt ||
          !Array.isArray(then.selected.productTotals)
        )
          throw Error("Batch changed");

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
          .select("quantity,locations(code,owner_id)")
          .eq("owner_id", owner)
          .eq("product_id", productId),
      );
      if (error) throw error;
      type Loc = { code: string; owner_id: string };
      return (
        (data ?? []) as { quantity: number; locations: Loc | Loc[] | null }[]
      )
        .map((r) => ({ quantity: num(r.quantity), loc: one(r.locations) }))
        .filter((r) => r.loc?.owner_id === owner)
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
  const once = <T>(load: () => Promise<T>) => {
    let pending: Promise<T> | undefined;
    return () => (pending ??= load());
  };
  return {
    ...store,
    customers: once(store.customers),
    forms: once(store.forms),
    products: once(store.products),
    orders: memo(store.orders, (filter = {}) =>
      JSON.stringify([filter.customerId ?? null, filter.orderId ?? null]),
    ),
  };
}
