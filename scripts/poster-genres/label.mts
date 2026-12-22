// 用 AI 替海報用到的作品補上類型（動漫、電影、劇集、其他），存進 private.work_genres。
// 使用者看不到這些標籤；只有海報搜尋在背後用來篩選。
//
// 預覽（不寫入）：
//   node --env-file=.env.local --experimental-strip-types scripts/poster-genres/label.mts
// 寫入：加 --apply。改用本機 Ollama：加 --provider=ollama。重標已標過的 AI 標籤：加 --relabel。
// 需要 SUPABASE_URL（或 NEXT_PUBLIC_SUPABASE_URL）與 SUPABASE_SECRET_KEY（或 SUPABASE_SERVICE_ROLE_KEY）；
// Claude 需要 `ant auth login` 或 ANTHROPIC_API_KEY。
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import {
  applyRules,
  claudeClassifier,
  labelWorks,
  ollamaClassifier,
  parseRules,
  type Work,
} from "./classify.mts";

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const relabel = args.has("--relabel");
const provider = args.has("--provider=ollama") ? "ollama" : "claude";

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("缺少 SUPABASE_URL 或 SUPABASE_SECRET_KEY（service role）。");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

async function fetchWorks(all: boolean): Promise<Work[]> {
  const { data, error } = await db.rpc("poster_works_without_genre", { relabel: all });
  if (error) {
    console.error("讀取作品失敗：", error.message);
    process.exit(1);
  }
  return (data ?? []) as Work[];
}
// 規則每次都套到全部作品（規則後來新增或修改也會生效）；AI 只處理規則沒涵蓋、還沒標過的作品。
const works = await fetchWorks(true);
const pending = new Set((relabel ? works : await fetchWorks(false)).map((w) => w.id));
const rules = parseRules(JSON.parse(await readFile(new URL("./rules.json", import.meta.url), "utf8")));
const ruled = applyRules(works, rules);
const todo = ruled.rest.filter((w) => pending.has(w.id));
const classifier = provider === "ollama" ? ollamaClassifier() : claudeClassifier();
console.log(`共 ${works.length} 部作品：規則指定 ${ruled.labels.length} 部，${classifier.model} 分類 ${todo.length} 部…`);
const ai = todo.length ? await labelWorks(todo, classifier) : { labels: [], skipped: 0 };
const skipped = ai.skipped;

const names = new Map(works.map((w) => [w.id, w.title_zh]));
const zh = { anime: "動漫", movie: "電影", drama: "劇集", other: "其他" };
for (const label of ruled.labels) console.log(`${zh[label.genre]}\t${names.get(label.work_id)}\t（規則）`);
for (const label of ai.labels) console.log(`${zh[label.genre]}\t${names.get(label.work_id)}`);
console.log(`規則 ${ruled.labels.length} 部、AI 有把握 ${ai.labels.length} 部，沒把握而略過 ${skipped} 部。`);

if (!apply) {
  console.log("預覽模式，沒有寫入。確認後加 --apply 寫入。");
  process.exit(0);
}
let total = 0;
for (const [labels, model] of [
  [ruled.labels, "rules.json"],
  [ai.labels, classifier.model],
] as const) {
  if (!labels.length) continue;
  const saved = await db.rpc("save_work_genres", { labels, label_model: model });
  if (saved.error) {
    console.error("寫入失敗：", saved.error.message);
    process.exit(1);
  }
  total += saved.data ?? 0;
}
console.log(`已寫入 ${total} 部（在 SQL 手動標為 manual 的作品不會被覆蓋）。`);
