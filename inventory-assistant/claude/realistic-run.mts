// Antigravity 真實情境題庫（qa/realistic-question-bank.json）自評用重跑器：試料直接接正式版 answer()，
// 多輪脈絡走正式的 productionExchange。單號是正式格式（HD-＋十碼英數，加購 -A1）。
// 用法：node --experimental-strip-types inventory-assistant/claude/realistic-run.mts [--bank=qa/xxx.json|/abs/path.json] [--fail] [--gate] [--write-baseline] [--json=out.json]
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { answer, type Order, type Store, type Reply } from "../../src/lib/inventory-assistant/answer.ts";
import { searchInventory } from "../../src/lib/poster-search/service.ts";
import { productionExchange } from "../../src/components/assistant/production-exchange.ts";

type Fixture = {
  customers: { id: string; name: string; nickname: string | null; identity?: string }[];
  products: {
    id: string;
    sku: string;
    name: string;
    category: string;
    stock: number;
    origin: "fanmade" | "official" | "unknown";
    crafts: string[];
    work?: string;
    locations: { label: string; quantity: number }[];
  }[];
  orders: {
    orderNo: string;
    customer: string;
    paid: boolean;
    received?: number;
    sourceTotal?: number;
    status: string;
    addonOf?: { orderNo: string; packageNo: string };
    items: { sku: string; name: string; quantity: number; packed: number; unitPrice: number }[];
  }[];
  forms: { id: number; title: string; currentPaidQty: number; currentUnpaidQty: number; previousQty: number | null }[];
};
type Case = { id: string; category: string; input: { question: string; context?: Record<string, unknown> }; expected_intent: string };
type Scenario = { id: string; turns: { turn: number; input: string; expected_intent: string }[] };

const bankArg = process.argv.find((a) => a.startsWith("--bank="))?.slice(7) ?? "qa/realistic-question-bank.json";
export const BANK = bankArg;
// 相對路徑以 inventory-assistant/ 為準；每日盲測的題目檔是絕對路徑。
const bankUrl = bankArg.startsWith("/") ? pathToFileURL(bankArg) : new URL("../" + bankArg, import.meta.url);
const bank = JSON.parse(readFileSync(bankUrl, "utf8")) as {
  fixtureSummary: Fixture;
  cases: Case[];
  context_scenarios: Scenario[];
};
const fx = bank.fixtureSummary;
const now = new Date("2026-12-22T06:00:00Z");

// 試料沒寫的欄位照題庫的說明補上：林小晴 c1、小晴 c2、阿明 c3/c4（HD-5E6F7A8B9C 是 c4 的重複建檔）。
const FIRST = "HD-1A2B3C4D5E";
const DUPLICATE = "HD-5E6F7A8B9C";
const customerOf: Record<string, string> = {
  [FIRST]: "c1",
  "HD-2B3C4D5E6F": "c1",
  "HD-3C4D5E6F7A": "c3",
  "HD-4D5E6F7A8B": "c2",
  [DUPLICATE]: "c4",
};
const byName = (name: string) => fx.customers.find((c) => c.name === name)!;
const orders: Order[] = fx.orders.map((o, i) => ({
  id: "o" + (i + 1),
  orderNo: o.orderNo,
  ...(o.addonOf ? { addonOf: o.addonOf } : {}),
  status: o.status,
  paid: o.paid,
  received: o.received,
  sourceTotal: o.sourceTotal,
  createdAt: o.orderNo === DUPLICATE ? "2026-12-20T02:00:00Z" : "2026-12-22T02:00:00Z",
  shippedAt: o.status === "shipped" ? "2026-12-21T03:00:00Z" : null,
  discount: o.orderNo === FIRST ? 50 : 0,
  shippingIncome: o.orderNo === FIRST ? 60 : 0,
  customer: fx.customers.find((c) => c.id === customerOf[o.orderNo]) ?? byName(o.customer),
  items: o.items,
}));

const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s/g, "");
/** 與正式站 private.poster_norm 相同：不拿掉空格（「小丑九章套組」對不到「小丑 九章套組」）。 */
const posterNorm = (s: string) => s.normalize("NFKC").toLowerCase();
/** search_poster_inventory 的記憶體版：關鍵字都要整段出現在名稱、SKU 或品類。 */
async function lookup(params: { keywords: string[]; filters: Record<string, string | undefined>; intent: string }) {
  const rows = fx.products.filter((p) => {
    // 正式站另比對作品名（works.title_*），各欄位之間以換行分開。
    const hay = posterNorm([p.name, p.sku, p.category, p.work ?? "", ...p.crafts].join("\n"));
    if (!params.keywords.every((k) => hay.includes(posterNorm(k)))) return false;
    const f = params.filters;
    if (f.originType && p.origin !== f.originType) return false;
    if (f.sku && norm(p.sku) !== norm(f.sku)) return false;
    if (f.stockStatus === "in_stock" && p.stock <= 0) return false;
    if (f.stockStatus === "out_of_stock" && p.stock > 0) return false;
    if (f.craft && !p.crafts.includes(f.craft)) return false;
    return true;
  });
  return {
    totalProducts: rows.length,
    totalStock: rows.reduce((a, p) => a + p.stock, 0),
    hasOfficialEvidence: false,
    hasGenreLabels: false,
    groups: null,
    crafts: [...new Set(rows.flatMap((p) => p.crafts))],
    missingCraftProducts: 0,
    cards: rows.slice(0, 20).map((p) => ({ title: p.name, sku: p.sku, text: p.name, stock: p.stock, category: p.category })),
  };
}
const INVENTORY = "00000000-0000-4000-8000-000000000001";
export const store: Store = {
  customers: async () => fx.customers,
  orders: async (f = {}) =>
    orders.filter((o) => (!f.customerId || o.customer?.id === f.customerId) && (!f.orderId || o.id === f.orderId)),
  forms: async () => fx.forms.map(({ id, title }) => ({ id, title })),
  procurement: async (id) => {
    const form = fx.forms.find((f) => f.id === id)!;
    const line = (q: number, paid: number) => ({ sku: "P1", name: "電次海報", craft: "亮膜", quantity: q, paidQuantity: paid });
    return {
      current: {
        id: "r" + id,
        number: 2,
        unpaidSubmissionCount: 1,
        lines: [line(form.currentPaidQty + form.currentUnpaidQty, form.currentPaidQty)],
      },
      ...(form.previousQty ? { previous: { number: 1, closedAt: "2026-12-01T04:00:00Z", lines: [line(form.previousQty, form.previousQty)] } } : {}),
    };
  },
  products: async () => fx.products.map(({ id, sku, name }) => ({ id, sku, name })),
  locations: async (id) => fx.products.find((p) => p.id === id)?.locations ?? [],
  settlements: async (start) => (start === "2026-09-01" ? [{ settlementNo: "S1", revenue: 4200 }] : []),
  search: (q) => searchInventory(INVENTORY, q, lookup as never, async () => {}),
};

/** 預期意圖是否成立。只看狀態與 action（回答內容另由 Antigravity 依要點判讀）。 */
export function judge(expect: string, r: Reply): boolean {
  const e = expect.trim();
  const searchOk = r.state === "search" && r.search?.state === "ok";
  if (/\/ search$/.test(e)) {
    const action = e.split(" / ")[0];
    return searchOk || (r.action === action && r.state === "ok");
  }
  if (/^unsupported|\(unsupported/.test(e)) return r.state === "unsupported";
  if (/^clarify/.test(e)) return r.state === "clarify" || (/not_understood/.test(e) && r.state === "unsupported");
  const [action, , paren] = e.match(/^([a-z]+\.[a-zA-Z]+)(\s*\((\w+)\))?/)?.slice(1) ?? [];
  if (!action) return false;
  if (paren === "clarify") return r.state === "clarify" && (!r.action || r.action === action);
  if (paren === "empty") return r.state === "empty";
  return r.action === action && r.state === "ok";
}

const summary = (r: Reply) =>
  `${r.state}/${r.action ?? "-"} ${(r.answer ?? r.search?.answer ?? (r.search && "message" in r.search ? r.search.message : "") ?? "").slice(0, 70)}`;

export async function run() {
  const results: { id: string; category: string; pass: boolean; got: string; expect: string; q: string }[] = [];
  for (const c of bank.cases) {
    const ask = { question: c.input.question, ...(c.input.context ?? {}) } as Parameters<typeof answer>[1];
    const r = await answer(store, ask, { now });
    results.push({ id: c.id, category: c.id.startsWith("GAP") ? "gap" : c.category, pass: judge(c.expected_intent, r), got: summary(r), expect: c.expected_intent, q: c.input.question });
  }
  const realFetch = globalThis.fetch;
  for (const s of bank.context_scenarios) {
    globalThis.fetch = (async (_: string, init: { body: string }) => {
      const body = JSON.parse(init.body);
      delete body.inventory;
      delete body.page;
      return new Response(JSON.stringify({ success: true, data: await answer(store, body, { now }) }));
    }) as never;
    const send = productionExchange(INVENTORY);
    for (const t of s.turns) {
      const r = (await send({ question: t.input })) as Reply;
      results.push({ id: `${s.id}#T${t.turn}`, category: "context", pass: judge(t.expected_intent, r), got: summary(r), expect: t.expected_intent, q: t.input });
    }
  }
  globalThis.fetch = realFetch;
  return results;
}

/**
 * CI 門檻：
 * - 總通過率不得低於該題庫的基準（正式題庫 realistic-baseline.json，其他題庫 realistic-baseline.<名稱>.json，
 *   例如 qa/realistic-round2-bank.json → realistic-baseline.round2.json）；
 * - 真缺口（GAP-*）攔截必須 100%。
 * --write-baseline 以這次結果更新基準（題庫增修或修好題目後由人確認再提交）。
 */
const bankName = bankArg.replace(/^.*\//, "").replace(/^realistic-/, "").replace(/-?bank\.json$|\.json$/, "");
const BASELINE_FILE = bankName === "question" ? "realistic-baseline.json" : `realistic-baseline.${bankName}.json`;
const BASELINE = new URL("./" + BASELINE_FILE, import.meta.url);
type Baseline = { total: number; pass: number; rate: number; failing: string[] };

// 路徑有空格時 import.meta.url 會編碼成 %20，要用 pathToFileURL 比對。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readFileSync: read, writeFileSync, appendFileSync, existsSync } = await import("node:fs");
  const results = await run();
  const groups = new Map<string, { pass: number; total: number }>();
  for (const r of results) {
    const g = groups.get(r.category) ?? { pass: 0, total: 0 };
    g.total++;
    if (r.pass) g.pass++;
    groups.set(r.category, g);
  }
  const pass = results.filter((r) => r.pass).length;
  const rate = results.length ? Math.round((pass / results.length) * 1000) / 10 : 100;
  const failing = results.filter((r) => !r.pass);
  const lines = [...groups].map(([k, g]) => `${k.padEnd(15)} ${g.pass}/${g.total}`);
  lines.push(`total           ${pass}/${results.length} = ${rate}%`);
  console.log(lines.join("\n"));
  if (process.argv.includes("--fail") || process.argv.includes("--gate"))
    for (const r of failing) console.log(`✖ ${r.id} 「${r.q}」 預期 ${r.expect} → ${r.got}`);

  const jsonOut = process.argv.find((a) => a.startsWith("--json="))?.slice(7);
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ bank: bankArg, total: results.length, pass, rate, results }, null, 2) + "\n");

  if (process.argv.includes("--write-baseline")) {
    const baseline: Baseline = { total: results.length, pass, rate, failing: failing.map((r) => r.id) };
    writeFileSync(BASELINE, JSON.stringify(baseline, null, 2) + "\n");
    console.log(`已更新基準：${rate}%`);
  }
  if (process.argv.includes("--gate")) {
    const errors: string[] = [];
    const base = existsSync(BASELINE) ? (JSON.parse(read(BASELINE, "utf8")) as Baseline) : undefined;
    if (!base) errors.push(`找不到 ${BASELINE_FILE}，請先以 --write-baseline 建立基準。`);
    else {
      if (rate < base.rate) errors.push(`總通過率退步：${rate}% < 基準 ${base.rate}%`);
      const regressed = failing.filter((r) => !base.failing.includes(r.id)).map((r) => r.id);
      if (regressed.length) console.log(`基準時通過、這次失敗：${regressed.join("、")}`);
    }
    // 每份正式題庫都有真缺口題；每日題庫一開始是空的。
    const gap = groups.get("gap") ?? (results.length ? undefined : { pass: 0, total: 0 });
    if (!gap || gap.pass !== gap.total) errors.push(`真缺口攔截未達 100%：${gap?.pass ?? 0}/${gap?.total ?? 0}`);
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary)
      appendFileSync(
        summary,
        [`## 庫藏助理真實情境題庫（${bankArg}）`, "", "```", ...lines, "```", "", ...(errors.length ? errors.map((e) => `- ❌ ${e}`) : ["- ✅ 通過門檻"]),
          ...failing.map((r) => `- ✖ ${r.id}「${r.q}」預期 ${r.expect} → ${r.got}`), ""].join("\n"),
      );
    if (errors.length) {
      for (const e of errors) console.error("::error::" + e);
      process.exit(1);
    }
    console.log("通過門檻");
  }
}
