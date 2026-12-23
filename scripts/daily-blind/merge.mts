// 失敗題併入 qa/realistic-daily-bank.json。由流程執行，不交給修題者，預期答案原樣搬入。
// 用法：merge.mts --repo=<dir> --questions=<file> --results=<file> [--disputes=<file>]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, readDisputes, toMerge, type Bank, type Results } from "./lib.mts";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const repo = arg("repo")!;
const q = readJson<Bank>(arg("questions")!);
const r = readJson<Results>(arg("results")!);
const bankPath = join(repo, "inventory-assistant/qa/realistic-daily-bank.json");
const bank = readJson<Bank>(bankPath);
const { cases, scenarios } = toMerge(q, r, readDisputes(arg("disputes")));
const known = new Set([...bank.cases.map((c) => c.id), ...bank.context_scenarios.map((s) => s.id)]);
bank.cases.push(...cases.filter((c) => !known.has(c.id)));
bank.context_scenarios.push(...scenarios.filter((s) => !known.has(s.id)));
writeFileSync(bankPath, JSON.stringify(bank, null, 2) + "\n");
console.log(`併入題庫：單題 ${cases.length}、多輪 ${scenarios.length} 組`);
