import type { Exchange, Reply, RequestInput } from "./AssistantReport";

type Subject = { kind: string; id: string };
type Context = {
  subject?: Subject;
  last?: string;
  outcome?: string;
  /** 出現選項時，選完要接著查的 action。 */
  pending?: string;
};

/**
 * 正式站：伺服器不保存對話，上一題的對象與 action 只放在這個記憶體物件裡，
 * 關閉助理或清空對話就丟掉；不寫入網址、localStorage 或紀錄。
 */
export function productionExchange(inventory: string): Exchange {
  let context: Context = {};
  return async (input: RequestInput, signal?: AbortSignal): Promise<Reply> => {
    if ("clear" in input) {
      context = {};
      return { state: "open", suggestions: [] };
    }
    if ("open" in input) context = {};
    let body: Record<string, unknown> = { inventory };
    if ("question" in input)
      body = {
        inventory,
        question: input.question,
        subject: context.subject,
        last: context.last,
        outcome: context.outcome,
      };
    else if ("action" in input)
      body = { inventory, action: input.action, subject: context.subject, last: context.last };
    else if ("choice" in input) {
      const [kind, ...rest] = input.choice.split(":");
      if (!context.pending || !kind || !rest.length)
        return { state: "clarify", message: "請重新輸入問題。", suggestions: [] };
      body = { inventory, action: context.pending, subject: { kind, id: rest.join(":") } };
    }
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 401 || response.status === 403)
      return {
        state: "denied",
        message: payload?.error || "無法讀取此庫藏，請重新登入或切換庫藏。",
        suggestions: [],
      };
    if (!response.ok || !payload?.success)
      throw new Error(payload?.error || "查詢服務暫時無法使用");
    const reply = payload.data as Reply & { subject?: Subject; action?: string };
    if (reply.subject) context.subject = { kind: reply.subject.kind, id: reply.subject.id };
    if (reply.action) context.last = reply.action;
    if (["ok", "empty", "clarify"].includes(reply.state)) context.outcome = reply.state;
    context.pending = reply.choices?.length ? reply.action : undefined;
    return reply;
  };
}
