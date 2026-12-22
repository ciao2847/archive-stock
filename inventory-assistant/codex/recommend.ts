import {
  questions,
  type Action,
  type RecommendationInput,
  type RankActions,
  type Suggestion,
} from "../contract.ts";

const catalog = Object.keys(questions) as Action[];
const domain = (id: Action) => id.split(".")[0];
const general = new Set(["inventory", "orders", "finance"]);
const related: Partial<Record<Action, Action[]>> = {
  "customer.purchases": ["customer.payments", "customer.shipping"],
  "procurement.current": ["procurement.unpaid", "procurement.previous"],
  "character.products": ["character.stock", "character.works"],
  "work.products": ["work.stock", "work.characters"],
  "product.stock": ["product.locations", "product.variants"],
  "inventory.available": ["inventory.empty", "inventory.fanmade"],
};

// input must be constructed afresh from the current server-side session.
export function recommend(
  input: RecommendationInput,
  rank?: RankActions,
): Suggestion[] {
  if (!input.authorized) return [];
  const { page, selected, last, outcome } = input;
  const eligible = catalog.filter(
    (id) =>
      id !== last &&
      input.allowed.has(id) &&
      input.available.has(id) &&
      (general.has(domain(id)) || selected.some((s) => s === domain(id))),
  );
  const next = last ? related[last] ?? [] : [];
  const score = (id: Action) =>
    (domain(id) === page ? 4 : 0) +
    (last && domain(last) === domain(id) ? 5 : 0) +
    (next.includes(id) ? 3 - next.indexOf(id) : 0) +
    (outcome === "empty" && domain(id) === "inventory" ? 2 : 0);
  const fallback = eligible.slice().sort((a, b) => score(b) - score(a));
  const ranked =
    rank?.({ page, selected, last, outcome }, fallback.slice()) ?? fallback;
  const safe = new Set(eligible);
  return [...new Set([...ranked, ...fallback])]
    .filter((id) => safe.has(id))
    .slice(0, 3)
    .map((action) => ({ action, question: questions[action] }));
}
