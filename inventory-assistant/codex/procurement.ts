import { z } from "zod";
import type { Batch } from "./report.ts";
const integer = z.number().int().nonnegative();
const schema = z.object({
  current: z.object({
    id: z.string(),
    number: integer,
    productTotals: z.array(
      z.object({
        sku: z.string(),
        craft: z.string(),
        quantity: integer,
        paidQuantity: integer,
      }),
    ),
  }),
  history: z.array(
    z.object({ id: z.string(), number: integer, closedAt: z.string() }),
  ),
  selected: z.object({
    id: z.string(),
    number: integer,
    status: z.enum(["open", "closed"]),
    closedAt: z.string().nullable(),
    lines: z.array(
      z.object({ sku: z.string(), craft: z.string(), quantity: integer }),
    ),
  }),
});
type Rpc = (
  name: "get_claim_procurement",
  args: {
    p_owner_id: string;
    p_form_id: number;
    p_round_id: string | null;
    p_history_page: 1;
  },
) => PromiseLike<{ data: unknown; error: unknown }>;
// Bind rpc only to the server's authenticated user client after scope authorization.
export async function batches(
  rpc: Rpc,
  owner: string,
  form: number,
  history: boolean,
) {
  async function get(round: string | null) {
    const { data, error } = await rpc("get_claim_procurement", {
      p_owner_id: owner,
      p_form_id: form,
      p_round_id: round,
      p_history_page: 1,
    });
    if (error) throw Error("report unavailable");
    return schema.parse(data);
  }
  const first = await get(null);
  if (
    first.selected.id !== first.current.id ||
    first.selected.status !== "open"
  )
    throw Error("round mismatch");
  const current: Batch = {
    number: first.current.number,
    lines: first.current.productTotals,
  };
  const last = first.history[0];
  if (!history || !last) return { current };
  const second = await get(last.id);
  const r = second.selected;
  if (
    second.current.id !== first.current.id ||
    second.history[0]?.id !== last.id ||
    r.id !== last.id ||
    r.status !== "closed" ||
    r.number !== last.number ||
    !r.closedAt ||
    r.closedAt !== last.closedAt
  )
    throw Error("round changed");
  return {
    current,
    previous: {
      number: r.number,
      closedAt: r.closedAt,
      lines: r.lines.map((l) => ({ ...l, paidQuantity: l.quantity })),
    },
  };
}
