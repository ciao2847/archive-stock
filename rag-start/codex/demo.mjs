import { fixture, A, B } from "./fixture.mjs";
import { localModel } from "./e5.mjs";
import { search, sync } from "./search.mjs";

const [scope = "A", question = "蕾潔 電話亭"] = process.argv.slice(2);
if (!["A", "B"].includes(scope)) throw Error("請選 A 或 B");
const db = await fixture(scope);
const inventory = scope === "A" ? A : B;
try {
  let model = localModel(process.env.E5_REVISION);
  if (model) {
    try {
      await sync(db, inventory, model);
    } catch {
      console.warn("本機 E5 無法建立索引，改用純文字搜尋");
      model = null;
    }
  }
  await db.exec("set role authenticated");
  const result = await search(db, inventory, question, model);
  console.log(result.mode, result.sources.length ? "" : "no_evidence");
  for (const s of result.sources)
    console.log(
      `\n[${s.id}] ${s.title} (${result.references[s.id].originalId})\n${s.text}`,
    );
} finally {
  await db.close();
}
