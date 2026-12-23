export type OrderSourceFilter =
  | "all"
  | "general"
  | "stall"
  | "claim"
  | "bundle";

export function getOrderSourceFilter(value: string | null): OrderSourceFilter {
  return value === "general" ||
    value === "stall" ||
    value === "claim" ||
    value === "bundle"
    ? value
    : "all";
}

export function getOrdersPath(source: OrderSourceFilter, orderNo?: string) {
  const params = new URLSearchParams();
  if (source !== "all") params.set("source", source);
  if (source === "stall" && orderNo) params.set("order", orderNo);
  const query = params.toString();
  return `/orders${query ? `?${query}` : ""}`;
}

export type PackingAddon = { orderNo: string; packageNo: string };

// 包貨時加購另開的訂單，備註由資料庫寫入（packing_addon_checkout）。
const PACKING_ADDON = /^包貨追加｜原訂單 (\S+)｜包裹 (\S+)/;

/** 包貨追加訂單的原訂單與包裹編號；其他訂單回 null。 */
export function getPackingAddon(
  notes: string | null | undefined,
): PackingAddon | null {
  const match = notes?.match(PACKING_ADDON);
  return match ? { orderNo: match[1], packageNo: match[2] } : null;
}

export function getOrderSource(notes: string | null | undefined) {
  return notes === "攤位掃碼結帳" ? "stall" : "general";
}
