import { z } from "zod";
import { GENRE_LABELS, type ParsedQuery, type SearchResult, type Totals, type Origin } from "./contract.ts";

const term = z.string().trim().min(1).max(500);
const parsed = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("ready"),
    intent: z.enum([
      "search",
      "count_products",
      "sum_stock",
      "availability",
      "list_versions",
      "list_crafts",
      "group_by_origin",
    ]),
    normalizedQuery: z.string().max(500),
    keywords: z.array(term).max(32),
    filters: z.strictObject({
      originType: z.enum(["fanmade", "official", "unknown"]).optional(),
      genre: z.enum(["anime", "movie", "drama", "other"]).optional(),
      country: term.optional(),
      size: term.optional(),
      craft: term.optional(),
      sku: term.optional(),
      stockStatus: z.enum(["in_stock", "out_of_stock"]).optional(),
      missing: z.enum(["size", "craft"]).optional(),
    }),
  }),
  z.strictObject({ state: z.enum(["clarify", "unsupported"]), message: term }),
]);
const count = z.number().int().nonnegative();
const totals = z.object({ totalProducts: count, totalStock: count });
const snapshot = totals.extend({
  hasOfficialEvidence: z.boolean(),
  // Older RPC versions do not send it.
  hasGenreLabels: z.boolean().default(false),
  groups: z
    .partialRecord(z.enum(["fanmade", "official", "unknown"]), totals)
    .nullable(),
  crafts: z.array(z.string()).nullable(),
  missingCraftProducts: count,
  cards: z
    .array(
      z.object({
        title: z.string(),
        sku: z.string().nullable(),
        text: z.string(),
        stock: count,
        category: z.string().optional(),
      }),
    )
    .max(20),
});
type Ready = Extract<ParsedQuery, { state: "ready" }>;
export type RpcParams = {
  target: string;
  filters: Ready["filters"];
  keywords: string[];
  intent: Ready["intent"];
};
export type Lookup = (
  params: RpcParams,
  signal?: AbortSignal,
) => Promise<unknown>;
const labels = { fanmade: "飯製", official: "官方", unknown: "來源未確認" };

// Call after requireApiUser and inventory selection. The invoker RPC rechecks membership.
export async function queryPosters(
  target: string,
  input: ParsedQuery,
  lookup: Lookup,
  signal?: AbortSignal,
): Promise<SearchResult> {
  signal?.throwIfAborted();
  const inventory = z.uuid().parse(target);
  const query = parsed.parse(input);
  if (query.state !== "ready") return query;
  const { intent, filters, keywords } = query;
  if (
    (filters.missing === "craft" && filters.craft) ||
    (filters.missing === "size" && filters.size)
  )
    return { state: "clarify", message: "請選擇指定欄位值或查找未填資料。" };
  if (!keywords.length && !Object.keys(filters).length && intent === "search")
    return { state: "clarify", message: "請提供商品、角色關鍵字或篩選條件。" };
  const data = snapshot.parse(
    await lookup(
      {
        target: inventory,
        intent,
        filters,
        keywords: keywords.map((k) => k.normalize("NFKC").toLowerCase()),
      },
      signal,
    ),
  );
  signal?.throwIfAborted();
  if (
    !data.hasOfficialEvidence &&
    (intent === "group_by_origin" || filters.originType === "official")
  )
    return {
      state: "unsupported",
      message: "此庫藏缺少已核實的官方來源資料，無法判定官方商品數量。",
    };
  if (filters.genre && !data.hasGenreLabels)
    return {
      state: "unsupported",
      message: "這個庫藏的作品還沒有類型資料，請改用作品名稱查詢。",
    };
  const { totalProducts, totalStock } = data;
  const sources = data.cards.map((card, i) => ({ ...card, id: "S" + (i + 1) }));
  if (sources.length !== Math.min(totalProducts, 20))
    throw new Error("搜尋結果不完整");
  const result: Extract<SearchResult, Totals> = {
    state: totalProducts ? "ok" : "no_results",
    intent,
    filters,
    totalProducts,
    totalStock,
    returnedProducts: sources.length,
    sources,
    answer: "找不到符合條件的商品。",
  };
  if (!totalProducts) return result;
  // 問題裡的作品／角色／商品詞當主詞，例如「電次的商品」「波奇塔鑰匙圈」。
  const name =
    (filters.originType ? labels[filters.originType] : "") +
    (filters.genre ? GENRE_LABELS[filters.genre] : "") +
    joinKeywords(keywords);
  const subject = name ? name + "的商品" : "商品";
  const status =
    filters.stockStatus === "in_stock"
      ? "在庫"
      : filters.stockStatus === "out_of_stock"
        ? "缺貨"
        : "";
  const stockText = `庫存數量共 ${totalStock} 件`;
  result.answer =
    intent === "sum_stock"
      ? `${subject}${stockText}，符合條件的有 ${totalProducts} 種。`
      : `${subject}目前有 ${totalProducts} 種${status}，${stockText}。`;
  if (intent === "availability")
    result.answer =
      totalStock > 0
        ? `${name || "符合條件的商品"}有庫存，目前有 ${totalProducts} 種，${stockText}。`
        : `${name || "符合條件的商品"}目前無庫存。`;
  if (intent === "list_crafts") {
    result.crafts = data.crafts ?? [];
    result.missingCraftProducts = data.missingCraftProducts;
    if (result.crafts.length)
      result.answer += "工藝有" + result.crafts.join("、") + "。";
    if (data.missingCraftProducts)
      result.answer += `有 ${data.missingCraftProducts} 種工藝待確認。`;
  }
  if (intent === "group_by_origin") {
    const group = (origin: Origin) =>
      data.groups?.[origin] ?? { totalProducts: 0, totalStock: 0 };
    result.groups = {
      fanmade: group("fanmade"),
      official: group("official"),
      unknown: group("unknown"),
    };
    result.answer +=
      (["fanmade", "official", "unknown"] as const)
        .map((key) => labels[key] + " " + group(key).totalProducts + " 種")
        .join("、") + "。";
  }
  if (totalProducts > sources.length)
    result.answer += `顯示前 ${sources.length} 筆。`;
  return result;
}

/** Join keywords back into a readable phrase; latin words keep a space. */
function joinKeywords(keywords: string[]) {
  return keywords.reduce(
    (text, word) =>
      text && /[a-z0-9]$/i.test(text) && /^[a-z0-9]/i.test(word)
        ? text + " " + word
        : text + word,
    "",
  );
}
