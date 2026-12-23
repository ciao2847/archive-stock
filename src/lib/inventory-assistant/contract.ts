// V1. Domain identifiers are not permissions. The server derives allowed/available.
export const questions = {
  "customer.purchases": "他買過哪些商品？",
  "customer.payments": "他的付款進度如何？",
  "customer.shipping": "他有哪些訂單待出貨？",
  "customer.itemOrders": "這些商品是他哪筆訂單買的？",
  "order.items": "這筆訂單有哪些商品？",
  "order.balance": "這筆訂單還差多少付款？",
  "order.packing": "這筆訂單包貨到哪裡了？",
  "procurement.current": "本批可叫貨多少件？",
  "procurement.unpaid": "哪些品項還沒付清？",
  "procurement.previous": "上一批各品項叫了多少？",
  "character.products": "這個角色有哪些商品？",
  "character.stock": "這個角色哪些款式還有現貨？",
  "character.works": "這個角色出現在哪些作品？",
  "work.products": "這部作品有哪些商品？",
  "work.characters": "這部作品有哪些已確認的角色？",
  "work.stock": "這部作品有哪些現貨？",
  "product.stock": "這款商品還有多少現貨？",
  "product.locations": "這款商品放在哪些儲位？",
  "product.variants": "這款商品有哪些版本？",
  "inventory.available": "目前有哪些商品在庫？",
  "inventory.empty": "哪些商品已缺貨？",
  "inventory.fanmade": "飯製商品有幾種在庫？",
  "orders.pending": "有哪些訂單等候包貨？",
  "orders.unpaid": "有哪些訂單還沒付清？",
  "orders.today": "今天有幾筆有效訂單？",
  "orders.byItem": "這款商品在哪些訂單裡？",
  "finance.period": "本期已結帳金額是多少？",
  "finance.unsettled": "有哪些訂單尚未結算？",
  "finance.history": "上期結算結果如何？",
} as const;
export type Action = keyof typeof questions;
export type Domain = Action extends infer K
  ? K extends `${infer D}.${string}`
    ? D
    : never
  : never;
export type Subject =
  | "customer"
  | "order"
  | "procurement"
  | "character"
  | "work"
  | "product";
export type Suggestion = { action: Action; question: string };
export type Context = {
  page: Domain;
  selected: readonly Subject[];
  last?: Action;
  outcome?: "ok" | "empty" | "clarify";
};
export type Plan =
  | {
      state: "ready";
      action: Action;
      subject: "selected" | "explicit" | "none";
      terms: string[];
      period?: "today" | "current" | "previous";
    }
  | { state: "delegate_inventory" }
  | { state: "clarify" | "unsupported"; message: string };
export type ParseQuestion = (question: string, context: Context) => Plan;
export type RankActions = (
  context: Context,
  candidates: readonly Action[],
) => Action[];
// Server only. Never accept these sets from a browser or a model.
export type RecommendationInput = Context & {
  authorized: boolean;
  allowed: ReadonlySet<Action>;
  available: ReadonlySet<Action>;
};
