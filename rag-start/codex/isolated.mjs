import { fixture, A, B } from "./fixture.mjs";
import { sync } from "./search.mjs";
import { localModel } from "./e5.mjs";
import { answerQuestion, generationEnabled } from "../claude/answer.ts";
import { ask } from "./assistant.mjs";

export const scenarios = ["A-base", "B-base", "A-update", "A-remove"];
export async function isolated(scenario) {
  if (!scenarios.includes(scenario)) throw Error("Unknown fixture");
  const scope = scenario[0],
    inventory = scope === "A" ? A : B;
  const db = await fixture(scope);
  let model = localModel(process.env.E5_REVISION);
  if (scenario === "A-update")
    await db.exec(
      "update products set sku='POST-002', poster_crafts=array['燙金'] where id='P02'",
    );
  if (scenario === "A-remove")
    await db.exec(
      "update products set merged_into_product_id='P02' where id='P01'",
    );
  if (model) {
    try {
      await sync(db, inventory, model);
    } catch {
      model = null;
      console.warn("E5 unavailable, using text search");
    }
  }
  await db.exec("set role authenticated");
  return {
    close: () => db.close(),
    run: (question, signal) =>
      ask(
        question,
        signal,
        async (tokens, revision, q) => {
          const { rows } = await db.query(
            "select * from public.rag_search($1,$2,$3,$4)",
            [inventory, tokens, revision, q],
          );
          return rows;
        },
        model,
        generationEnabled() ? answerQuestion : null,
      ),
  };
}
