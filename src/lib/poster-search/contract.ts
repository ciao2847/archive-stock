// M4/M5 v1（以 search-upgrade/contract.ts 為基礎，另加作品類型 genre）. Shared types only. Scope and identity are resolved outside parsing.
export type Origin = "fanmade" | "official" | "unknown";
export type Intent =
  | "search"
  | "count_products"
  | "sum_stock"
  | "availability"
  | "list_versions"
  | "list_crafts"
  | "group_by_origin";

/** 作品類型：由 AI 事前標在作品上（private.work_genres），只在搜尋時使用。 */
export type Genre = "anime" | "movie" | "drama" | "other";
export const GENRE_LABELS: Record<Genre, string> = {
  anime: "動漫",
  movie: "電影",
  drama: "劇集",
  other: "其他",
};

export type Filters = {
  originType?: Origin;
  genre?: Genre;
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
  /** 商品分類（海報、吊飾、其他周邊…）；舊版 RPC 沒有這個欄位。 */
  category?: string;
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
