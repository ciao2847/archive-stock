// API 權限測試：需先啟動隔離站（node --experimental-strip-types inventory-assistant/codex/server.mjs）。
// 驗證偽造權限欄位、跨工作階段（不同 cookie／不同對話 id）重放引用、撤權後的回應，
// 以及所有拒絕回應都不帶建議、明細、搜尋結果或選項。
import assert from "node:assert/strict";

const origin = "http://127.0.0.1:3216";
const LEAK = /私密備註|0912-|U_FAKE|進貨底價|private\/|台北市/;

async function cookie() {
  const r = await fetch(origin + "/");
  const value = r.headers.get("set-cookie")?.match(/m6=([a-f0-9-]{36})/)?.[1];
  assert.ok(value, "首頁應發 cookie");
  return value;
}
async function post(jar, body, headers = {}) {
  const r = await fetch(origin + "/api/assistant", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(jar ? { Cookie: "m6=" + jar } : {}),
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await r.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    // 非 JSON 回應（例如 413）只檢查狀態。
  }
  assert.doesNotMatch(text, LEAK, "回應不得含試料私密欄位");
  if (r.status !== 200) {
    assert.ok(!data.suggestions?.length, `${r.status} 不應帶建議`);
    for (const key of ["rows", "search", "choices", "summary", "reference"])
      assert.ok(!(key in data), `${r.status} 不應帶 ${key}`);
  }
  return [r.status, data];
}
const open = (extra = {}) => ({
  open: true,
  scope: "A",
  mode: "base",
  user: "staff",
  page: "customer",
  ...extra,
});
const results = {};
const check = (name, actual, expected) => {
  assert.deepEqual(actual, expected, name);
  results[name] = actual;
};

const a = await cookie();
const b = await cookie();
assert.notEqual(a, b);
const id = crypto.randomUUID();

// 1. 偽造權限或多餘欄位：一律 400，不執行。
await post(a, { id, input: open() });
for (const [name, input] of [
  ["問題夾帶 allowed", { question: "小晴買過哪些商品", allowed: ["customers"] }],
  ["問題夾帶 scope", { question: "O2還差多少", scope: "B" }],
  ["問題夾帶 user", { question: "O2還差多少", user: "employee" }],
  ["問題夾帶 reference", { question: "他還沒付多少", reference: crypto.randomUUID() }],
  ["action 夾帶 plan", { action: "customer.purchases", plan: { state: "ready" } }],
  ["偽造 action", { action: "customers.all" }],
  ["open 夾帶 grants", { ...open(), grants: ["customers", "finance"] }],
  ["未知 user 角色", open({ user: "admin" })],
  ["未知庫藏", open({ scope: "C" })],
])
  check(name, (await post(a, { id, input }))[0], 400);
check("非 uuid 的對話 id", (await post(a, { id: "x", input: open() }))[0], 400);

// 2. 請求來源與格式。
check("沒有 cookie", (await post("", { id, input: { question: "O2還差多少" } }))[0], 403);
check(
  "其他 Origin",
  (await post(a, { id, input: { question: "O2還差多少" } }, { Origin: "http://evil.example" }))[0],
  403,
);
check(
  "非 JSON",
  (await post(a, "question=O2", { "Content-Type": "application/x-www-form-urlencoded" }))[0],
  415,
);
check("過大請求", (await post(a, JSON.stringify({ id, input: { question: "x".repeat(5000) } })))[0], 413);

// 3. 跨工作階段：同一個對話 id 換 cookie、同一個 cookie 換對話 id，都不能重放選項或訂單引用。
await post(a, { id, input: open() });
const [okStatus, first] = await post(a, { id, input: { question: "小晴買過哪些商品" } });
assert.equal(okStatus, 200);
const choice = first.choices[0].reference;
check("同 id 換 cookie 重放選項", (await post(b, { id, input: { choice } }))[0], 409);
const other = crypto.randomUUID();
await post(a, { id: other, input: open() });
check("同 cookie 換對話重放選項", (await post(a, { id: other, input: { choice } }))[0], 409);
const [, picked] = await post(a, { id, input: { choice } });
const order = picked.rows.find((r) => r.orderReference).orderReference;
check("換 cookie 重放訂單引用", (await post(b, { id, input: { order } }))[0], 409);
check("換對話重放訂單引用", (await post(a, { id: other, input: { order } }))[0], 409);
check("原對話可用訂單引用", (await post(a, { id, input: { order } }))[0], 200);
// 換庫藏重新開啟：舊引用失效。
await post(a, { id, input: open({ scope: "B", user: "employee" }) });
check("切庫後重放訂單引用", (await post(a, { id, input: { order } }))[0], 409);

// 4. 撤權：查詢中撤權回 403，之後同一對話已作廢；重新開啟一般帳號也不能沿用舊引用。
const revoked = crypto.randomUUID();
await post(a, { id: revoked, input: open({ mode: "revoke" }) });
const [revokeStatus, revokeBody] = await post(a, { id: revoked, input: { question: "O2還差多少" } });
check("查詢中撤權", revokeStatus, 403);
assert.ok(!revokeBody.message || !/120/.test(revokeBody.message));
check("撤權後同對話再問", (await post(a, { id: revoked, input: { question: "O2還差多少" } }))[0], 409);
check("撤權後點建議", (await post(a, { id: revoked, input: { action: "customer.purchases" } }))[0], 409);
check("撤權後續頁", (await post(a, { id: revoked, input: { next: true } }))[0], 409);

// 5. 角色不足與未登入：開啟就拒絕，之後不保留對話。
for (const [user, status] of [
  ["signedout", 401],
  ["anonymous", 403],
]) {
  const s = crypto.randomUUID();
  check(`${user} 開啟`, (await post(a, { id: s, input: open({ user }) }))[0], status);
  check(`${user} 之後提問`, (await post(a, { id: s, input: { question: "目前有哪些商品在庫？" } }))[0], 409);
}
const viewer = crypto.randomUUID();
await post(a, { id: viewer, input: open({ user: "viewer" }) });
check("viewer 查客人付款", (await post(a, { id: viewer, input: { question: "O2還差多少" } }))[0], 403);

// 6. 清空後全部引用失效。
const cleared = crypto.randomUUID();
await post(a, { id: cleared, input: open() });
const [, again] = await post(a, { id: cleared, input: { question: "小晴買過哪些商品" } });
await post(a, { id: cleared, input: { clear: true } });
check("清空後重放選項", (await post(a, { id: cleared, input: { choice: again.choices[0].reference } }))[0], 409);

for (const s of [id, other, revoked, viewer, cleared]) await post(a, { id: s, input: { clear: true } });
console.log(`API 權限測試通過 ${Object.keys(results).length} 項`);
