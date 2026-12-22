/**
 * M4 文字標準化：只正規化查詢與索引用的值，不覆寫原資料。
 * 純函式、無相依；詞表由呼叫端傳入（見 synonyms.ts），方便分開維護與測試。
 */

export const MAX_QUESTION_CHARS = 500;

/** 移除控制字元、零寬字元與雙向文字控制字元。 */
const INVISIBLE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/**
 * 基本清洗：NFKC（全形英數與標點轉半形，Ａ３→A3）、移除不可見字元、空白合併。
 * 英文字母一律轉小寫，比對時不分大小寫；尺寸與 SKU 會在解析時轉回正式寫法。
 */
export function basicNormalize(input: string): string {
  return input
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** 字元數（以 code point 計，emoji 算一個）。 */
export function charLength(input: string): number {
  return [...input].length;
}

/** 完整詞替換（異體字、錯字）。`guard` 符合緊接在後的文字時不替換。 */
export function applyVariants(
  text: string,
  variants: ReadonlyArray<{ from: string; to: string; guard?: RegExp }>,
): string {
  let out = text;
  for (const { from, to, guard } of variants) {
    let index = out.indexOf(from);
    while (index !== -1) {
      const after = out.slice(index + from.length);
      if (guard?.test(after)) {
        index = out.indexOf(from, index + from.length);
        continue;
      }
      out = out.slice(0, index) + to + after;
      index = out.indexOf(from, index + to.length);
    }
  }
  return out;
}

/** 長詞優先排序，避免「雷射」先吃掉「局部雷射」。 */
export function longestFirst<T extends string>(terms: readonly T[]): T[] {
  return [...terms].sort((a, b) => b.length - a.length);
}

/** 從文字中移除第一個出現的詞，回傳是否找到與剩餘文字（以空白隔開，避免前後黏成新詞）。 */
export function takeTerm(text: string, term: string): { found: boolean; rest: string; index: number } {
  const index = text.indexOf(term);
  if (index === -1) return { found: false, rest: text, index: -1 };
  return {
    found: true,
    index,
    rest: `${text.slice(0, index)} ${text.slice(index + term.length)}`,
  };
}

/** 把剩餘文字切成片段：以空白與標點為界。 */
export function segments(text: string): string[] {
  return text
    .split(/[\s,.!?;:、，。！？；：「」『』（）()[\]{}<>《》〈〉"'`~@#$%^&*+=|\\/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 只移除片段頭尾的單字助詞，片段中間保持原樣（保護作品名）。 */
export function trimEdgeParticles(segment: string, particles: readonly string[]): string {
  let s = segment;
  let changed = true;
  while (changed && s) {
    changed = false;
    for (const p of particles) {
      if (s.startsWith(p) && s.length > p.length) {
        s = s.slice(p.length);
        changed = true;
      }
      if (s.endsWith(p) && s.length > p.length) {
        s = s.slice(0, -p.length);
        changed = true;
      }
    }
  }
  // 整段只剩一個助詞時視為空。
  return particles.includes(s) ? "" : s;
}
