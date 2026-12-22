import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Domain, Subject, RankActions } from "../contract.ts";
import { recommend } from "./recommend.ts";
import {
  active,
  entities,
  report,
  requirements,
  subjectOf,
  type Enabled,
  type Snapshot,
} from "./report.ts";

const ready = z
  .object({
    state: z.literal("ready"),
    action: z.string(),
    subject: z.enum(["none", "explicit", "selected"]),
    terms: z.array(z.string().trim().min(1).max(100)).max(2),
    period: z.enum(["today", "current", "previous"]).optional(),
  })
  .strict();
type Access = {
  user: string;
  session: string;
  scope: string;
  role: "staff" | "admin";
  revision: string;
  grants: readonly string[];
  verified: readonly Enabled[];
};
type Auth = Access | 401 | 403;
// Only a trusted server adapter can supply this interface. read must apply RLS
// and project only the requested sources for the selected inventory.
export type Reader = {
  authorize: (now: Date) => Promise<Auth>;
  read: (access: Access, action: Enabled) => Promise<Snapshot>;
};
const actions = Object.keys(requirements) as Enabled[];
const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase();
const binding = (a: Access) =>
  JSON.stringify([
    a.user,
    a.session,
    a.scope,
    a.role,
    a.revision,
    a.grants,
    a.verified,
  ]);
const periods: Partial<Record<Enabled, string>> = {
  "finance.history": "previous",
  "orders.today": "today",
  "procurement.current": "current",
  "procurement.unpaid": "current",
  "procurement.previous": "previous",
};
type Ref = { kind: Subject; id: string; expires: number };
/** 422 的原因（給介面說明用，不含資料）。 */
export type Reason =
  | "invalid"
  | "unverified"
  | "period"
  | "filters"
  | "category"
  | "missing"
  | "no-previous";
const failure = (status: number, state: string, reason?: Reason) => ({
  status,
  state,
  ...(reason ? { reason } : {}),
  suggestions: [],
});
function qualified(db: Snapshot, term: string) {
  const t = norm(term);
  const works = entities(db, "work");
  const found = new Map<string, ReturnType<typeof entities>[number]>();
  for (let i = t.indexOf("的"); i > 0; i = t.indexOf("的", i + 1)) {
    const left = t.slice(0, i),
      right = t.slice(i + 1);
    const ids = works
      .filter((w) => [w.label, ...(w.aliases ?? [])].some((l) => norm(l) === left))
      .map((w) => w.id);
    for (const c of entities(db, "character"))
      if (norm(c.label) === right && ids.includes((c as { work?: string }).work ?? ""))
        found.set(c.id, c);
  }
  return [...found.values()];
}
// Allocate per authenticated conversation, never as a module singleton.
export function conversation(
  reader: Reader,
  clock = () => new Date(),
  rank?: RankActions,
) {
  const refs = new Map<string, Ref>();
  let key = "",
    sequence = 0;
  function clear() {
    refs.clear();
    key = "";
    sequence++;
  }
  async function run(
    page: Domain,
    input?: unknown,
    reference?: string,
    offset = 0,
  ) {
    const ticket = ++sequence;
    try {
      const auth = await reader.authorize(clock());
      if (sequence !== ticket) return failure(409, "stale");
      if (typeof auth === "number") {
        clear();
        return failure(auth, "denied");
      }
      if (
        !auth.user ||
        !auth.session ||
        !auth.scope ||
        !["staff", "admin"].includes(auth.role)
      ) {
        clear();
        return failure(403, "denied");
      }
      const { scope } = auth;
      const fingerprint = binding(auth);
      if (key !== fingerprint) refs.clear();
      key = fingerprint;
      const now = clock();
      for (const [token, r] of refs)
        if (r.expires <= now.getTime()) refs.delete(token);
      const allowed = new Set(
        actions.filter((a) =>
          requirements[a].every((g) => auth.grants.includes(g)),
        ),
      );
      const available = new Set(auth.verified.filter((a) => allowed.has(a)));
      const suggest = (
        selected: Subject[],
        last?: Enabled,
        outcome?: "ok" | "empty" | "clarify",
      ) =>
        recommend(
          {
            authorized: true,
            allowed,
            available,
            selected,
            page,
            last,
            outcome,
          },
          rank,
        );
      if (input === undefined && !reference)
        return { status: 200, state: "open", suggestions: suggest([]) };
      if (input === undefined) {
        const target = reference && refs.get(reference);
        if (!target) return failure(409, "clarify");
        const candidate = actions.find(
          (a) => available.has(a) && subjectOf(a) === target.kind,
        );
        if (!candidate) return failure(403, "denied");
        const data = await reader.read(auth, candidate);
        const exists = entities(data, target.kind).some(
          (e) => e.id === target.id,
        );
        if (
          target.kind === "procurement" &&
          !data.procurement?.find((f) => f.id === target.id)?.previous
        )
          available.delete("procurement.previous");
        if (
          target.kind === "product" &&
          !data.product?.find((p) => p.id === target.id)?.locations
        ) {
          const locations = available.has("product.locations")
            ? await reader.read(auth, "product.locations")
            : undefined;
          if (!locations?.product?.find((p) => p.id === target.id)?.locations)
            available.delete("product.locations");
        }
        const again = await reader.authorize(clock());
        if (sequence !== ticket) return failure(409, "stale");
        if (typeof again === "number" || binding(again) !== fingerprint) {
          clear();
          return failure(typeof again === "number" ? again : 403, "denied");
        }
        if (!exists || target.expires <= clock().getTime())
          return failure(409, "clarify");
        return {
          status: 200,
          state: "open",
          suggestions: suggest([target.kind]),
        };
      }
      const plan = ready.safeParse(input);
      if (
        !plan.success ||
        !Object.hasOwn(requirements, plan.data.action) ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset % 20
      )
        return failure(422, "unsupported", "invalid");
      const a = plan.data.action as Enabled;
      if (!allowed.has(a)) {
        clear();
        return failure(403, "denied");
      }
      if (!available.has(a)) return failure(422, "unsupported", "unverified");
      const { subject, terms, period } = plan.data;
      const kind = subjectOf(a);
      if (period && period !== periods[a]) return failure(422, "unsupported", "period");
      if (
        Boolean(kind) === (subject === "none") ||
        (subject === "explicit" && !terms.length)
      )
        return failure(409, "clarify");
      const ref = reference ? refs.get(reference) : undefined;
      if (subject === "selected" && (!ref || ref.kind !== kind))
        return failure(409, "clarify");
      const filters = terms.slice(subject === "explicit" ? 1 : 0);
      if (
        filters.length &&
        (filters.length !== 1 ||
          ![
            "work.products",
            "work.stock",
            "character.products",
            "character.stock",
            "inventory.available",
            "inventory.empty",
            "inventory.fanmade",
          ].includes(a))
      )
        return failure(422, "unsupported", "filters");
      const db = await reader.read(auth, a);
      if (ticket !== sequence) return failure(409, "stale");
      if (filters.length && !db.product?.some((p) => p.category === filters[0]))
        return failure(422, "unsupported", "category");
      const staged = new Map<string, Ref>();
      function token(kind: Subject, id: string) {
        const t = randomUUID();
        staged.set(t, { kind, id, expires: now.getTime() + 300000 });
        return t;
      }
      function build() {
        let id: string | undefined;
        if (kind) {
          if (!db[kind]) return failure(422, "unsupported", "missing");
          const hits = entities(db, kind).filter((e) =>
            subject === "selected"
              ? e.id === ref?.id
              : [e.label, ...(e.aliases ?? [])].some(
                  (label) => norm(label) === norm(terms[0]),
                ),
          );
          // 「星海來信的小藍」：作品名或別名＋的＋角色名，只取該作品底下的角色。
          if (!hits.length && subject === "explicit" && kind === "character")
            hits.push(...qualified(db, terms[0]));
          if (!hits.length && subject === "explicit")
            return {
              status: 200,
              state: "empty",
              scope,
              action: a,
              asOf: now.toISOString(),
              suggestions: suggest([], a, "empty"),
            };
          if (!hits.length)
            return failure(
              subject === "selected" ? 409 : 200,
              subject === "selected" ? "clarify" : "empty",
            );
          if (hits.length > 1) {
            const choices = hits.slice(offset, offset + 20).map((e, i) => ({
              label:
                kind === "customer"
                  ? "客人 " + (offset + i + 1)
                  : kind === "character" && "workTitle" in e
                    ? String(e.workTitle)
                    : "選項 " + (offset + i + 1),
              reference: token(kind, e.id),
            }));
            return {
              status: 200,
              state: "clarify",
              choices,
              total: hits.length,
              next: offset + 20 < hits.length ? offset + 20 : null,
              suggestions: suggest([], a, "clarify"),
            };
          }
          id = hits[0].id;
        }
        if (
          kind === "procurement" &&
          !db.procurement?.find((f) => f.id === id)?.previous
        )
          available.delete("procurement.previous");
        if (
          kind === "product" &&
          !db.product?.find((p) => p.id === id)?.locations
        )
          available.delete("product.locations");
        const data = report(db, a, id, now, filters[0]);
        if (!data) return failure(422, "unsupported", a === "procurement.previous" ? "no-previous" : "missing");
        const drilldown =
          kind === "customer" || a === "orders.unpaid"
            ? active(db).filter((o) => !id || o.buyer === id)
            : [];
        const rows = data.rows.slice(offset, offset + 20).map((row) => {
          if (!("position" in row) || typeof row.position !== "number")
            return row;
          const order = drilldown[row.position - 1];
          return order
            ? { ...row, orderReference: token("order", order.id) }
            : row;
        });
        const state = data.rows.length || a === "orders.today" ? "ok" : "empty";
        return {
          status: 200,
          state,
          scope,
          asOf: now.toISOString(),
          action: a,
          category: filters[0],
          source: data.source,
          summary: data.summary,
          total: data.rows.length,
          rows,
          next: offset + 20 < data.rows.length ? offset + 20 : null,
          reference: kind && id ? token(kind, id) : undefined,
          suggestions: suggest(kind ? [kind] : [], a, state),
        };
      }
      const result = build();
      const check = await reader.authorize(clock());
      if (ticket !== sequence) return failure(409, "stale");
      if (typeof check === "number" || binding(check) !== fingerprint) {
        clear();
        return failure(typeof check === "number" ? check : 403, "denied");
      }
      if (ref && ref.expires <= clock().getTime())
        return failure(409, "clarify");
      refs.clear();
      for (const [t, r] of staged) refs.set(t, r);
      return result;
    } catch {
      if (ticket !== sequence) return failure(409, "stale");
      clear();
      return failure(503, "unavailable");
    }
  }
  // The page supplies a hint only. Resolve against the same scoped entity list
  // before issuing a short-lived reference, without returning the report.
  async function select(page: Domain, hint: string) {
    clear();
    const ticket = sequence;
    const auth = await reader.authorize(clock());
    if (typeof auth === "number") return failure(auth, "denied");
    const candidate = actions.find(
      (a) =>
        subjectOf(a) === page &&
        auth.verified.includes(a) &&
        requirements[a].every((g) => auth.grants.includes(g)),
    );
    if (!candidate) return failure(403, "denied");
    const kind = subjectOf(candidate)!;
    const db = await reader.read(auth, candidate);
    if (ticket !== sequence) return failure(409, "stale");
    const entity = entities(db, kind).find((e) => e.id === hint);
    if (!entity) return failure(409, "clarify");
    key = binding(auth);
    const reference = randomUUID();
    refs.set(reference, {
      kind,
      id: entity.id,
      expires: clock().getTime() + 300000,
    });
    const result = await run(page, undefined, reference);
    return result.status === 200 ? { ...result, reference } : result;
  }
  return { run, clear, select };
}
