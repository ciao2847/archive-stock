import assert from "node:assert/strict";
import test from "node:test";
import { labelWorks, prompt, toLabels, type Classifier, type Work } from "../scripts/poster-genres/classify.mts";

const works: Work[] = Array.from({ length: 5 }, (_, i) => ({
  id: "00000000-0000-4000-8000-00000000000" + i,
  title_zh: "作品" + i,
  title_en: i === 0 ? "Work Zero" : null,
  title_ja: null,
  title_ko: null,
}));

test("送出的內容只有代號與作品名，沒有 UUID", () => {
  const { text, keys } = prompt(works.slice(0, 2));
  assert.equal(text, "W1\t作品0\tWork Zero\nW2\t作品1");
  assert.equal(keys.get("W2"), works[1].id);
  assert.doesNotMatch(text, /0000-4000/);
});

test("只保留有把握、代號正確、不重複的標籤", () => {
  const { keys } = prompt(works.slice(0, 3));
  const result = toLabels(
    {
      labels: [
        { key: "W1", genre: "anime", confident: true },
        { key: "W1", genre: "movie", confident: true },
        { key: "W2", genre: "drama", confident: false },
        { key: "W9", genre: "anime", confident: true },
      ],
    },
    keys,
  );
  assert.deepEqual(result.labels, [{ work_id: works[0].id, genre: "anime" }]);
  assert.equal(result.skipped, 2);
});

test("分批送出，每批代號重新編號", async () => {
  const batches: number[] = [];
  const fake: Classifier = {
    model: "fake",
    async classify(batch) {
      batches.push(batch.length);
      return { labels: batch.map((_, i) => ({ key: "W" + (i + 1), genre: "movie" as const, confident: true })) };
    },
  };
  const result = await labelWorks(works, fake, 2);
  assert.deepEqual(batches, [2, 2, 1]);
  assert.deepEqual(result.labels.map((l) => l.work_id), works.map((w) => w.id));
  assert.equal(result.skipped, 0);
});

test("關鍵字規則：比對中英日韓名（NFKC、不分大小寫），先列的優先，其餘交給 AI", async () => {
  const { applyRules, parseRules } = await import("../scripts/poster-genres/classify.mts");
  const rules = parseRules({ rules: [["蕾潔", "anime"], ["chainsaw", "anime"], ["蕾", "movie"]] });
  const list: Work[] = [
    { id: "a", title_zh: "🎨【自印-蕾潔訂製碎雷射海報】", title_en: null, title_ja: null, title_ko: null },
    { id: "b", title_zh: "電鋸", title_en: "ＣＨＡＩＮＳＡＷ Man", title_ja: null, title_ko: null },
    { id: "c", title_zh: "沙丘", title_en: null, title_ja: null, title_ko: null },
  ];
  const { labels, rest } = applyRules(list, rules);
  assert.deepEqual(labels, [
    { work_id: "a", genre: "anime" },
    { work_id: "b", genre: "anime" },
  ]);
  assert.deepEqual(rest.map((w) => w.id), ["c"]);
  assert.throws(() => parseRules({ rules: [["x", "cartoon"]] }));
});

test("rules.json 格式正確", async () => {
  const { readFile } = await import("node:fs/promises");
  const { parseRules } = await import("../scripts/poster-genres/classify.mts");
  const rules = parseRules(JSON.parse(await readFile("scripts/poster-genres/rules.json", "utf8")));
  assert.ok(rules.length > 0);
});
