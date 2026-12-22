// M4/M5 v1. Shared types only. Scope and identity are resolved outside parsing.
export type Origin = "fanmade" | "official" | "unknown";
export type Intent =
  | "search"
  | "count_products"
  | "sum_stock"
  | "availability"
  | "list_versions"
  | "list_crafts"
  | "group_by_origin";

export type Filters = {
  originType?: Origin;
  country?: string;
  size?: string;
  craft?: string;
  sku?: string;
  stockStatus?: "in_stock" | "out_of_stock";
  missing?: "size" | "craft";
};

export type ParsedQuery =
  | {
      state: "ready";
      intent: Intent;
      normalizedQuery: string;
      keywords: string[];
      filters: Filters;
    }
  | { state: "clarify" | "unsupported"; message: string };

export type ParseQuery = (question: string) => ParsedQuery;

export type Totals = {
  totalProducts: number;
  totalStock: number;
};

export type PosterCard = {
  id: string; // Request-local S1 to S20
  title: string;
  sku: string | null;
  text: string;
  stock: number;
};

export type SearchResult =
  | (Totals & {
      state: "ok" | "no_results";
      intent: Intent;
      filters: Filters;
      answer: string;
      returnedProducts: number;
      sources: PosterCard[];
      groups?: Record<Origin, Totals>;
      crafts?: string[];
      missingCraftProducts?: number;
    })
  | { state: "clarify" | "unsupported"; message: string };
// Authorization and service errors stay in the existing HTTP error contract.
