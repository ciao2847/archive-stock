import { cards, terms, vector } from "./search.mjs";
// Only the isolated demo injects embedding and generation adapters.
function posterResults({ sources }) {
  return {
    mode: sources.length ? "search_only" : "no_evidence",
    answer: sources.length ? "找到以下海報。" : "找不到符合的海報。",
    citationIds: sources.map((s) => s.id),
  };
}

export async function ask(
  question,
  signal,
  lookup,
  model = null,
  answerQuestion = null,
) {
  signal.throwIfAborted();
  const tokens = terms(question);
  const restricted = /成本|進價|備註|檔名|image_paths|notes|cost/i.test(
    question,
  );
  let q = null;
  if (!restricted && tokens.length && model) {
    try {
      q = vector((await model.encode(["query: " + question], signal))[0]);
    } catch {
      signal.throwIfAborted();
      q = null;
    }
  }
  const read = async () => {
    signal.throwIfAborted();
    if (restricted || !tokens.length) return [];
    return lookup(tokens, model?.version ?? null, q);
  };
  const rows = await read();
  const { sources, references } = cards(rows);
  // Only S1–S5 can be cited by the local model. Keep all matches available for browsing.
  const answer = answerQuestion
    ? await answerQuestion({ question, sources: sources.slice(0, 5), signal })
    : posterResults({ sources });
  signal.throwIfAborted();
  if (rows.length && JSON.stringify(rows) !== JSON.stringify(await read()))
    return null;
  signal.throwIfAborted();
  return {
    ...answer,
    searchMode: rows.some((r) => r.semantic) ? "混合搜尋" : "純文字搜尋",
    sources: sources.map((s) => ({ ...s, ...references[s.id] })),
  };
}
