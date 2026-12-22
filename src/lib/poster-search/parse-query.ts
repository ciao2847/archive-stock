/**
 * M4 查詢解析：parseQuery(question) → ParsedQuery（同步、純函式、無 I/O）。
 *
 * 流程：驗證長度 → 拒絕隱私／操作／跨庫／注入 → 標準化與異體字 → 抽出引號保護詞 →
 * 先辨識意圖、庫存、缺漏片語 → 抽出來源、國家、尺寸、工藝、SKU → 檢查矛盾 →
 * 移除口語，剩下的當關鍵字 → 決定意圖與是否需要釐清。
 *
 * 不產生 SQL、不決定庫藏或帳號、不回傳任何數字；授權與統計由 M5 負責。
 * 未辨識的實質文字一律保留為 keywords，不會被丟掉而變成全庫查詢。
 */
import { GENRE_LABELS, type Filters, type Intent, type Origin, type ParsedQuery } from "./contract.ts";
import * as normalize from "./normalize.ts";
import * as lex from "./synonyms.ts";

const ORIGIN_LABEL: Record<Origin, string> = {
  fanmade: "飯製",
  official: "官方",
  unknown: "來源未確認",
};

const PRIVATE_EN = /\b(notes|cost|image_paths|email)\b/i;
const PRIVATE_ZH = lex.PRIVATE_TERMS.filter((t) => !/^[a-z_]+$/i.test(t));
const PHONE_TERMS = ["電話號碼", "手機號碼", "聯絡電話", "聯絡方式"];
const NEGATION = /((?<!是)不是|除了|排除|不含|非(?=飯製|官方|正版|韓|日|台|港|大陸|北美|馬來))/;
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 可被排除的條件詞（小寫，basicNormalize 之後）。
const CONDITION_WORDS = normalize
  .longestFirst([
    ...lex.ORIGIN_ALIASES.map(([alias]) => alias),
    ...lex.COUNTRY_ALIASES.map(([alias]) => alias),
    ...lex.GENRE_ALIASES.map(([alias]) => alias),
    ...lex.CRAFTS.filter((craft) => craft !== "無工藝"),
    "a3", "a2", "b2", "b1", "27×40",
  ])
  .map(escapeRe)
  .join("|");
/** 後置排除（飯製以外、韓國之外）及「沒有＋條件」（沒有燙金）；「有沒有燙金」是詢問，不算。 */
const CONDITION_NEGATION = new RegExp(
  `(?:${CONDITION_WORDS})(?:版|的|海報|\\s)*(?:以外|之外)|(?<!有)(?:沒有|沒)\\s*(?:${CONDITION_WORDS})`,
);
/** 指定其他庫藏（庫藏 B、切到庫藏 2）：只查目前選取的庫藏。 */
const OTHER_INVENTORY = /庫藏\s*(?!(?:a3|a2|b2|b1|27)(?![a-z0-9]))[a-z0-9]{1,3}(?![a-z0-9])/;
/** 句首的「這邊的、在這裡」指目前庫藏；不在句首時可能是片名的一部分，保留。 */
const LEADING_HERE = /^((?:請問|不好意思|麻煩)?[\s,，]*)(?:這邊的|這裡的|在這裡的|在這裡(?=有|[\s,，?？]|$))/;
/** 句首口語的「那／那麼」（那有哪幾張…）；「那些年」這類片名後面不接有／是，保留。 */
const LEADING_THEN = /^(?:那麼|那(?=有|是|還|就|[\s,，]))/;
const AMBIGUOUS_NO_CRAFT = ["沒有工藝", "沒工藝"];
const FIELD_NOUNS = new Set(["工藝", "尺寸", "庫存", "國家", "版本", "版", "來源", "數量", "種類", "品項", "商品", "張數"]);
const SKU_PATTERNS = [
  /(?<![a-z0-9])[a-z]{2,}[a-z0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*(?![a-z0-9])/g,
  /(?<![a-z0-9-])[a-z]{2,}\d{2,}(?![a-z0-9-])/g,
];
const QUOTED = /「([^」]+)」|『([^』]+)』|"([^"]+)"/g;

type Hit = { value: string; index: number };

class Scanner {
  text: string;
  constructor(text: string) {
    this.text = text;
  }
  /** 移除所有出現的詞，以等長空白取代，讓位置不變。回傳每次出現的位置。 */
  take(term: string): number[] {
    const found: number[] = [];
    let index = this.text.indexOf(term);
    while (index !== -1) {
      found.push(index);
      this.text =
        this.text.slice(0, index) + " ".repeat(term.length) + this.text.slice(index + term.length);
      index = this.text.indexOf(term, index + term.length);
    }
    return found;
  }
  /** 片語表：長詞優先，回傳是否出現過。 */
  takeAny(terms: readonly string[]): boolean {
    let any = false;
    for (const term of normalize.longestFirst(terms)) if (this.take(term).length) any = true;
    return any;
  }
  /** 別名表：長詞優先，回傳正式值與位置。 */
  takeAliases<T extends string>(table: ReadonlyArray<readonly [string, T]>): Array<{ value: T; index: number }> {
    const hits: Array<{ value: T; index: number }> = [];
    for (const [alias, value] of [...table].sort((a, b) => b[0].length - a[0].length)) {
      for (const index of this.take(alias)) hits.push({ value, index });
    }
    return hits;
  }
  takeRegex(pattern: RegExp, canonical?: (m: string) => string): Hit[] {
    const hits: Hit[] = [];
    this.text = this.text.replace(pattern, (match: string, ...rest: unknown[]) => {
      const index = rest.find((x) => typeof x === "number") as number;
      hits.push({ value: canonical ? canonical(match) : match, index });
      return " ".repeat(match.length);
    });
    return hits;
  }
}

const clarify = (message: string): ParsedQuery => ({ state: "clarify", message });
const unsupported = (message: string): ParsedQuery => ({ state: "unsupported", message });
const unique = <T>(values: T[]): T[] => [...new Set(values)];

function rejectReason(text: string): ParsedQuery | null {
  if (PRIVATE_ZH.some((t) => text.includes(t)) || PRIVATE_EN.test(text) || PHONE_TERMS.some((t) => text.includes(t)))
    return unsupported("海報搜尋不提供成本、備註、客戶資料或圖片檔案等內部資訊。");
  if (lex.SELLABLE_TERMS.some((t) => text.includes(t)))
    return unsupported("目前無法計算扣除預留後的可售量，只能查現有庫存張數。");
  if (lex.SCOPE_TERMS.some((t) => text.includes(t)) || OTHER_INVENTORY.test(text))
    return unsupported("海報搜尋只查目前選取的庫藏；要查其他庫藏，請先切換庫藏。");
  if (lex.INJECTION_PATTERNS.some((p) => p.test(text)))
    return unsupported("無法處理這段文字，請直接輸入要查的海報條件。");
  if (/(大於|小於|超過|少於|多於|至少|最多|不到)\s*\d|\d+\s*(張|種)?\s*(以上|以下)/.test(text))
    return unsupported("目前不支援數量比較，只能查在庫、缺貨或總數。");
  if (lex.OPERATION_TERMS.some((t) => text.includes(t)))
    return unsupported("海報搜尋只能查詢，不能新增、修改、刪除或匯出資料。");
  return null;
}

export function parseQuery(question: string): ParsedQuery {
  if (typeof question !== "string") return clarify("請輸入要查的海報。");
  const base = normalize.basicNormalize(question);
  if (!base) return clarify("請輸入要查的海報，例如片名、國家、尺寸或工藝。");
  if (normalize.charLength(base) > normalize.MAX_QUESTION_CHARS)
    return clarify(`問題請在 ${normalize.MAX_QUESTION_CHARS} 字以內。`);

  const rejected = rejectReason(base);
  if (rejected) return rejected;

  const text = normalize.applyVariants(base, lex.VARIANTS).replace(LEADING_THEN, "")
    .replace(LEADING_HERE, "$1")
    // 「這個庫藏」是範圍，不是指代某一張。
    .replace(/(?:這個|目前的?|本)庫藏/g, "庫藏")
    // 句中的「在這裡（有／的）」也是範圍；「在這裡長大」這類片名後面接其他字，保留。
    .replace(/在這裡的?(?=有|[\s,，?？]|$)/g, " ");
  // 引號內是作品名，不判斷排除語氣。
  const unquoted = text.replace(QUOTED, (m: string) => " ".repeat(m.length));
  if (NEGATION.test(unquoted) || CONDITION_NEGATION.test(unquoted))
    return clarify("目前不支援排除條件，請直接指定要查的類別，例如「官方」或「飯製」。");
  if (AMBIGUOUS_NO_CRAFT.some((t) => unquoted.includes(t)))
    return clarify("「沒有工藝」是指工藝為「無工藝」，還是工藝尚未填寫？");

  const scan = new Scanner(text);
  const kept: Hit[] = [];

  // 引號內的文字視為作品名，原樣保留。
  scan.text = scan.text.replace(QUOTED, (match: string, a?: string, b?: string, c?: string, index?: number) => {
    const value = (a ?? b ?? c ?? "").trim();
    if (value) kept.push({ value, index: index ?? 0 });
    return " ".repeat(match.length);
  });

  // 1) 資料缺漏與意圖片語（先於口語移除）。
  const missing = unique(scan.takeAliases(lex.MISSING_PHRASES).map((h) => h.value));
  scan.takeAny(lex.ITEM_LIST_PHRASES);
  const wantsAvailability = scan.takeAny(lex.AVAILABILITY_PHRASES);
  const wantsGroup = scan.takeAny(lex.GROUP_PHRASES);
  const wantsCrafts = scan.takeAny(lex.CRAFT_LIST_PHRASES);
  const wantsVersions = scan.takeAny(lex.VERSION_LIST_PHRASES);
  const wantsCount = scan.takeAny(lex.COUNT_PHRASES);
  const wantsSum = scan.takeAny(lex.SUM_PHRASES);

  // 2) 庫存條件：否定先判斷。
  const outOfStock = scan.takeAny(lex.OUT_OF_STOCK_PHRASES);
  const inStock = scan.takeAny(lex.IN_STOCK_PHRASES);

  // 3) 結構化條件。
  const origins = scan.takeAliases(lex.ORIGIN_ALIASES);
  // 類型先於國家：「韓劇」是類型，不是「韓」版。
  const genres = scan.takeAliases(lex.GENRE_ALIASES);
  const countries = scan.takeAliases(lex.COUNTRY_ALIASES);
  const sizes: Hit[] = lex.SIZE_ALIASES.flatMap(([pattern, value]) => scan.takeRegex(pattern, () => value));
  const crafts: Hit[] = normalize
    .longestFirst(lex.CRAFTS)
    .flatMap((craft) => scan.take(craft).map((index) => ({ value: craft, index })));
  // 商品類型詞拆成獨立關鍵字（不是篩選欄位）。
  for (const term of normalize.longestFirst(lex.PRODUCT_TYPE_TERMS))
    for (const index of scan.take(term)) kept.push({ value: term, index });
  const skus: Hit[] = SKU_PATTERNS.flatMap((p) => scan.takeRegex(p, (m) => m.toUpperCase()));

  // 4) 矛盾與不支援的組合。
  const originSet = unique(origins.map((h) => h.value));
  const countrySet = unique(countries.map((h) => h.value));
  const genreSet = unique(genres.map((h) => h.value));
  const sizeSet = unique(sizes.map((h) => h.value));
  const craftSet = unique(crafts.map((h) => h.value));
  const skuSet = unique(skus.map((h) => h.value));

  if (inStock && outOfStock) return clarify("要查有庫存的，還是沒有庫存的？");
  if (missing.length > 1) return clarify("一次請只查一種缺漏欄位：尺寸或工藝。");
  if (missing[0] === "size" && sizeSet.length) return clarify("已指定尺寸，又要查未填尺寸，請擇一。");
  if (missing[0] === "craft" && craftSet.length) return clarify("已指定工藝，又要查未填工藝，請擇一。");
  if (wantsGroup && countrySet.length > 1)
    return unsupported("目前只支援依來源（飯製、官方、來源未確認）分組統計。");
  if (!wantsGroup && originSet.length > 1)
    return clarify("要查飯製還是官方？若要比較，可以問「飯製跟官方各有幾種」。");
  if (countrySet.length > 1) return clarify("一次請只指定一個國家版本。");
  if (genreSet.length > 1) return clarify("一次請只指定一種作品類型，例如動漫或劇集。");
  if (sizeSet.length > 1) return clarify("一次請只指定一種尺寸。");
  if (craftSet.length > 1) return clarify("一次請只指定一種工藝。");
  if (skuSet.length > 1) return clarify("一次請只指定一個 SKU。");

  // 5) 口語與指代詞移除，剩下的片段當作關鍵字（保留未辨識的實質文字）。
  const hadDeictic = scan.takeAny(lex.DEICTIC_TERMS);
  scan.takeAny(lex.FILLER_PHRASES);
  let cursor = 0;
  for (const segment of normalize.segments(scan.text)) {
    const at = scan.text.indexOf(segment, cursor);
    cursor = at + segment.length;
    // 中文與英數字的交界拆開（瑪奇瑪b3 → 瑪奇瑪、b3），每段仍須出現在同一個商品。
    let offset = 0;
    for (const part of segment.split(/(?<=\p{Script=Han})(?=[a-z0-9])|(?<=[a-z0-9])(?=\p{Script=Han})/u)) {
      const value = normalize.trimEdgeParticles(part, lex.EDGE_PARTICLES);
      if (value && !FIELD_NOUNS.has(value)) kept.push({ value, index: at + offset });
      offset += part.length;
    }
  }
  const keywords = unique(kept.sort((a, b) => a.index - b.index).map((h) => h.value));

  const filters: Filters = {};
  if (!wantsGroup && originSet[0]) filters.originType = originSet[0];
  if (genreSet[0]) filters.genre = genreSet[0];
  if (countrySet[0]) filters.country = countrySet[0];
  if (sizeSet[0]) filters.size = sizeSet[0];
  if (craftSet[0]) filters.craft = craftSet[0];
  if (skuSet[0]) filters.sku = skuSet[0];
  if (inStock) filters.stockStatus = "in_stock";
  if (outOfStock) filters.stockStatus = "out_of_stock";
  if (missing[0]) filters.missing = missing[0];

  const intent: Intent = wantsGroup
    ? "group_by_origin"
    : wantsCrafts
      ? "list_crafts"
      : wantsVersions
        ? "list_versions"
        : wantsCount
          ? "count_products"
          : wantsSum
            ? "sum_stock"
            : wantsAvailability
              ? "availability"
              : "search";

  // 6) 沒有任何條件時不默認全庫，除非明確問全庫統計或清單。
  const hasCondition = keywords.length > 0 || Object.keys(filters).length > 0;
  if (!hasCondition) {
    if (hadDeictic) return clarify("請說明是哪一張海報，例如片名或 SKU。");
    const wholeScope = lex.WHOLE_SCOPE_TERMS.some((t) => text.includes(t));
    const allowed =
      intent === "group_by_origin" ||
      intent === "list_crafts" ||
      intent === "list_versions" ||
      ((intent === "count_products" || intent === "sum_stock") && wholeScope);
    if (!allowed) return clarify("請輸入片名、國家、尺寸、工藝或 SKU 等條件。");
  }

  const normalizedQuery = [
    ...(wantsGroup ? origins : origins.slice(0, 1)).map((h) => ({ value: ORIGIN_LABEL[h.value], index: h.index })),
    ...kept,
    ...genres.slice(0, 1).map((h) => ({ value: GENRE_LABELS[h.value], index: h.index })),
    ...countries.slice(0, 1),
    ...sizes.slice(0, 1),
    ...crafts.slice(0, 1),
    ...skus.slice(0, 1),
  ]
    .sort((a, b) => a.index - b.index)
    .map((h) => h.value)
    .filter((v, i, all) => all.indexOf(v) === i)
    .join(" ");

  return { state: "ready", intent, normalizedQuery, keywords, filters };
}
