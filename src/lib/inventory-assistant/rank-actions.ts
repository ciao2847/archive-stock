/**
 * M6 下一題排序：只重新排列伺服器傳入的候選 action，不新增、不刪除。
 *
 * 只看目前頁面、上一題 action、已選對象的「種類」與上一題的結果狀態。
 * 不讀客人姓名、電話、金額、查詢結果內容或任何全域歷史；同一個 Context 與候選集合
 * 永遠得到同一個順序（輸入順序不影響結果）。
 *
 * 這是可解釋的情境規則，不是機率：explainRanking 會列出每一題的分數與理由。
 */

import { questions, type Action, type Context, type RankActions, type Subject } from "./contract.ts";

type Domain = Context["page"];
const CATALOG = Object.keys(questions) as Action[];
const SUBJECTS: readonly Domain[] = ["customer", "order", "procurement", "character", "work", "product"];
const domainOf = (action: Action) => action.split(".")[0] as Domain;
const isSubject = (d: Domain): d is Subject => SUBJECTS.includes(d);

/** 問完一題後最常接著問的（依業務流程，前面的較可能）。 */
export const FLOW: Readonly<Record<Action, readonly Action[]>> = {
  "customer.purchases": ["customer.payments", "customer.shipping", "order.items"],
  "customer.payments": ["customer.shipping", "order.balance", "customer.purchases"],
  "customer.shipping": ["order.packing", "customer.payments", "customer.purchases"],
  "customer.itemOrders": ["customer.shipping", "customer.payments", "customer.purchases"],
  "order.items": ["order.balance", "order.packing", "product.stock"],
  "order.balance": ["order.packing", "customer.payments", "order.items"],
  "order.packing": ["customer.shipping", "order.items", "order.balance"],
  "procurement.current": ["procurement.unpaid", "procurement.previous", "orders.unpaid"],
  "procurement.unpaid": ["procurement.current", "orders.unpaid", "procurement.previous"],
  "procurement.previous": ["procurement.current", "procurement.unpaid", "finance.history"],
  "character.products": ["character.stock", "character.works", "product.variants"],
  "character.stock": ["product.locations", "character.products", "character.works"],
  "character.works": ["work.products", "work.characters", "character.products"],
  "work.products": ["work.stock", "work.characters", "product.variants"],
  "work.characters": ["character.products", "work.products", "character.stock"],
  "work.stock": ["product.locations", "work.products", "work.characters"],
  "product.stock": ["product.locations", "product.variants", "inventory.empty"],
  "product.locations": ["product.stock", "product.variants", "inventory.available"],
  "product.variants": ["product.stock", "product.locations", "character.products"],
  "inventory.available": ["inventory.empty", "inventory.fanmade", "product.locations"],
  "inventory.empty": ["procurement.current", "inventory.available", "inventory.fanmade"],
  "inventory.fanmade": ["inventory.available", "inventory.empty", "orders.pending"],
  "orders.pending": ["orders.unpaid", "order.packing", "orders.today"],
  "orders.unpaid": ["order.balance", "customer.payments", "finance.unsettled"],
  "orders.today": ["orders.pending", "orders.unpaid", "finance.period"],
  "orders.byItem": ["orders.pending", "orders.unpaid", "product.stock"],
  "finance.period": ["finance.unsettled", "finance.history", "orders.unpaid"],
  "finance.unsettled": ["orders.unpaid", "finance.period", "finance.history"],
  "finance.history": ["finance.period", "finance.unsettled", "procurement.previous"],
};

/** 剛開啟、還沒問任何問題時，每個頁面依序推薦的題目。 */
export const PAGE_START: Readonly<Record<Domain, readonly Action[]>> = {
  customer: ["customer.purchases", "customer.payments", "customer.shipping"],
  order: ["order.items", "order.balance", "order.packing"],
  procurement: ["procurement.current", "procurement.unpaid", "procurement.previous"],
  character: ["character.products", "character.stock", "character.works"],
  work: ["work.products", "work.stock", "work.characters"],
  product: ["product.stock", "product.locations", "product.variants"],
  inventory: ["inventory.available", "inventory.empty", "inventory.fanmade"],
  orders: ["orders.pending", "orders.unpaid", "orders.today"],
  finance: ["finance.period", "finance.unsettled", "finance.history"],
};

/**
 * 頁面上還沒選對象（或沒有該領域權限）時，用來補位的同權限通用題，依頁面排序。
 * 客人、訂單、叫貨、帳務頁補訂單總覽，不補庫存題。
 */
export const PAGE_FALLBACK: Readonly<Partial<Record<Domain, readonly Action[]>>> = {
  customer: ["orders.unpaid", "orders.pending", "orders.today"],
  order: ["orders.pending", "orders.unpaid", "orders.today"],
  procurement: ["orders.unpaid", "orders.pending", "inventory.empty"],
  finance: ["orders.unpaid", "orders.pending", "orders.today"],
  character: ["inventory.available", "inventory.empty", "inventory.fanmade"],
  work: ["inventory.available", "inventory.empty", "inventory.fanmade"],
  product: ["inventory.available", "inventory.empty", "inventory.fanmade"],
};

/** A 的結果是 B 的前提：A 沒有結果時，B 也不會有（例如沒買過就沒有付款紀錄）。 */
const NEEDS: Partial<Record<Action, Action>> = {
  "customer.payments": "customer.purchases",
  "customer.shipping": "customer.purchases",
  "character.stock": "character.products",
  "work.stock": "work.products",
  "product.locations": "product.stock",
  "procurement.unpaid": "procurement.current",
};

/** 上一題沒有結果時，改看較寬的範圍。 */
const BROADER: Partial<Record<Action, readonly Action[]>> = {
  "customer.purchases": ["orders.today", "orders.pending"],
  "customer.payments": ["customer.purchases", "customer.shipping"],
  "customer.shipping": ["customer.payments", "customer.purchases"],
  "order.items": ["order.balance", "orders.today"],
  "procurement.current": ["procurement.previous", "orders.unpaid"],
  "procurement.unpaid": ["procurement.current", "procurement.previous"],
  "procurement.previous": ["procurement.current"],
  "character.products": ["character.works", "inventory.available"],
  "character.stock": ["character.products", "inventory.available"],
  "character.works": ["character.products"],
  "work.products": ["work.characters", "inventory.available"],
  "work.stock": ["work.products", "inventory.available"],
  "work.characters": ["work.products"],
  "product.stock": ["product.variants", "inventory.available"],
  "product.locations": ["product.stock", "product.variants"],
  "product.variants": ["product.stock"],
  "inventory.available": ["inventory.empty"],
  "inventory.empty": ["inventory.available"],
  "inventory.fanmade": ["inventory.available"],
  "orders.pending": ["orders.unpaid", "orders.today"],
  "orders.unpaid": ["orders.pending", "finance.unsettled"],
  "orders.today": ["orders.pending", "orders.unpaid"],
  "finance.period": ["finance.history", "finance.unsettled"],
  "finance.unsettled": ["finance.period", "finance.history"],
  "finance.history": ["finance.period"],
};

const SUBJECT_NAME: Record<Subject, string> = {
  customer: "客人",
  order: "訂單",
  procurement: "叫貨表單",
  character: "角色",
  work: "作品",
  product: "商品",
};

export type RankedAction = { action: Action; score: number; reasons: string[] };

/** 每個候選的分數與理由（由高到低）。 */
export function explainRanking(context: Context, candidates: readonly Action[]): RankedAction[] {
  const selected = new Set<Subject>(context.selected);
  const unique = CATALOG.filter((id) => candidates.includes(id));

  // 上一題的對象已不在選取中（切換、清空）時，不沿用上一題的流程。
  let last = context.last && context.last in questions ? context.last : undefined;
  let dropped = "";
  if (last && isSubject(domainOf(last)) && !selected.has(domainOf(last) as Subject)) {
    dropped = `上一題的${SUBJECT_NAME[domainOf(last) as Subject]}已不在選取中，不沿用上一題`;
    last = undefined;
  }
  if (last && context.outcome === "clarify") {
    dropped = "上一題還沒釐清，依目前頁面推薦";
    last = undefined;
  }
  const empty = last !== undefined && context.outcome === "empty";
  const flow = last ? FLOW[last] : [];
  const broader = empty && last ? BROADER[last] ?? [] : [];
  const start = PAGE_START[context.page] ?? [];

  const ranked = unique.map((action) => {
    const reasons: string[] = [];
    let score = 0;
    const d = domainOf(action);
    if (action === context.last) {
      score -= 100;
      reasons.push("剛問過");
    }
    if (last && !empty) {
      const i = flow.indexOf(action);
      if (i >= 0) {
        score += 10 - 2 * i;
        reasons.push(`常接在「${questions[last]}」之後`);
      } else if (d === domainOf(last) && isSubject(d) && action !== last) {
        score += 2;
        reasons.push(`延續同一個${SUBJECT_NAME[d]}`);
      }
    }
    if (empty && last) {
      const i = broader.indexOf(action);
      if (i >= 0) {
        score += 6 - i;
        reasons.push("上一題沒有結果，改看較寬的範圍");
      }
      if (NEEDS[action] === last) {
        score -= 6;
        reasons.push("上一題沒有結果，這題通常也不會有");
      }
      if (d === domainOf(last) && action !== last && NEEDS[action] !== last) score += 1;
    }
    const fb = last ? -1 : (PAGE_FALLBACK[context.page] ?? []).indexOf(action);
    if (fb >= 0) {
      // 低於頁面固定題（4 分起），只在頁面題無法提供時浮上來。
      score += 2.5 - fb * 0.3;
      reasons.push("頁面尚未選取對象時的通用題");
    }
    const s = start.indexOf(action);
    if (s >= 0) {
      score += last ? 1 - s * 0.3 : 4 - s * 0.5;
      reasons.push("符合目前頁面");
    } else if (d === context.page) {
      score += 1;
      reasons.push("符合目前頁面");
    }
    if (isSubject(d)) {
      if (selected.has(d)) {
        score += 1;
        reasons.push(`已選取${SUBJECT_NAME[d]}`);
      } else {
        score -= 8;
        reasons.push(`需要先選${SUBJECT_NAME[d]}`);
      }
    }
    if (!reasons.length) reasons.push("同權限的通用問題");
    return { action, score: Math.round(score * 10) / 10, reasons };
  });
  // 分數相同時依契約順序，讓結果與輸入順序無關。
  ranked.sort((a, b) => b.score - a.score || CATALOG.indexOf(a.action) - CATALOG.indexOf(b.action));
  if (dropped && ranked.length) ranked[0].reasons.unshift(dropped);
  return ranked;
}

export const rankActions: RankActions = (context, candidates) =>
  explainRanking(context, candidates).map((r) => r.action);
