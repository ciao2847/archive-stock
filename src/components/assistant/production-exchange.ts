import { SENSITIVE_MESSAGE } from "../../lib/inventory-assistant/sensitive.ts";
import type { Exchange, Reply, RequestInput } from "./AssistantReport";

type Subject = { kind: string; id: string };
type Context = {
  subject?: Subject;
  last?: string;
  outcome?: string;
  /** 出現選項時，選完要接著查的 action。 */
  pending?: string;
  next?: number;
  unshipped?: boolean;
  expires?: number;
};

/**
 * 正式站：伺服器不保存對話，上一題的對象與 action 只放在這個記憶體物件裡，
 * 關閉助理或清空對話就丟掉；不寫入網址、localStorage 或紀錄。
 */
export function productionExchange(
  inventory: string,
  page = "inventory",
  initialSuggestions?: Reply["suggestions"],
): Exchange {
  let context: Context = {};
  let generation = 0;
  return async (input: RequestInput, signal?: AbortSignal): Promise<Reply> => {
    const turn = ++generation;
    if ("clear" in input) {
      context = {};
      return { state: "open", suggestions: [] };
    }
    if ("open" in input || Date.now() >= (context.expires ?? Infinity))
      context = {};
    // Fixed templates from the authenticated account response. Clicks always go through the API.
    if ("open" in input && initialSuggestions)
      return { state: "open", suggestions: initialSuggestions };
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
      body = {
        inventory,
        action: input.action,
        subject: context.subject,
        last: context.last,
      };
    else if ("choice" in input) {
      const [kind, ...rest] = input.choice.split(":");
      if (!context.pending || !kind || !rest.length)
        return {
          state: "clarify",
          message: "請重新輸入問題。",
          suggestions: [],
        };
      body = {
        inventory,
        action: context.pending,
        subject: { kind, id: rest.join(":") },
      };
    } else if ("next" in input) {
      if (!context.last || !context.next)
        return { state: "clarify", message: "請重新查詢。", suggestions: [] };
      body = {
        inventory,
        subject: context.subject,
        action: context.last,
        offset: context.next,
        unshipped: context.unshipped,
      };
    }
    body.page = page;
    const previous = context;
    context = {};
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const payload = await response.json().catch(() => null);
    signal?.throwIfAborted();
    if (turn !== generation) throw new DOMException("Stale", "AbortError");
    if (response.status === 401 || response.status === 403)
      return {
        state: "denied",
        message: payload?.error || "無法讀取此庫藏，請重新登入或切換庫藏。",
        suggestions: [],
      };
    if (!response.ok || !payload?.success)
      throw new Error(payload?.error || "查詢服務暫時無法使用");
    const reply = payload.data as Reply & {
      subject?: Subject;
      action?: string;
      unshipped?: boolean;
    };
    if (reply.state === "unsupported" && reply.message === SENSITIVE_MESSAGE) {
      context = previous;
      return reply;
    }
    context.expires = Date.now() + 300000;
    context.next = reply.next ?? undefined;
    context.unshipped = reply.unshipped;
    if (reply.subject)
      context.subject = { kind: reply.subject.kind, id: reply.subject.id };
    if (reply.action) context.last = reply.action;
    // 尚未開放、需要釐清的回答沒有 action：伺服器保留了同一個對象時，上一題也一起保留。
    else if (
      reply.subject &&
      previous.subject?.kind === reply.subject.kind &&
      previous.subject.id === reply.subject.id
    ) {
      context.last = previous.last;
      context.outcome = previous.outcome;
    }
    if (["ok", "empty", "clarify"].includes(reply.state))
      context.outcome = reply.state;
    context.pending = reply.choices?.length ? reply.action : undefined;
    return reply;
  };
}
