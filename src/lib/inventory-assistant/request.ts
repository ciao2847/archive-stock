import { z } from "zod";
import { questions } from "./contract.ts";
import { isSensitiveQuestion } from "./sensitive.ts";

const actions = Object.keys(questions) as [
  keyof typeof questions,
  ...(keyof typeof questions)[],
];
const action = z.enum(actions);
// 瀏覽器只帶回上一題的對象與 action；伺服器每次都重新驗證對象屬於這個庫藏。
export const input = z
  .object({
    inventory: z.uuid(),
    page: z
      .enum([
        "inventory",
        "orders",
        "procurement",
        "finance",
        "product",
        "customer",
        "order",
      ])
      .optional(),
    offset: z.number().int().min(0).max(1000000).multipleOf(20).optional(),
    unshipped: z.boolean().optional(),
    question: z.string().trim().min(1).max(500).optional(),
    action: action.optional(),
    subject: z
      .object({
        kind: z.enum(["customer", "order", "procurement", "product"]),
        id: z.string().trim().min(1).max(64),
      })
      .strict()
      .optional(),
    last: action.optional(),
    outcome: z.enum(["ok", "empty", "clarify"]).optional(),
  })
  .strict()
  .refine((v) => !(v.question && v.action), "question 與 action 只能擇一");

export function blockedInput(parsed: ReturnType<typeof input.safeParse>) {
  return (
    parsed.success &&
    !!parsed.data.question &&
    isSensitiveQuestion(parsed.data.question)
  );
}
