import type { ParsedQuery, SearchResult } from "./contract.ts";
import { parseQuery } from "./parse-query.ts";
import { queryPosters, type Lookup } from "./query.ts";

/** 回應前重驗權限；沒有權限時丟出 code 42501 的錯誤。 */
export type Recheck = (target: string, signal?: AbortSignal) => Promise<void>;

const MAX_KEYWORDS = 32;

export function parseQuestion(question: string): ParsedQuery {
  const parsed = parseQuery(question);
  if (parsed.state === "ready" && parsed.keywords.length > MAX_KEYWORDS)
    return { state: "clarify", message: "搜尋條件過多，請縮短問題。" };
  return parsed;
}

// Call after requireApiUser and inventory selection. The invoker RPC checks membership itself.
export async function searchInventory(
  target: string,
  question: string,
  lookup: Lookup,
  recheck: Recheck,
  signal?: AbortSignal,
): Promise<SearchResult> {
  const parsed = parseQuestion(question);
  const result = await queryPosters(target, parsed, lookup, signal);
  // The search RPC is one snapshot. Recheck membership only, so a revocation during the
  // query blocks the answer while ordinary stock changes do not.
  if (parsed.state === "ready") await recheck(target, signal);
  signal?.throwIfAborted();
  return result;
}
