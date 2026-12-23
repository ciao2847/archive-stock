// 每日盲測白話摘要（給 Actions 摘要頁與 PR 內文）。
// 用法：summary.mts --questions=<file> --initial=<results> [--final=<results>] [--disputes=<file>] [--notes=<md>] [--checks=<file>] [--stage=evaluate|fix]
import { existsSync, readFileSync } from "node:fs";
import { readJson, readDisputes, isValidDispute, toMerge, plain, plainGot, type Bank, type Results } from "./lib.mts";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const q = readJson<Bank>(arg("questions")!);
const initial = readJson<Results>(arg("initial")!);
const final = arg("final") && existsSync(arg("final")!) ? readJson<Results>(arg("final")!) : undefined;
const disputes = readDisputes(arg("disputes"));
const notes = arg("notes") && existsSync(arg("notes")!) ? readFileSync(arg("notes")!, "utf8").trim() : "";
const checks = arg("checks") && existsSync(arg("checks")!) ? readFileSync(arg("checks")!, "utf8").trim() : "";
const failed = initial.results.filter((x) => !x.pass);
const nScen = q.context_scenarios.length;

const out: string[] = [];
out.push(`## 每日盲測 ${q.date}`, "");
out.push(
  `今天出了 **${initial.total} 題**（${q.source === "antigravity" ? "Antigravity 出題" : "模板口語變體"}，其中多輪追問 ${nScen} 組），` +
    `**一開始過了 ${initial.pass} 題**${failed.length ? `，沒過 ${failed.length} 題。` : "，全部通過，今天不用修。"}`,
);
if (final) {
  const still = final.results.filter((x) => !x.pass);
  out.push("", still.length ? `修完之後重跑：過了 ${final.pass} 題，還有 ${still.length} 題沒過。` : `修完之後重跑：**${final.total} 題全過**。`);
}

if (failed.length) {
  out.push("", "### 沒過的題目", "");
  for (const f of failed) {
    const fixed = final?.results.find((x) => x.id === f.id)?.pass;
    const mark = final ? (fixed ? "✅ 已修好" : "❌ 還沒好") : "";
    out.push(`- 「${f.q}」：應該要${plain(f.expect)}，助理卻${plainGot(f.got)} ${mark}`.trimEnd());
  }
}

const valid = disputes.filter((d) => isValidDispute(q, d));
if (valid.length) {
  out.push("", "### 修題者認為題目本身出錯的（沒有併入題庫，請你判斷）", "");
  for (const d of valid) {
    const c = q.cases.find((x) => x.id === d.id);
    out.push(`- ${c ? `「${c.input.question}」` : d.id}：${d.reason}`);
  }
}

if (final) {
  const m = toMerge(q, initial, disputes);
  out.push("", `### 併入題庫`, "", `失敗題 ${m.cases.length} 題${m.scenarios.length ? `、多輪 ${m.scenarios.length} 組` : ""}併入 \`inventory-assistant/qa/realistic-daily-bank.json\`，以後每次 CI 都會跑。`);
}
if (notes) out.push("", "### 修了什麼", "", notes);
if (checks) out.push("", "### 檢查結果", "", checks);
out.push(
  "",
  "<sub>這個 PR 由每日盲測流程自動產生，不會自動合併。拒答與權限邊界有固定檢查（scripts/daily-blind/boundary-canaries.json），修題者只能改助理的解析與回答程式和測試。</sub>",
);
console.log(out.join("\n"));
