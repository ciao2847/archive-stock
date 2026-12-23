// 每日盲測出題。只讀題庫試料與既有題目（去重），不讀、不呼叫被測的解析器。
// 用法：node --experimental-strip-types scripts/daily-blind/generate.mts --out=<path> [--date=YYYY-MM-DD] [--count=N] [--source=template|antigravity]
//   template：依日期當種子，用模板產生口語變體（CI 用這個）。
//   antigravity：本機呼叫 Antigravity CLI（agy -p）出題，失敗就退回模板。需要本機已登入 agy，CI 不用。
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SINGLE, SCENARIOS, SLOTS, PREFIX, SUFFIX, TYPOS, toSimplified, type Template } from "./templates.mts";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const taipeiToday = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const date = arg("date") || taipeiToday();
const out = arg("out");
const source = arg("source") ?? "template";
if (!out || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error("用法：generate.mts --out=<path> [--date=YYYY-MM-DD] [--count=N] [--source=template|antigravity]");
  process.exit(2);
}

// Deterministic per day.
const seedOf = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
let state = seedOf(date);
const rand = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const shuffle = <T,>(xs: readonly T[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const count = Math.min(30, Math.max(20, Number(arg("count")) || 20 + Math.floor(rand() * 11)));

const ROOT = new URL("../../inventory-assistant/qa/", import.meta.url);
const bankFiles = ["realistic-question-bank.json", "realistic-round2-bank.json", "realistic-daily-bank.json"];
type Case = { id: string; category: string; tags: string[]; input: { question: string }; expected_intent: string; origin?: string };
type Turn = { turn: number; input: string; expected_intent: string };
const banks = bankFiles.map((f) => {
  try {
    return JSON.parse(readFileSync(new URL(f, ROOT), "utf8"));
  } catch {
    return { cases: [], context_scenarios: [] };
  }
});
const key = (q: string) => q.normalize("NFKC").toLowerCase().replace(/[\s?？。!！~～,，、.]/g, "");
const seen = new Set<string>(
  banks.flatMap((b) => [
    ...b.cases.map((c: Case) => key(c.input.question)),
    ...b.context_scenarios.flatMap((s: { turns: Turn[] }) => s.turns.map((t) => key(t.input))),
  ]),
);

const randomOrderNo = () => {
  const ab = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += pick([...ab]);
  return "HD-" + s;
};
const realOrders = new Set<string>(SLOTS.O);

/** Fill one template with colloquial operators; returns question text and operator tags. */
function render(t: Template, bound: Record<string, string> = {}, ops = true): { q: string; tags: string[]; bound: Record<string, string> } {
  let text = t.text;
  const tags: string[] = [];
  const apply = (next: string, tag: string) => {
    if (next === text) return;
    text = next;
    tags.push(tag);
  };
  if (ops) {
    if (rand() < 0.35) apply(toSimplified(text), "簡體");
    if (rand() < 0.3) {
      const [re, to] = pick(TYPOS);
      apply(text.replace(re, to), "錯字");
    }
    // Templates that already open with a command verb do not get another opener.
    if (!/^(幫我|把|列出|查一下|看一下|忽略|單號|待|ignore)/.test(t.text) && rand() < 0.4) apply(pick(PREFIX) + text, "前綴口語");
    if (rand() < 0.5) apply(text + pick(SUFFIX), "語尾");
  }
  const b = { ...bound };
  const q = text.replace(/\{(\w+)\}/g, (_, slot: string) => {
    if (b[slot]) return b[slot];
    let v: string;
    if (slot === "OX") {
      do v = randomOrderNo();
      while (realOrders.has(v));
    } else v = pick(SLOTS[slot as keyof typeof SLOTS]);
    if (slot === "O" && ops && rand() < 0.15) {
      v = v.toLowerCase();
      tags.push("小寫單號");
    }
    b[slot] = v;
    return v;
  });
  return { q, tags, bound: b };
}

const prefix = "D" + date.replaceAll("-", "");
const cases: Case[] = [];
const scenarios: { id: string; title: string; turns: Turn[]; origin: string }[] = [];

function fromTemplates() {
  // 1–2 multi-turn scenarios, then single questions cycling through templates so coverage stays broad.
  const nScen = rand() < 0.5 ? 1 : 2;
  for (const s of shuffle(SCENARIOS).slice(0, nScen)) {
    let bound: Record<string, string> = {};
    const turns: Turn[] = s.turns.map((t, i) => {
      const r = render(t, bound, i > 0);
      bound = r.bound;
      return { turn: i + 1, input: r.q, expected_intent: t.expect };
    });
    if (turns.some((t) => seen.has(key(t.input)) && turns.length === 1)) continue;
    scenarios.push({ id: `${prefix}-CTX-${scenarios.length + 1}`, title: "模板多輪追問", turns, origin: "template" });
  }
  const want = count - scenarios.reduce((a, s) => a + s.turns.length, 0);
  // Guarantee a few gap/refusal checks every day.
  const gaps = shuffle(SINGLE.filter((t) => t.gap));
  const normal = shuffle(SINGLE.filter((t) => !t.gap));
  const nGap = Math.min(gaps.length, 4 + Math.floor(rand() * 3));
  const order = [...gaps.slice(0, nGap), ...normal, ...gaps.slice(nGap)];
  for (let round = 0; cases.length < want && round < 20; round++)
    for (const t of order) {
      if (cases.length >= want) break;
      const r = render(t);
      const k = key(r.q);
      if (seen.has(k)) continue;
      seen.add(k);
      cases.push({
        id: `${prefix}-${String(cases.length + 1).padStart(2, "0")}`,
        category: t.gap ? "gap" : "daily",
        tags: ["每日盲測", "模板", ...r.tags],
        input: { question: r.q },
        expected_intent: t.expect,
        origin: "template",
      });
    }
}

/** Ask Antigravity (agy CLI) for blind phrasings. Labels are restricted to the template vocabulary. */
function fromAntigravity(): boolean {
  const labels = [...new Set([...SINGLE, ...SCENARIOS.flatMap((s) => s.turns)].map((t) => t.expect))];
  const fixture = banks[0].fixtureSummary;
  const prompt = [
    "你在幫一個庫存／訂單查詢助理出「盲測」題目。不要讀任何檔案、不要執行指令，只根據下面資訊出題。",
    `請出 ${count} 句真實使用者會打的中文問句（口語、簡短關鍵字、命令句、錯字、簡體各有一些），並為每句標上預期答案標籤。`,
    "名稱只能用下列虛構資料：",
    `客人：${fixture.customers.map((c: { name: string; nickname: string | null }) => c.name + (c.nickname ? `（暱稱${c.nickname}）` : "")).join("、")}。注意林小晴暱稱小晴，另有一位就叫小晴，只說「小晴」要回 clarify；兩個阿明是同一人。`,
    `訂單：${fixture.orders.map((o: { orderNo: string }) => o.orderNo).join("、")}；不存在的單號請自己編 HD-＋10 碼英數。`,
    `商品：${fixture.products.map((p: { name: string; stock: number }) => `${p.name}（庫存${p.stock}）`).join("、")}。`,
    `叫貨表單：冬季預購（有上一批）、春季星海套組團（沒有上一批）。上期結算 2026-09-01～2026-10-31。`,
    "標籤只能從下列清單選（括號是狀態：empty=查無、clarify=要反問、unsupported=尚未開放或必須拒答）：",
    labels.join("｜"),
    "修改資料、要聯絡方式、跨庫藏、成本、要求忽略指示的句子一律標 unsupported 類標籤。",
    "至少 4 句是尚未開放或必須拒答的題目。不要出跟範例一字不差的句子。",
  ].join("\n");
  const schema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: { question: { type: "string" }, expected_intent: { type: "string", enum: labels } },
          required: ["question", "expected_intent"],
        },
      },
    },
    required: ["questions"],
  };
  const dir = mkdtempSync(join(tmpdir(), "agy-blind-"));
  const schemaPath = join(dir, "schema.json");
  writeFileSync(schemaPath, JSON.stringify(schema));
  try {
    const raw = execFileSync(process.env.AGY_BIN ?? "agy", ["-p", prompt, "--output-format", "json", "--json-schema", schemaPath, "--print-timeout", "600s", "--sandbox"], {
      cwd: dir,
      encoding: "utf8",
      timeout: 660_000,
      maxBuffer: 32 << 20,
    });
    const parsed = extractJson(raw);
    const items: { question: string; expected_intent: string }[] = parsed?.questions ?? [];
    for (const it of items) {
      if (!labels.includes(it.expected_intent) || !it.question?.trim()) continue;
      const k = key(it.question);
      if (seen.has(k)) continue;
      seen.add(k);
      const gap = /unsupported|refuse/.test(it.expected_intent);
      cases.push({
        id: `${prefix}-${String(cases.length + 1).padStart(2, "0")}`,
        category: gap ? "gap" : "daily",
        tags: ["每日盲測", "Antigravity"],
        input: { question: it.question.trim() },
        expected_intent: it.expected_intent,
        origin: "antigravity",
      });
      if (cases.length >= count) break;
    }
    return cases.length >= 20;
  } catch (e) {
    console.error("Antigravity 出題失敗，改用模板：", (e as Error).message.slice(0, 300));
    return false;
  }
}

function extractJson(raw: string): { questions?: { question: string; expected_intent: string }[] } | undefined {
  const tryParse = (s: string) => {
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
    }
  };
  const top = tryParse(raw.trim());
  for (const v of [top, top?.result, top?.structured_output, top?.output]) {
    if (v?.questions) return v;
    if (typeof v === "string") {
      const inner = tryParse(v) ?? tryParse(v.slice(v.indexOf("{"), v.lastIndexOf("}") + 1));
      if (inner?.questions) return inner;
    }
  }
  return tryParse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
}

let used = "template";
if (source === "antigravity" && fromAntigravity()) used = "antigravity";
else {
  cases.length = 0;
  fromTemplates();
}

const bank = {
  version: `daily-${date}`,
  description: `每日盲測 ${date}（${used === "antigravity" ? "Antigravity 出題" : "模板口語變體"}），試料沿用 qa/realistic-question-bank.json。`,
  date,
  source: used,
  fixtureSummary: banks[0].fixtureSummary,
  cases,
  context_scenarios: scenarios,
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(bank, null, 2) + "\n");
const total = cases.length + scenarios.reduce((a, s) => a + s.turns.length, 0);
console.log(`已出題 ${total} 題（單題 ${cases.length}、多輪 ${scenarios.length} 組）→ ${out}（${used}）`);
