import * as text from "../poster-search/normalize.ts";
import * as lex from "./lexicon.ts";
export function normalizeQuestion(question: string): string {
  const simplified = [...text.basicNormalize(question)]
    .map((c) => lex.SIMPLIFIED_CHARS[c] ?? c)
    .join("");
  return (
    text
      .applyVariants(simplified, lex.VARIANTS)
      // 「HD-FC09FD4625 -A1」：加購後綴前多打的空格併回單號。
      .replace(/(hd-[a-z0-9]{10})\s*-\s*(a\d{1,3})(?![a-z0-9])/giu, "$1-$2")
      .replace(/[?？!！。.~～]+$/u, "")
      .trim()
  );
}
