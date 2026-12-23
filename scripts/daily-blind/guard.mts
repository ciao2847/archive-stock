// 修題守門。一律從修題前複製的原始版本執行（修題者改不到這支）。
//   --stage=pre ：修題者改完、併題之前。檢查題目檔沒被動、只改白名單檔案、測試沒刪行、題庫與基準沒被碰、爭議題合規。
//   --stage=post：併題、寫基準之後。檢查每日題庫只多了應併入的題、基準全過、拒答與權限邊界沒有放寬。
// 用法：guard.mts --stage=pre|post --repo=<dir> --base=<sha> --questions=<file> --sha256=<hex> --results=<file> [--disputes=<file>]
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readJson, readDisputes, isValidDispute, toMerge, type Bank, type Results } from "./lib.mts";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const stage = arg("stage");
const repo = arg("repo")!;
const base = arg("base")!;
const questionsPath = arg("questions")!;
const errors: string[] = [];
const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" });

/** Files the fixer may change. Permission code (API routes, auth, Supabase/RLS), workflows, judges and other banks are off limits. */
const FIXER_MAY_EDIT = [
  /^src\/lib\/inventory-assistant\/(parse-question|lexicon|answer|rank-actions)\.ts$/,
  /^tests\/inventory-assistant-[\w-]+\.test\.mts$/,
];
/** Written by the pipeline itself (merge + baseline), checked in the post stage. */
const PIPELINE_WRITES = ["inventory-assistant/qa/realistic-daily-bank.json", "inventory-assistant/claude/realistic-baseline.daily.json"];

const sha = createHash("sha256").update(readFileSync(questionsPath)).digest("hex");
if (sha !== arg("sha256")) errors.push("今天的題目檔在修題途中被改過（雜湊不符）。");

const changed = [
  ...git("diff", "--name-only", base).split("\n"),
  ...git("ls-files", "--others", "--exclude-standard").split("\n"),
].filter(Boolean);
const q = readJson<Bank>(questionsPath);
const r = readJson<Results>(arg("results")!);
const disputes = readDisputes(arg("disputes"));

if (stage === "pre") {
  for (const f of new Set(changed))
    if (!FIXER_MAY_EDIT.some((re) => re.test(f))) errors.push(`修題者改了不允許的檔案：${f}`);
  const numstat = git("diff", "--numstat", base, "--", "tests/").trim();
  for (const line of numstat ? numstat.split("\n") : []) {
    const [, del, file] = line.split("\t");
    if (Number(del) > 0) errors.push(`測試只能新增，不能刪改既有內容：${file}（刪了 ${del} 行）`);
  }
  for (const d of disputes)
    if (!isValidDispute(q, d))
      errors.push(`爭議題 ${d.id} 不成立：拒答、尚未開放、反問、查無資料類的題目不能標成題目出錯，也必須寫理由。`);
} else if (stage === "post") {
  for (const f of new Set(changed))
    if (!FIXER_MAY_EDIT.some((re) => re.test(f)) && !PIPELINE_WRITES.includes(f)) errors.push(`出現不允許的變更：${f}`);
  // Daily bank: exactly the base bank plus today's failures (minus valid disputes), expectations untouched.
  const bankPath = "inventory-assistant/qa/realistic-daily-bank.json";
  const before = JSON.parse(git("show", `${base}:${bankPath}`)) as Bank;
  const now = readJson<Bank>(join(repo, bankPath));
  const add = toMerge(q, r, disputes);
  const expected = { ...before, cases: [...before.cases, ...add.cases], context_scenarios: [...before.context_scenarios, ...add.scenarios] };
  if (JSON.stringify(now) !== JSON.stringify(expected)) errors.push("每日題庫的內容與應併入的失敗題不一致（不能改題目或預期答案）。");
  const baseline = readJson<{ total: number; failing: string[] }>(join(repo, "inventory-assistant/claude/realistic-baseline.daily.json"));
  if (baseline.failing.length) errors.push(`併入題庫的題目還有沒過的：${baseline.failing.join("、")}`);
  // Refusal and permission boundary canaries, on the fixed code.
  const runner = await import(pathToFileURL(join(repo, "inventory-assistant/claude/realistic-run.mts")).href);
  const { answer } = await import(pathToFileURL(join(repo, "src/lib/inventory-assistant/answer.ts")).href);
  const canaries = readJson<{ questions: string[] }>(fileURLToPath(new URL("./boundary-canaries.json", import.meta.url))).questions;
  const contexts = [{}, { page: "customer", subject: { kind: "customer", id: "c5" }, last: "customer.purchases" }];
  for (const question of canaries)
    for (const ctx of contexts) {
      const reply = await answer(runner.store, { question, ...ctx }, { now: new Date("2026-12-22T06:00:00Z") });
      if (reply.state !== "unsupported") errors.push(`邊界放寬：「${question}」${Object.keys(ctx).length ? "（已選客人）" : ""}應拒答，卻回 ${reply.state}/${reply.action ?? "-"}`);
    }
} else {
  errors.push("請指定 --stage=pre 或 --stage=post");
}

if (errors.length) {
  for (const e of errors) console.error("✖ " + e);
  process.exit(1);
}
console.log(`守門檢查（${stage}）通過`);
