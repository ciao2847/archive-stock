import { blockedReply, questionGuard } from "./sensitive.ts";
/**
 * 正式站庫藏助理：把一句話（或建議題、選項）變成一個回答。
 *
 * 規則版，不呼叫任何模型；客人資料只在伺服器與登入者的 Supabase（RLS）之間流動。
 * 伺服器不保存對話：上一題的對象與 action 由瀏覽器帶回，每次都重新驗證對象屬於這個庫藏。
 */
import { getCurrentPeriod } from "../accounting.ts";
import { getTaipeiDay } from "../stall-sales.ts";
import type { SearchResult } from "../poster-search/contract.ts";
import { parseQuery } from "../poster-search/parse-query.ts";
import {
  questions,
  type Action,
  type Subject,
  type Domain,
} from "./contract.ts";
import {
  excludedName,
  isCancel,
  isHdOrder,
  normalizeQuestion,
  isIdentityQuestion,
  parseQuestion,
  personWithoutBusiness,
} from "./parse-question.ts";
import { SELECTED_REFS } from "./lexicon.ts";
import { rankActions } from "./rank-actions.ts";

export type Customer = {
  id: string;
  name: string;
  nickname: string | null;
  identity?: string;
};
export type OrderLine = {
  sku: string;
  name: string;
  quantity: number;
  packed: number;
  unitPrice: number;
};
export type Order = {
  id: string;
  orderNo: string;
  /** 包貨時加購另開的訂單：訂單頁看不到這個編號，回答要帶出原訂單與包裹。 */
  addonOf?: { orderNo: string; packageNo: string };
  status: string;
  paid: boolean;
  received?: number;
  sourceTotal?: number;
  createdAt: string;
  shippedAt: string | null;
  discount: number;
  shippingIncome: number;
  customer: Customer | null;
  items: OrderLine[];
  /**
   * 訂單沒有逐項明細（order_items）時，改用來源（喊單、配單）記下的品項。
   * 只用來回答「買了什麼」；包貨、出貨仍只看 items。
   */
  sourceItems?: SourceLine[];
};
export type SourceLine = {
  sku: string;
  name: string;
  quantity: number;
  source: "喊單" | "配單";
};
export type Form = { id: number; title: string };
export type ProcurementLine = {
  sku: string;
  name: string;
  craft: string;
  quantity: number;
  paidQuantity: number;
};
export type Procurement = {
  current: {
    id: string;
    number: number;
    unpaidSubmissionCount: number;
    lines: ProcurementLine[];
  };
  previous?: { number: number; closedAt: string; lines: ProcurementLine[] };
};
export type Product = { id: string; sku: string; name: string };
export type Location = { label: string; quantity: number };
export type Settlement = { settlementNo: string; revenue: number };

/** 每個方法都必須用登入者本人的 client（RLS）並限定在同一個庫藏。 */
export type Store = {
  customers: () => Promise<Customer[]>;
  /** 有效訂單：未刪除、未取消。 */
  orders: (filter?: {
    customerId?: string;
    orderId?: string;
  }) => Promise<Order[]>;
  forms: () => Promise<Form[]>;
  procurement: (formId: number) => Promise<Procurement>;
  products: () => Promise<Product[]>;
  locations: (productId: string) => Promise<Location[]>;
  settlements: (start: string, end: string) => Promise<Settlement[]>;
  search: (question: string) => Promise<SearchResult>;
};

export type Ref = { kind: Subject; id: string; label: string };
export type Ask = {
  page?: Domain;
  offset?: number;
  unshipped?: boolean;
  question?: string;
  action?: Action;
  subject?: Pick<Ref, "kind" | "id">;
  last?: Action;
  outcome?: "ok" | "empty" | "clarify";
};
export type Reply = {
  state: "open" | "ok" | "empty" | "clarify" | "unsupported" | "search";
  action?: Action;
  message?: string;
  answer?: string;
  lines?: string[];
  more?: number;
  next?: number;
  total?: number;
  unshipped?: boolean;
  choices?: { label: string; reference: string }[];
  subject?: Ref;
  search?: SearchResult;
  source?: string;
  asOf?: string;
  suggestions: { action: Action; question: string }[];
};

/** 正式站有資料可查的 action。其餘（角色↔作品、版本、本期帳務）尚無可靠資料。 */
const DIRECT = new Set<Action>([
  "customer.purchases",
  "customer.payments",
  "customer.shipping",
  "customer.itemOrders",
  "order.items",
  "order.balance",
  "order.packing",
  "procurement.current",
  "procurement.unpaid",
  "procurement.previous",
  "product.locations",
  "orders.today",
  "orders.pending",
  "orders.unpaid",
  "orders.byItem",
  "finance.history",
]);
/** 反查要先有商品名稱，不放進「下一題」建議。 */
const NOT_SUGGESTED = new Set<Action>(["customer.itemOrders", "orders.byItem"]);
const REVERSE_HINT =
  "要查哪一款商品？請說出或貼上商品名稱（可以一次貼多項），例如「天作之合 藝術套組是哪筆訂單的？」";
/** 整庫題交給商品搜尋時的固定問法（不能帶「已」之類會被當成關鍵字的字）。 */
const SEARCH_QUESTION: Partial<Record<Action, string>> = {
  "inventory.empty": "哪些商品缺貨",
};
/** 交給既有商品搜尋（含所有品類、角色名稱與作品名稱）。 */
const SEARCH = new Set<Action>([
  "inventory.available",
  "inventory.empty",
  "inventory.fanmade",
  "product.stock",
  "work.products",
  "work.stock",
  "character.products",
  "character.stock",
]);
const UNSUPPORTED: Partial<Record<Action, string>> = {
  "character.works":
    "目前還沒有角色與作品的對應資料，可以改問「小藍有哪些商品？」。",
  "work.characters":
    "目前還沒有作品與角色的對應資料，可以改問「這部作品有哪些商品？」。",
  "product.variants": "版本查詢尚未開放，可以直接搜尋商品名稱。",
  "finance.period": "本期帳務還沒結算，請到帳務頁查看；目前只能查上期結算。",
  "finance.unsettled": "未結算訂單請到帳務頁查看；目前只能查上期結算。",
};
const KIND_LABEL: Record<Subject, string> = {
  customer: "客人",
  order: "訂單",
  procurement: "叫貨表單",
  product: "商品",
  work: "作品",
  character: "角色",
};
const STATUS: Record<string, string> = {
  pending: "待處理",
  packing: "包貨中",
  packed: "已包貨",
  shipped: "已出貨",
};
const MAX_LINES = 20;
export const NOT_UNDERSTOOD =
  "目前小助手不懂你的問題。可以試試「誰還沒付款？」、「某位客人買過哪些商品？」或「電次的商品有幾個？」";
/** 看起來在問商品：找不到時說「找不到商品」，而不是「不懂」。 */
const PRODUCT_HINT =
  /(商品|周邊|海報|鑰匙圈|吊飾|立牌|明信片|壓克力|徽章|色紙|貼紙|卡|貨|庫存|缺貨|款|sku|飯製|官方|尺寸|工藝)/i;
/** 解析器的通用反問；正式站沒有頁面選取，改成「不懂」並舉例。 */
const GENERIC_CLARIFY = /^要查哪一位客人/;

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s#＃]/g, "");
const money = (n: number) =>
  (Math.round(n * 100) / 100).toLocaleString("zh-TW") + " 元";
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" });
type Line = { sku: string; name: string; quantity: number };
/** 訂單買了什麼：逐項明細，沒有時用喊單／配單登記的品項。 */
const linesOf = (o: Order): Line[] =>
  o.items.length ? o.items : (o.sourceItems ?? []);
/** 訂單內容摘要：第一件商品名稱，多件時加「等 N 件」。 */
const contents = (o: Order) => {
  const lines = linesOf(o);
  const n = lines.reduce((a, i) => a + i.quantity, 0);
  const first = lines[0]?.name || lines[0]?.sku || "（無明細）";
  return n > 1 ? `${first} 等 ${n} 件` : first;
};
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
export const orderTotal = (o: Order) =>
  o.sourceTotal ??
  Math.round(
    (sum(o.items.map((i) => i.quantity * i.unitPrice)) +
      o.shippingIncome -
      o.discount) *
      100,
  ) / 100;
const outstanding = (o: Order) =>
  o.paid
    ? 0
    : Math.max(0, Math.round((orderTotal(o) - (o.received ?? 0)) * 100) / 100);
const customerLabel = (c: Customer | null) =>
  c ? c.nickname?.trim() || c.name : "未填寫客人";
const fullLabel = (c: Customer) =>
  c.nickname?.trim() && c.nickname.trim() !== c.name
    ? `${c.name}（${c.nickname.trim()}）`
    : c.name;
// 只用同庫中核對過的識別鍵連結重複建檔。未確認時保留獨立客人。
const identity = (c: Customer) =>
  c.identity ? JSON.stringify([norm(fullLabel(c)), c.identity]) : "id:" + c.id;
function distinct(rows: Customer[]) {
  const seen = new Set<string>();
  return rows.filter((c) => !seen.has(identity(c)) && seen.add(identity(c)));
}
function customerChoices(hits: Customer[]) {
  const labels = hits.map(fullLabel);
  return hits.slice(0, 20).map((c, i) => ({
    label:
      labels.indexOf(labels[i]) === labels.lastIndexOf(labels[i])
        ? labels[i]
        : labels[i] + " · 選項 " + (i + 1),
    reference: "customer:" + c.id,
  }));
}
const productLabel = (p: { sku: string; name: string }) =>
  [p.sku, p.name].filter(Boolean).join(" ");
const orderName = (o: Pick<Order, "orderNo" | "addonOf">) =>
  o.addonOf
    ? `${o.orderNo}（包貨追加：原訂單 ${o.addonOf.orderNo}、包裹 ${o.addonOf.packageNo}）`
    : o.orderNo;
const kindOf = (a: Action) => {
  const d = a.split(".")[0];
  return d === "inventory" || d === "orders" || d === "finance"
    ? undefined
    : (d as Subject);
};

function limit(lines: string[], offset: number) {
  const end = offset + MAX_LINES;
  return {
    lines: lines.slice(offset, end),
    total: lines.length,
    ...(lines.length > end ? { next: end } : {}),
  };
}

/** 名稱相符：先找完全相同，沒有才找包含。 */
function match<T>(rows: T[], term: string, keys: (row: T) => string[]) {
  const t = norm(term);
  if (!t) return [];
  const exact = rows.filter((r) => keys(r).some((k) => k && norm(k) === t));
  return exact.length
    ? exact
    : rows.filter((r) => keys(r).some((k) => k && norm(k).includes(t)));
}

type Found = { ref: Ref } | { reply: Omit<Reply, "suggestions"> };

/** 依名字或頁面選取找出對象；多筆時請使用者選。 */
async function resolve(
  store: Store,
  kind: Subject,
  action: Action,
  term: string | undefined,
  selected: Ask["subject"],
): Promise<Found> {
  const pick = <T>(rows: T[], toRef: (row: T) => Ref, what: string): Found => {
    if (!rows.length)
      return {
        reply: {
          state: "empty",
          action,
          answer: term
            ? `找不到名稱是「${term}」的${what}。`
            : `找不到這位${what}，請重新選擇。`,
        },
      };
    if (rows.length === 1) return { ref: toRef(rows[0]) };
    const refs = rows.slice(0, 20).map(toRef);
    return {
      reply: {
        state: "clarify",
        action,
        answer: `找到 ${rows.length} 個名稱相近的${what}，請選擇要查詢哪一個：`,
        choices: refs.map((r) => ({
          label: r.label,
          reference: `${r.kind}:${r.id}`,
        })),
      },
    };
  };
  const id = selected?.kind === kind ? selected.id : undefined;
  if (kind === "customer") {
    const rows = await store.customers();
    const hits = id
      ? rows.filter((c) => c.id === id)
      : match(rows, term ?? "", (c) => [c.name, c.nickname ?? ""]);
    const matches = distinct(hits);
    const result = pick(
      matches,
      (c) => ({ kind, id: c.id, label: fullLabel(c) }),
      "客人",
    );
    if ("reply" in result && result.reply.choices)
      result.reply.choices = customerChoices(matches);
    return result;
  }
  if (kind === "order") {
    const rows = id
      ? await store.orders({ orderId: id })
      : await store.orders();
    // 正式單號（HD-＋十碼，含 -A1）只認完全相同，不用「包含」去湊相近的單；查無時直接說查無此訂單。
    const exact = !id && term && isHdOrder(term);
    const hits = id
      ? rows
      : exact
        ? rows.filter((o) => norm(o.orderNo) === norm(term))
        : match(rows, term ?? "", (o) => [o.orderNo]);
    if (exact && !hits.length)
      return { reply: { state: "empty", action, answer: `查無此訂單：${term.toUpperCase()}。` } };
    return pick(
      hits,
      (o) => ({
        kind,
        id: o.id,
        label: `訂單 ${orderName(o)}（${customerLabel(o.customer)}）`,
      }),
      "訂單",
    );
  }
  if (kind === "procurement") {
    const rows = await store.forms();
    const hits = id
      ? rows.filter((f) => String(f.id) === id)
      : match(rows, term ?? "", (f) => [f.title]);
    return pick(
      hits,
      (f) => ({ kind, id: String(f.id), label: `「${f.title}」` }),
      "叫貨表單",
    );
  }
  if (kind === "product") {
    const rows = await store.products();
    const hits = id
      ? rows.filter((p) => p.id === id)
      : match(rows, term ?? "", (p) => [p.sku, p.name]);
    return pick(
      hits,
      (p) => ({ kind, id: p.id, label: productLabel(p) }),
      "商品",
    );
  }
  return {
    reply: {
      state: "unsupported",
      action,
      answer: UNSUPPORTED[action] ?? "這類問題尚未開放。",
    },
  };
}

const CN_MONTH: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 };
/** 問題裡說的日期區間或雙月（解析器當成上期）要真的是上期；沒說區間就是上期。 */
function rangeIsPeriod(question: string, start: string, end: string) {
  const q = normalizeQuestion(question);
  const dates = q.match(/\d{4}-\d{1,2}-\d{1,2}/g);
  const iso = (d: string) => d.replace(/-(\d)(?!\d)/g, "-0$1");
  if (dates && dates.length >= 2) return iso(dates[0]) === start && iso(dates[1]) === end;
  const m = q.match(/(?<![\d一二三四五六七八九十])(\d{1,2}|十[一二]|[一二三四五六七八九十])\s*[、和與跟至到~～-]?\s*(\d{1,2}|十[一二]|[一二三四五六七八九十])\s*月/);
  if (!m || !/(結算|結帳|營收|帳期|業績)/.test(q)) return true;
  const month = (s: string) => Number(s) || CN_MONTH[s];
  return month(m[1]) === Number(start.slice(5, 7)) && month(m[2]) === Number(end.slice(5, 7));
}

function previousPeriod(now: Date) {
  const { start } = getCurrentPeriod(now);
  return getCurrentPeriod(new Date(Date.parse(start + "T00:00:00+08:00") - 1));
}

async function report(
  store: Store,
  action: Action,
  ref: Ref | undefined,
  now: Date,
  unshipped = false,
  offset = 0,
  terms: string[] = [],
  question = "",
): Promise<Omit<Reply, "suggestions">> {
  const base = { action, asOf: now.toISOString() };
  const empty = (answer: string, source: string) => ({
    ...base,
    state: "empty" as const,
    answer,
    source,
    subject: ref,
  });
  const ok = (answer: string, lines: string[], source: string) => ({
    ...base,
    state: "ok" as const,
    answer,
    ...limit(lines, offset),
    ...(unshipped && action === "orders.pending" ? { unshipped: true } : {}),
    source,
    subject: ref,
  });

  if (action === "orders.unpaid") {
    const unpaid = (await store.orders()).filter((o) => !o.paid);
    if (!unpaid.length) return empty("目前沒有未付款的訂單。", "有效訂單");
    const groups = new Map<string, Order[]>();
    for (const o of unpaid) {
      const key = o.customer ? identity(o.customer) : "unassigned:" + o.id;
      groups.set(key, [...(groups.get(key) ?? []), o]);
    }
    const lines = [...groups.values()]
      .map((os) => ({
        who: customerLabel(os[0].customer),
        os,
        total: sum(os.map(outstanding)),
      }))
      .sort((a, b) => b.total - a.total)
      .map(
        ({ who, os, total }) =>
          `${who}：${os.length} 筆（${os.map(orderName).join("、")}），共 ${money(total)}`,
      );
    return ok(
      `目前有 ${groups.size} 位客人尚未付款，共 ${unpaid.length} 筆訂單，未付金額合計 ${money(sum(unpaid.map(outstanding)))}。`,
      lines,
      "有效訂單的付款狀態",
    );
  }
  if (action === "orders.pending") {
    if (unshipped) {
      const orders = (await store.orders()).filter(
        (o) => o.status !== "shipped",
      );
      if (!orders.length) return empty("目前沒有待出貨的訂單。", "有效訂單");
      return ok(
        `目前有 ${orders.length} 筆訂單尚未出貨。`,
        orders.map(
          (o) =>
            `${orderName(o)} · ${customerLabel(o.customer)} · ${STATUS[o.status] ?? o.status} · ${o.paid ? "已付款" : "待付款"}`,
        ),
        "有效訂單的出貨紀錄",
      );
    }
    // 與包貨頁相同：只有已付款、待處理或包貨中的訂單可以包貨。
    const rows = (await store.orders()).filter(
      (o) =>
        o.paid &&
        o.items.some((i) => i.packed < i.quantity) &&
        (o.status === "pending" || o.status === "packing"),
    );
    if (!rows.length)
      return empty("目前沒有等候包貨的已付款訂單。", "有效訂單");
    const left = (o: Order) => sum(o.items.map((i) => i.quantity - i.packed));
    return ok(
      `目前有 ${rows.length} 筆已付款訂單等候包貨，共 ${sum(rows.map(left))} 件未包。`,
      rows.map(
        (o) =>
          `${orderName(o)} · ${customerLabel(o.customer)} · ${STATUS[o.status] ?? o.status} · 未包 ${left(o)} 件`,
      ),
      "已付款訂單的包貨進度",
    );
  }
  if (action === "orders.today") {
    const day = getTaipeiDay(now);
    const n = (await store.orders()).filter(
      (o) =>
        Date.parse(o.createdAt) >= Date.parse(day.start) &&
        Date.parse(o.createdAt) < Date.parse(day.end),
    ).length;
    return ok(
      `今天（${day.date}，台北時間）有 ${n} 筆有效訂單。`,
      [],
      "有效訂單",
    );
  }
  if (action === "orders.byItem") {
    if (!terms.length) return { ...base, state: "clarify", answer: REVERSE_HINT };
    const [orders, everyone] = await Promise.all([
      store.orders(),
      store.customers(),
    ]);
    // 「除了小晴以外還有誰買」：同名的客人都排除（只比對同庫的名稱與暱稱）。
    const skip = excludedName(normalizeQuestion(question));
    const excluded = skip
      ? new Set(everyone.filter((c) => [c.name, c.nickname ?? ""].some((k) => k && norm(k) === norm(skip))).map((c) => c.id))
      : new Set<string>();
    const rows = orders.filter((o) => !o.customer || !excluded.has(o.customer.id));
    const result = byItem(rows, terms, everyone, undefined);
    if (excluded.size && result.answer) result.answer = `（不含${skip}）` + result.answer;
    return { ...base, ...result, source: "有效訂單明細" };
  }
  if (action === "finance.history") {
    const { start, end } = previousPeriod(now);
    if (question && !rangeIsPeriod(question, start, end))
      return {
        ...base,
        state: "unsupported",
        answer: `目前只能查上期（${start}～${end}）的結算；指定其他期間尚未開放。`,
      };
    const rows = await store.settlements(start, end);
    if (!rows.length)
      return empty(`上期（${start}～${end}）還沒有結算紀錄。`, "雙月結算快照");
    return ok(
      `上期（${start}～${end}）結算營收 ${money(sum(rows.map((r) => r.revenue)))}。`,
      rows.length > 1
        ? rows.map((r) => `結算單 ${r.settlementNo} · 營收 ${money(r.revenue)}`)
        : [],
      "雙月結算快照",
    );
  }
  if (!ref)
    return { ...base, state: "clarify", answer: "請先說出要查的名稱。" };

  if (action.startsWith("customer.")) {
    // 客人清單與這位客人的訂單互不相依，同時查；同一人有多個名字時才另讀全部訂單。
    const [everyone, own] = await Promise.all([
      store.customers(),
      store.orders({ customerId: ref.id }),
    ]);
    const me = everyone.find((c) => c.id === ref.id);
    const ids = new Set(
      me
        ? everyone.filter((c) => identity(c) === identity(me)).map((c) => c.id)
        : [ref.id],
    );
    const orders =
      ids.size > 1
        ? (await store.orders()).filter(
            (o) => o.customer && ids.has(o.customer.id),
          )
        : own;
    const who = ref.label;
    if (!orders.length) return empty(`${who}目前沒有有效訂單。`, "有效訂單");
    if (action === "customer.itemOrders") {
      if (!terms.length)
        return { ...base, state: "clarify", answer: REVERSE_HINT, subject: ref };
      const result = byItem(orders, terms, [], who);
      return { ...base, ...result, source: "有效訂單明細", subject: result.subject ?? ref };
    }
    if (action === "customer.purchases") {
      // 沒有逐項明細的訂單改用喊單／配單的品項；都沒有的才列為缺明細，不整題拒答。
      const lines = linesOf;
      const missing = orders.filter((o) => !lines(o).length);
      const counted = orders.filter((o) => lines(o).length);
      const items = new Map<string, Line>();
      for (const i of counted.flatMap(lines)) {
        const key = i.sku || i.name;
        const prev = items.get(key);
        items.set(key, {
          sku: i.sku,
          name: i.name,
          quantity: (prev?.quantity ?? 0) + i.quantity,
        });
      }
      const all = [...items.values()];
      const gaps = missing.map(
        (o) =>
          `${day(o.createdAt)} · ${orderName(o)} · ${money(orderTotal(o))} · 沒有商品明細`,
      );
      if (!all.length)
        return ok(
          `${who}有 ${orders.length} 筆有效訂單，但都沒有商品明細，無法列出買了什麼。可到訂單頁補上品項。`,
          gaps,
          "有效訂單明細",
        );
      const note = missing.length
        ? `另有 ${missing.length} 筆訂單沒有商品明細，未列入統計。`
        : "";
      return ok(
        `${who}買過 ${all.length} 種商品，共 ${sum(all.map((i) => i.quantity))} 件（${counted.length} 筆有效訂單）。${note}`,
        [...all.map((i) => `${productLabel(i)} × ${i.quantity}`), ...gaps],
        "有效訂單明細",
      );
    }
    if (action === "customer.payments") {
      const unpaid = orders.filter((o) => !o.paid);
      return ok(
        unpaid.length
          ? `${who}有 ${orders.length} 筆訂單，其中 ${unpaid.length} 筆尚未付款，共 ${money(sum(unpaid.map(outstanding)))}。`
          : `${who}的 ${orders.length} 筆訂單都已付款。`,
        orders.map(
          (o) =>
            `${day(o.createdAt)} · ${orderName(o)} · ${o.paid ? "已付款" : "待付款"} · ${STATUS[o.status] ?? o.status} · ${money(orderTotal(o))}${o.received && !o.paid ? " · 尚欠 " + money(outstanding(o)) : ""}`,
        ),
        "有效訂單的付款狀態",
      );
    }
    // 未出貨的排前面；已出貨的列出出貨日期，回答「什麼時候出庫的」。
    const open = orders.filter((o) => o.status !== "shipped");
    const shipped = orders
      .filter((o) => o.status === "shipped")
      .sort((a, b) => (b.shippedAt ?? "").localeCompare(a.shippedAt ?? ""));
    // 配單／喊單轉來的訂單要入庫核對後才寫入逐項明細；還沒有明細就是一件都還沒包，
    // 未包件數用來源登記的件數，並逐項列出（不能說「未包 0 件」）。
    const tracked = (o: Order) => o.items.length > 0;
    const left = (o: Order) =>
      tracked(o)
        ? sum(o.items.map((i) => i.quantity - i.packed))
        : sum(linesOf(o).map((i) => i.quantity));
    const progress = (o: Order) =>
      tracked(o) || !linesOf(o).length
        ? `未包 ${left(o)} 件`
        : `未包 ${left(o)} 件，尚未入庫`;
    const detail = (o: Order) =>
      tracked(o)
        ? contents(o)
        : linesOf(o)
            .map((i) => `${productLabel(i)} × ${i.quantity}`)
            .join(" ") || contents(o);
    return ok(
      open.length
        ? `${who}有 ${orders.length} 筆訂單：${open.length} 筆尚未出貨（共 ${sum(open.map(left))} 件未包）${shipped.length ? `，${shipped.length} 筆已出貨` : ""}。`
        : `${who}的 ${orders.length} 筆訂單都已出貨。`,
      [
        ...open.map(
          (o) =>
            `${orderName(o)} · 未出貨（${STATUS[o.status] ?? o.status}，${o.paid ? "已付款" : "待付款"}，${progress(o)}） · ${detail(o)}`,
        ),
        ...shipped.map(
          (o) =>
            `${orderName(o)} · ${o.shippedAt ? day(o.shippedAt) + " 出貨" : "已出貨（沒有記錄日期）"} · ${contents(o)}`,
        ),
      ],
      "有效訂單的出貨紀錄",
    );
  }
  if (action.startsWith("order.")) {
    const [o] = await store.orders({ orderId: ref.id });
    if (!o) return empty("這筆訂單已刪除或取消。", "有效訂單");
    const no = `訂單 ${orderName(o)}（${customerLabel(o.customer)}）`;
    if (action === "order.balance")
      return ok(
        o.paid
          ? `${no}已付款，訂單金額 ${money(orderTotal(o))}。`
          : o.received
            ? `${no}訂單金額 ${money(orderTotal(o))}，已付 ${money(o.received)}，尚欠 ${money(outstanding(o))}。`
            : `${no}尚未付款，應付 ${money(orderTotal(o))}。`,
        [],
        "訂單付款狀態",
      );
    const source = o.sourceItems ?? [];
    if (!o.items.length && action === "order.items" && source.length)
      return ok(
        `${no}有 ${source.length} 種商品，共 ${sum(source.map((i) => i.quantity))} 件（依${source[0].source}登記）。`,
        source.map((i) => `${productLabel(i)} × ${i.quantity}`),
        "訂單明細",
      );
    if (!o.items.length)
      return {
        ...base,
        state: "unsupported",
        answer: "這筆訂單尚無可核對的商品明細，請先確認配單與商品對應。",
      };
    const qty = sum(o.items.map((i) => i.quantity));
    if (action === "order.items")
      return ok(
        `${no}有 ${o.items.length} 種商品，共 ${qty} 件。`,
        o.items.map((i) => `${productLabel(i)} × ${i.quantity}`),
        "訂單明細",
      );
    const packed = sum(o.items.map((i) => i.packed));
    return ok(
      o.status === "shipped"
        ? `${no}${o.shippedAt ? "已在 " + day(o.shippedAt) + " 出貨" : "已出貨（沒有記錄日期）"}，共 ${qty} 件。`
        : `${no}目前${STATUS[o.status] ?? o.status}，已包 ${packed}／共 ${qty} 件。`,
      o.items.map(
        (i) => `${productLabel(i)} · 已包 ${i.packed}／${i.quantity}`,
      ),
      "訂單包貨進度",
    );
  }
  if (action.startsWith("procurement.")) {
    const p = await store.procurement(Number(ref.id));
    const form = ref.label;
    if (action === "procurement.previous") {
      if (!p.previous)
        return empty(`${form}還沒有已結單的上一批。`, "叫貨結單快照");
      const lines = p.previous.lines.filter((l) => l.quantity > 0);
      const closed = new Date(p.previous.closedAt).toLocaleString("zh-TW", {
        timeZone: "Asia/Taipei",
        hour12: false,
      });
      return ok(
        `${form}上一批（第 ${p.previous.number} 批，${closed} 結單）共叫 ${sum(lines.map((l) => l.quantity))} 件。`,
        lines.map(
          (l) =>
            `${productLabel(l)}${l.craft ? " · " + l.craft : ""} · ${l.quantity} 件`,
        ),
        "叫貨結單快照（不因之後的付款或改價重算）",
      );
    }
    const unpaid = action === "procurement.unpaid";
    const lines = p.current.lines
      .map((l) => ({
        ...l,
        n: unpaid ? l.quantity - l.paidQuantity : l.paidQuantity,
      }))
      .filter((l) => l.n > 0);
    const total = sum(lines.map((l) => l.n));
    return ok(
      unpaid
        ? total
          ? `${form}本批（第 ${p.current.number} 批）還有 ${total} 件尚未付清，共 ${p.current.unpaidSubmissionCount} 份訂購未付款。`
          : `${form}本批（第 ${p.current.number} 批）沒有未付清的品項。`
        : `${form}本批（第 ${p.current.number} 批）已付清、可叫貨 ${total} 件。`,
      lines.map(
        (l) =>
          `${productLabel(l)}${l.craft ? " · " + l.craft : ""} · ${l.n} 件`,
      ),
      "本批訂購明細",
    );
  }
  if (action === "product.locations") {
    const rows = await store.locations(ref.id);
    if (!rows.length)
      return empty(`${ref.label}目前沒有放在任何儲位。`, "商品儲位");
    return ok(
      `${ref.label}放在 ${rows.length} 個儲位，共 ${sum(rows.map((r) => r.quantity))} 件。`,
      rows.map((r) => `${r.label} · ${r.quantity} 件`),
      "商品儲位",
    );
  }
  return {
    ...base,
    state: "unsupported",
    answer: UNSUPPORTED[action] ?? "這類問題尚未開放。",
  };
}

const PICTOGRAPH =
  /[\p{Regional_Indicator}\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;
/** 商品比對用：與問題相同的標準化（簡體、異體字），去掉國旗與表情符號。 */
const itemKey = (s: string) => norm(normalizeQuestion(s.replace(PICTOGRAPH, " ")));
/** 名稱裡的每個詞都要出現（「異星特攻隊 浣熊款」對得到「異星特攻隊 冬季 浣熊款」）。 */
function lineMatches(line: Line, term: string) {
  const hay = itemKey(productLabel(line));
  const words = normalizeQuestion(term.replace(PICTOGRAPH, " "))
    .split(/\s+/)
    .map(norm)
    .filter(Boolean);
  return words.length > 0 && words.every((w) => hay.includes(w));
}

/**
 * 從商品反查訂單：每項商品在哪幾筆訂單、何時下單、付款與出貨狀態，以及同一筆還買了什麼。
 * who 有值時只查這位客人的訂單；沒有時查同庫全部訂單，只帶出客人顯示名稱（不帶聯絡資料）。
 * 「賴瑞的天作之合」：前半是同庫客人名稱時只查那位客人。
 */
function byItem(
  orders: Order[],
  terms: string[],
  everyone: Customer[],
  who: string | undefined,
): Pick<Reply, "state" | "answer" | "lines" | "total" | "more" | "subject"> {
  const found = terms.map((term) => {
    let rows = orders;
    let item = term;
    const cut = term.indexOf("的");
    if (!who && cut > 0) {
      const head = norm(term.slice(0, cut));
      const owners = new Set(
        everyone
          .filter((c) => [c.name, c.nickname ?? ""].some((k) => k && norm(k) === head))
          .map((c) => c.id),
      );
      if (owners.size) {
        rows = orders.filter((o) => o.customer && owners.has(o.customer.id));
        item = term.slice(cut + 1).trim() || term;
      }
    }
    const hits = rows.filter((o) => linesOf(o).some((l) => lineMatches(l, item)));
    // 用 SKU 或簡稱查（「p1」「K1」）：顯示對到的完整商品（「P1 電次海報」）。
    const shown = hits.flatMap(linesOf).filter((l) => lineMatches(l, item)).map(productLabel);
    const same = shown.length > 0 && shown.every((x) => x === shown[0]);
    const skuOnly = !/\p{Script=Han}/u.test(item);
    const label =
      same && (skuOnly || itemKey(shown[0]) === itemKey(term))
        ? shown[0].replace(PICTOGRAPH, "").trim()
        : term;
    return { term: label, hits, item };
  });
  const matched = [...new Set(found.flatMap((f) => f.hits))].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const quoted = found.map((f) => `「${f.term}」`).join("、");
  const prefix = who ? `${who}的` : "";
  if (!matched.length)
    return {
      state: "empty",
      answer: `${prefix}有效訂單裡找不到${quoted}。可以把商品名稱說得短一點，或改問「${who ? "他買過哪些商品？" : "目前有哪些商品在庫？"}」。`,
    };
  const ship = (o: Order) =>
    o.status === "shipped"
      ? o.shippedAt
        ? `已出貨（${day(o.shippedAt)}）`
        : "已出貨"
      : `訂單${STATUS[o.status] ?? o.status}、未出貨`;
  // 商品本身的包貨進度：有逐項明細才看得到；配單還沒入庫就是還沒包。
  const packed = (o: Order, item: string) => {
    if (o.status === "shipped") return "";
    const line = o.items.find((l) => lineMatches(l, item));
    if (line) return line.packed >= line.quantity ? " · 這項已包好" : ` · 這項已包 ${line.packed}／${line.quantity}`;
    return linesOf(o).length ? " · 這項尚未入庫、還沒包" : "";
  };
  const state = (o: Order) =>
    `${day(o.createdAt)} 下單 · ${o.paid ? "已付款" : "待付款"} · ${ship(o)}`;
  const lines = found.flatMap(({ term, hits, item }) =>
    hits.length
      ? hits.map(
          (o) =>
            `${term} → ${orderName(o)}${who ? "" : " · " + customerLabel(o.customer)} · ${state(o)}${packed(o, item)}`,
        )
      : [`${term} → 找不到含這項商品的有效訂單`],
  );
  // 「跟哪個一起買的」：同一筆訂單的其他商品。
  for (const o of matched) {
    const others = linesOf(o).filter(
      (l) => !found.some((f) => f.hits.includes(o) && lineMatches(l, f.item)),
    );
    if (others.length)
      lines.push(
        `${orderName(o)} 同一筆還有：${others.map((l) => `${productLabel(l)} × ${l.quantity}`).join("、")}`,
      );
  }
  const missing = found.filter((f) => !f.hits.length).length;
  const note = missing ? `另有 ${missing} 項找不到。` : "";
  const many = found.some((f) => f.hits.length > 1);
  const answer =
    matched.length === 1
      ? `${prefix}${terms.length > 1 && !missing ? `這 ${terms.length} 項商品都` : "這項商品"}在訂單 ${orderName(matched[0])}${who ? "" : `（${customerLabel(matched[0].customer)}）`}：${state(matched[0])}。${note}`
      : `${prefix}有 ${matched.length} 筆訂單含${quoted}${many ? "（同一項出現在多筆訂單時全部列出）" : ""}。${note}`;
  // 只對到一筆訂單：之後說「那張單付了沒」就是這一筆。
  const only = matched.length === 1 ? matched[0] : undefined;
  return {
    state: "ok",
    answer,
    ...(only
      ? { subject: { kind: "order" as const, id: only.id, label: `訂單 ${orderName(only)}（${customerLabel(only.customer)}）` } }
      : {}),
    lines: lines.slice(0, MAX_LINES),
    total: lines.length,
    ...(lines.length > MAX_LINES ? { more: lines.length - MAX_LINES } : {}),
  };
}

/**
 * 交給商品搜尋的文字：先做與助理相同的簡體、錯字轉換（「电次海报」「線貨」），
 * 再拿掉貼上清單的數量（「× 3」）與「這個」之類的指代。
 */
function searchText(question: string) {
  return normalizeQuestion(question)
    .replace(/[×x✕*]\s*\d+/g, " ")
    .replace(/[這那]個(?=\s|還|有|是|放|剩|在|呢|$)/g, " ")
    // 商品搜尋認得「還有幾個」，不認得「剩幾個」。
    .replace(/(還)?剩(下)?(幾|多少)(個|件)/g, "還有$3$4")
    // 問單一商品「還有庫存嗎」與「還有現貨嗎」同一件事：不能變成只列有庫存的篩選（缺貨的就查無），
    // 「有沒有庫存」也不能變成缺貨篩選。列清單的「有庫存的有哪些」不改。
    .replace(STOCK_ASK, (m) => (/(哪些|哪幾|有什麼|列出|清單)/.test(question) ? m : "還有現貨嗎"))
    .replace(/\s+/g, " ")
    .trim();
}

const STOCK_ASK =
  /(還有沒有|有沒有|還有|有)\s*(庫存|存貨)(嗎|呢|嘛)?$|(庫存|存貨)\s*(還有|有沒有|還有沒有)?(嗎|呢)$/u;

/**
 * 商品搜尋的關鍵字是整段比對，「小丑九章套組」對不到「小丑 九章套組」（名稱有空格，
 * 或「小丑」在作品名、「九章套組」在商品名）。查無時改用帶空格的寫法再查，結果與使用者
 * 自己打空格相同：
 * 1. 商品名稱去掉空格後含這個關鍵字：換成名稱原本的寫法；
 * 2. 再把沒空格的關鍵字切成兩段（每段至少兩個字）分別比對。
 * 有好幾種寫法都查得到時取商品最少（最精確）的那個。
 */
const MAX_RETRIES = 16;
async function searchProducts(store: Store, text: string): Promise<SearchResult> {
  const first = await store.search(text);
  if (first.state !== "no_results") return first;
  const parsed = parseQuery(text);
  if (parsed.state !== "ready") return first;
  const fold = (s: string) => s.normalize("NFKC").toLowerCase();
  const lower = fold(text);
  const swap = (k: string, by: string) => {
    const at = lower.indexOf(fold(k));
    return at < 0 || lower.length !== text.length ? undefined : text.slice(0, at) + by + text.slice(at + k.length);
  };
  const names = (await store.products()).map((p) => fold(p.name));
  const retries: string[] = [];
  for (const k of parsed.keywords) {
    const chars = [...fold(k).replace(/\s+/g, "")];
    if (chars.length < 3) continue;
    const spaced = new RegExp(chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "u");
    const spans = new Set(names.map((n) => n.match(spaced)?.[0]).filter((m): m is string => !!m && m !== fold(k)));
    const splits =
      chars.length >= 4 && chars.length <= 12 && /\p{Script=Han}/u.test(k)
        ? chars.slice(2, -1).map((_, i) => `${chars.slice(0, i + 2).join("")} ${chars.slice(i + 2).join("")}`).filter((v) => !/ .$/.test(v))
        : [];
    for (const by of [...spans, ...splits]) {
      const t = swap(k, by);
      if (t && !retries.includes(t)) retries.push(t);
    }
  }
  const found = (await Promise.all(retries.slice(0, MAX_RETRIES).map((t) => store.search(t)))).filter(
    (r): r is Extract<SearchResult, { totalProducts: number }> => r.state === "ok",
  );
  if (!found.length) return first;
  return found.reduce((best, r) => (r.totalProducts < best.totalProducts ? r : best));
}

/** 商品搜尋只找到一款：設成目前的商品，接著問「誰買過這個」「放哪」就是這一款。 */
async function onlyProduct(store: Store, search: SearchResult): Promise<Ref | undefined> {
  if (search.state !== "ok" || search.sources.length !== 1 || !search.sources[0].sku) return undefined;
  const sku = norm(search.sources[0].sku);
  const hit = (await store.products()).filter((p) => norm(p.sku) === sku);
  return hit.length === 1 ? { kind: "product", id: hit[0].id, label: productLabel(hit[0]) } : undefined;
}

/**
 * 列出買家之後問「其中賴瑞那筆包好了嗎」：在目前商品的訂單裡找那位客人的那一筆，
 * 再照問法回答那筆訂單（包貨、付款或明細）。找不到或有好幾筆時回 undefined，照一般流程。
 */
async function fromBuyerList(store: Store, ask: Ask, now: Date): Promise<Omit<Reply, "suggestions"> | undefined> {
  const kind = ask.subject?.kind;
  if (!ask.question || (kind !== "product" && kind !== "order") || ask.last !== "orders.byItem") return;
  const q = normalizeQuestion(ask.question);
  const m = q.match(/^(其中|裡面|當中|那)?\s*(.{1,12}?)\s*(的)?(那筆|那張單?|那單|這筆)/);
  if (!m) return;
  const who = norm(m[2]);
  const everyone = await store.customers();
  const owners = new Set(
    everyone.filter((c) => [c.name, c.nickname ?? ""].some((k) => k && norm(k) === who)).map((c) => c.id),
  );
  if (!owners.size) return;
  let hits: Order[];
  if (kind === "order") {
    // 買家只有一筆時上一題已把那筆訂單設成對象：確認是這位客人的單即可。
    hits = (await store.orders({ orderId: ask.subject!.id })).filter((o) => o.customer && owners.has(o.customer.id));
  } else {
    const product = (await store.products()).find((p) => p.id === ask.subject!.id);
    if (!product) return;
    const term = product.sku || product.name;
    hits = (await store.orders()).filter(
      (o) => o.customer && owners.has(o.customer.id) && linesOf(o).some((l) => lineMatches(l, term)),
    );
  }
  if (hits.length !== 1) return;
  const plan = parseQuestion(q.replace(m[0], "這筆"), { page: "order", selected: ["order"] });
  const action: Action = plan.state === "ready" && plan.action.startsWith("order.") ? plan.action : "order.items";
  const o = hits[0];
  return report(store, action, { kind: "order", id: o.id, label: `訂單 ${orderName(o)}（${customerLabel(o.customer)}）` }, now);
}

/**
 * 對象是一筆訂單時，「他／她還有哪些沒寄」的「他」指這筆單的客人，不是訂單本身。
 * 問題同時指「這筆／那張單」時仍以訂單為準。
 */
async function ownerOfOrder(store: Store, ask: Ask): Promise<Ask> {
  if (ask.subject?.kind !== "order" || !ask.question) return ask;
  const q = normalizeQuestion(ask.question);
  const refers = (kind: string) => SELECTED_REFS.some(([re, k]) => k === kind && re.test(q));
  if (!refers("customer") || refers("order")) return ask;
  const [o] = await store.orders({ orderId: ask.subject.id });
  if (!o?.customer) return ask;
  return { ...ask, subject: { kind: "customer", id: o.customer.id } };
}

/** 依目前對象、上一題與權限，排出三個下一題。 */
export function suggest(
  subject: Ref | Ask["subject"] | undefined,
  last?: Action,
  outcome?: Reply["state"],
  page: Domain = "inventory",
) {
  const candidates = [
    ...DIRECT,
    "inventory.available",
    "inventory.empty",
    "inventory.fanmade",
  ]
    .map((a) => a as Action)
    .filter((a) => {
      const kind = kindOf(a);
      return !kind || kind === subject?.kind;
    })
    .filter((a) => a !== last && !NOT_SUGGESTED.has(a));
  const ranked = rankActions(
    {
      page: subject?.kind ?? page,
      selected: subject ? [subject.kind] : [],
      last,
      outcome:
        outcome === "ok" || outcome === "empty" || outcome === "clarify"
          ? outcome
          : undefined,
    },
    candidates,
  );
  return ranked
    .slice(0, 3)
    .map((action) => ({ action, question: questions[action] }));
}

/**
 * 問題裡出現某位客人的名稱或暱稱（「幫我撈取賴瑞總歷史訂單」「賴瑞」），
 * 就查這位客人；看得出面向就用那個面向，否則列出他的全部訂單。
 */
async function aboutCustomer(
  store: Store,
  question: string,
  now: Date,
): Promise<Omit<Reply, "suggestions"> | undefined> {
  const q = norm(question);
  const keys = (c: Customer) =>
    [c.name, c.nickname ?? ""]
      .map(norm)
      .filter((k) => k.length >= 2 && q.includes(k));
  const found = (await store.customers()).filter((c) => keys(c).length);
  // 「mikee」同時含 mike 與 mikee：只留最長的那個名字。
  const longest = Math.max(
    0,
    ...found.flatMap((c) => keys(c).map((k) => k.length)),
  );
  const hits = distinct(
    found.filter((c) => keys(c).some((k) => k.length === longest)),
  );
  if (!hits.length) return;
  const plan = parseQuestion(question, {
    page: "customer",
    selected: ["customer"],
  });
  const action: Action =
    plan.state === "ready" && plan.action.startsWith("customer.")
      ? plan.action
      : "customer.payments";
  if (hits.length > 1)
    return {
      state: "clarify",
      action,
      answer: `找到 ${hits.length} 位名稱相近的客人，請選擇要查詢哪一位：`,
      choices: customerChoices(hits),
    };
  const ref: Ref = {
    kind: "customer",
    id: hits[0].id,
    label: fullLabel(hits[0]),
  };
  return report(store, action, ref, now);
}

export async function answer(
  store: Store,
  ask: Ask,
  { now = new Date() }: { now?: Date } = {},
): Promise<Reply> {
  if (ask.question && (questionGuard(ask.question) || personWithoutBusiness(ask.question))) return blockedReply();
  ask = await ownerOfOrder(store, ask);
  // 回答下方不另列資料來源與查詢時間（使用者要求精簡）。
  // 沒有帶出新對象的回答（尚未開放、需要釐清、找不到…）保留目前的客人、訂單或商品；
  // 只有說出新名字或取消時才換掉：說了新名字卻找不到，也不能退回舊的對象。
  // 標籤只給畫面用，瀏覽器只留 kind 與 id。
  let keep =
    ask.subject && !(ask.question && isCancel(ask.question))
      ? { ...ask.subject, label: "" }
      : undefined;
  const finish = (reply: Omit<Reply, "suggestions">): Reply => {
    const r = { ...reply, source: undefined, asOf: undefined };
    const subject = r.subject ?? (r.state === "open" ? undefined : keep);
    return {
      ...r,
      subject,
      suggestions: suggest(
        subject,
        r.action ?? ask.last,
        r.state,
        ask.page,
      ),
    };
  };
  if (!ask.question && !ask.action) return finish({ state: "open" });
  const picked = await fromBuyerList(store, ask, now);
  if (picked) return finish(picked);

  const plan = ask.action
    ? {
        state: "ready" as const,
        action: ask.action,
        subject: kindOf(ask.action) ? ("selected" as const) : ("none" as const),
        terms: [],
      }
    : parseQuestion(ask.question!, {
        page: ask.subject?.kind ?? "inventory",
        selected: ask.subject ? [ask.subject.kind] : [],
        last: ask.last,
        outcome: ask.outcome,
      });

  if (plan.state === "ready" && plan.subject === "explicit") keep = undefined;

  if (plan.state === "delegate_inventory") {
    const search = await searchProducts(store, searchText(ask.question!));
    if (search.state !== "no_results" || PRODUCT_HINT.test(ask.question!))
      return finish({ state: "search", search, subject: await onlyProduct(store, search) });
    const customer = await aboutCustomer(store, ask.question!, now);
    if (customer) return finish(customer);
    return finish({ state: "unsupported", answer: NOT_UNDERSTOOD });
  }
  if (
    plan.state === "clarify" &&
    ask.question &&
    !isIdentityQuestion(ask.question) &&
    !/取消|停止|算了/.test(ask.question)
  ) {
    const customer = await aboutCustomer(store, ask.question, now);
    if (customer) return finish(customer);
    if (GENERIC_CLARIFY.test(plan.message))
      return finish({ state: "unsupported", answer: NOT_UNDERSTOOD });
  }
  if (plan.state !== "ready")
    return finish({ state: plan.state, answer: plan.message });

  const { action } = plan;
  if (
    action === "product.stock" &&
    plan.subject === "selected" &&
    ask.subject?.kind === "product"
  ) {
    const item = (await store.products()).find((p) => p.id === ask.subject!.id);
    if (!item?.sku)
      return finish({ state: "clarify", answer: "請重新選擇有 SKU 的商品。" });
    return finish({
      state: "search",
      action,
      search: await store.search(item.sku),
      subject: { kind: "product", id: item.id, label: productLabel(item) },
    });
  }
  if (SEARCH.has(action)) {
    // 整庫的現貨、缺貨、飯製題沒帶名字或品類時用固定問法，口語（「哪些東西沒貨了」）不當成關鍵字。
    const search = await searchProducts(
      store,
      ask.question && (plan.terms.length || !action.startsWith("inventory."))
        ? searchText(ask.question)
        : (SEARCH_QUESTION[action] ?? questions[action])!,
    );
    return finish({
      state: "search",
      action,
      search,
      subject: action === "product.stock" ? await onlyProduct(store, search) : undefined,
    });
  }
  if (!DIRECT.has(action))
    return finish({
      state: "unsupported",
      action,
      answer: UNSUPPORTED[action] ?? "這類問題尚未開放。",
    });

  const kind = kindOf(action);
  let ref: Ref | undefined;
  if (kind) {
    if (plan.subject === "selected" && ask.subject?.kind !== kind)
      return finish({
        state: "clarify",
        action,
        answer: `請先說出要查的${KIND_LABEL[kind]}名稱。`,
      });
    const found = await resolve(
      store,
      kind,
      action,
      plan.subject === "explicit" ? plan.terms[0] : undefined,
      plan.subject === "selected" ? ask.subject : undefined,
    );
    if ("reply" in found) {
      // 「賴瑞總歷史」之類多抓了字的名字：改用問題裡出現的客人名稱再找一次。
      if (
        kind === "customer" &&
        found.reply.state === "empty" &&
        ask.question
      ) {
        const customer = await aboutCustomer(store, ask.question, now);
        if (customer) return finish(customer);
      }
      return finish(found.reply);
    }
    ref = found.ref;
  }
  // 反查只帶商品名稱；「這款誰買的」用頁面選取的商品（同庫才找得到）。
  let terms =
    action === "customer.itemOrders" || action === "orders.byItem"
      ? plan.terms
      : [];
  if (action === "orders.byItem" && !terms.length && ask.subject?.kind === "product") {
    const item = (await store.products()).find((p) => p.id === ask.subject!.id);
    if (item) terms = [item.sku || item.name];
  }
  return finish(
    await report(
      store,
      action,
      ref,
      now,
      ask.unshipped === true ||
        /寄|出貨|出库|出庫|發貨|发货|出货|配送/.test(ask.question ?? ""),
      ask.offset,
      terms,
      ask.question,
    ),
  );
}
