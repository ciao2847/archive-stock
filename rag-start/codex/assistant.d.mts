import type { AnswerResult, Source } from "../claude/answer";
export type Result = AnswerResult & {
  searchMode: string;
  sources: (Source & {
    originalId: string;
    sku: string | null;
    kind: string;
    href: string;
  })[];
};
export type Row = {
  kind: string;
  original_id: string;
  sku: string | null;
  title: string;
  body: string;
  semantic: boolean;
};
export function ask(
  question: string,
  signal: AbortSignal,
  lookup: (
    tokens: string[],
    revision: string | null,
    q: string | null,
  ) => Promise<Row[]>,
): Promise<Result | null>;
