// 作品類型分類：只送作品名稱（公開資訊），不送庫存、成本、備註或客戶資料。
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export type Work = {
  id: string;
  title_zh: string;
  title_en: string | null;
  title_ja: string | null;
  title_ko: string | null;
};
export type Genre = "anime" | "movie" | "drama" | "other";
export type Label = { work_id: string; genre: Genre };

const GENRES = ["anime", "movie", "drama", "other"] as const;
const Output = z.object({
  labels: z.array(
    z.object({
      key: z.string(),
      genre: z.enum(GENRES),
      confident: z.boolean(),
    }),
  ),
});
type Raw = z.infer<typeof Output>;

export const SYSTEM = `你負責替電影海報店的作品分類。每行是一部作品：代號、中文名，以及可能有的英文、日文、韓文名。
名稱常夾雜店內標記，判斷前先忽略：【】括號、🎨、「港版-」「陸版-」「韓版-」「馬來-」等地區前綴、「飯製」「自印」「快閃店」「套組」「重映」、工藝與尺寸字樣。
名稱若是角色名，歸到該角色所屬的作品（例如動畫角色就算 anime）。
為每部作品選一個類型：
- anime：動畫或漫畫改編的動畫作品，包含動畫電影（例如日本動畫電影）。
- movie：真人電影。
- drama：電視劇、網路劇、影集。
- other：演唱會、紀錄片、遊戲或其他作品。
名稱只是商品種類（例如壓克力磚、徽章、貼紙、海報、B3 海報）而看不出是哪部作品，或不確定是哪部作品、不確定類型時，confident 填 false。
每個代號都要回答一次，不要新增代號。`;

/** 用短代號（W1…）代替 UUID，避免模型抄錯 ID。 */
export function prompt(works: Work[]): { text: string; keys: Map<string, string> } {
  const keys = new Map<string, string>();
  const lines = works.map((w, i) => {
    const key = "W" + (i + 1);
    keys.set(key, w.id);
    const others = [w.title_en, w.title_ja, w.title_ko].filter(Boolean).join(" / ");
    return `${key}\t${w.title_zh}${others ? "\t" + others : ""}`;
  });
  return { text: lines.join("\n"), keys };
}

/** 只保留有把握、代號正確且不重複的結果；沒把握的作品維持未標，之後可以重跑。 */
export function toLabels(raw: Raw, keys: Map<string, string>): { labels: Label[]; skipped: number } {
  const seen = new Set<string>();
  const labels: Label[] = [];
  for (const item of raw.labels) {
    const workId = keys.get(item.key);
    if (!workId || seen.has(workId) || !item.confident) continue;
    seen.add(workId);
    labels.push({ work_id: workId, genre: item.genre });
  }
  return { labels, skipped: keys.size - labels.length };
}

export type Rule = [keyword: string, genre: Genre];

/** 關鍵字規則（rules.json）：名稱含關鍵字就直接指定類型，其餘才交給 AI。 */
export function applyRules(works: Work[], rules: Rule[]): { labels: Label[]; rest: Work[] } {
  const labels: Label[] = [];
  const rest: Work[] = [];
  for (const work of works) {
    const names = [work.title_zh, work.title_en, work.title_ja, work.title_ko]
      .filter(Boolean)
      .join("\n")
      .normalize("NFKC")
      .toLowerCase();
    const rule = rules.find(([keyword]) => names.includes(keyword.normalize("NFKC").toLowerCase()));
    if (rule) labels.push({ work_id: work.id, genre: rule[1] });
    else rest.push(work);
  }
  return { labels, rest };
}

export function parseRules(json: unknown): Rule[] {
  return z
    .object({ rules: z.array(z.tuple([z.string().min(1), z.enum(GENRES)])) })
    .parse(json).rules;
}

export type Classifier = { model: string; classify(works: Work[]): Promise<Raw> };

export function claudeClassifier(client = new Anthropic()): Classifier {
  const model = "claude-opus-5-5";
  return {
    model,
    async classify(works) {
      const { text } = prompt(works);
      const response = await client.beta.messages.parse({
        model,
        max_tokens: 16000,
        // 拒答時由伺服器改用其他模型重跑同一個請求。
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        // 分類只需要回想作品，不需要深入推理。
        output_config: { effort: "low", format: betaZodOutputFormat(Output) },
        system: SYSTEM,
        messages: [{ role: "user", content: text }],
      });
      if (response.stop_reason === "refusal") throw new Error("模型拒絕這批分類");
      if (!response.parsed_output) throw new Error(`模型回應無法解析（${response.stop_reason}）`);
      return response.parsed_output;
    },
  };
}

/** 本機 Ollama：資料不離開電腦，但小模型認得的作品較少。 */
export function ollamaClassifier(
  model = "qwen2.5:7b",
  host = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434",
): Classifier {
  return {
    model: "ollama:" + model,
    async classify(works) {
      const { text } = prompt(works);
      const response = await fetch(host + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          format: z.toJSONSchema(Output),
          options: { temperature: 0 },
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: text },
          ],
        }),
      });
      if (!response.ok) throw new Error(`Ollama 回應 ${response.status}`);
      const body = (await response.json()) as { message?: { content?: string } };
      return Output.parse(JSON.parse(body.message?.content ?? ""));
    },
  };
}

export async function labelWorks(
  works: Work[],
  classifier: Classifier,
  batchSize = 80,
): Promise<{ labels: Label[]; skipped: number }> {
  const labels: Label[] = [];
  let skipped = 0;
  for (let i = 0; i < works.length; i += batchSize) {
    const batch = works.slice(i, i + batchSize);
    const result = toLabels(await classifier.classify(batch), prompt(batch).keys);
    labels.push(...result.labels);
    skipped += result.skipped;
  }
  return { labels, skipped };
}
