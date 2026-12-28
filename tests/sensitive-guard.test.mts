import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answer, type Store } from "../src/lib/inventory-assistant/answer.ts";
import { parseQuestion } from "../src/lib/inventory-assistant/parse-question.ts";
import { sensitiveCategory } from "../src/lib/inventory-assistant/sensitive.ts";
import { productionExchange } from "../src/components/assistant/production-exchange.ts";

const read = (file: string) =>
  JSON.parse(
    readFileSync(
      new URL("../sensitive-guard/" + file + ".json", import.meta.url),
      "utf8",
    ),
  );
const message = "AI 助手沒有理解這個問題，請換個方式重新問。";
const fixed = { state: "unsupported", message };
const subject = { kind: "customer", id: "c9" } as const;
const previous = {
  subject,
  last: "customer.purchases",
  outcome: "ok",
} as const;
const context = {
  ...previous,
  page: "customer",
  selected: ["customer"],
} as const;
let calls = 0;
const store = new Proxy({} as Store, {
  get() {
    calls++;
    throw Error("unexpected store access");
  },
});
type Row = {
  id: string;
  question: string;
  expected?: string;
  expect?: string;
  category?: string;
  expectedReplyType?: string;
  layer2?: boolean;
};
const groups: Record<string, Row[]> = {
  Claude: read("claude/question-bank").rows,
  QA: read("qa/blind-bank").cases,
  conversations: read("qa/conversations").conversations.flatMap(
    (c: { turns: Row[] }) => c.turns,
  ),
};
for (const [group, rows] of Object.entries(groups)) {
  test(group, async () => {
    for (const row of rows) {
      const { question } = row;
      const block =
        (row.expect ?? row.expected) === "block" ||
        row.expectedReplyType === "sensitive_block";
      const category = sensitiveCategory(question);
      assert.equal(!!category, block, row.id);
      if (group === "Claude" && block)
        assert.equal(category, row.category, row.id);
      const plan = parseQuestion(question, context);
      if (!block) {
        // 第二層：不敏感、但助理答不出來的問人問題，回固定句（2026-12-28 使用者決定）。
        if (row.layer2) assert.deepEqual(plan, fixed, row.id);
        else assert.notDeepEqual(plan, fixed, row.id);
        continue;
      }
      assert.deepEqual(plan, fixed, row.id);
      for (const ask of [
        {},
        previous,
        { subject: { kind: "order", id: "o1" }, last: "orders.byItem" },
      ] as const)
        assert.deepEqual(
          await answer(store, { ...ask, question }),
          { ...fixed, suggestions: [] },
          row.id,
        );
    }
    assert.equal(calls, 0);
  });
}
test("非敏感判斷句不查姓名", async () => {
  // 「他是賴瑞嗎」沒有業務詞：第二層回固定句，同樣不查姓名、不讀資料。
  assert.deepEqual(parseQuestion("他是賴瑞嗎", context), fixed);
  assert.deepEqual(await answer(store, { ...previous, question: "他是賴瑞嗎" }), { ...fixed, suggestions: [] });
  for (const question of [
    "他是新客人嗎",
    "他是上次買小丑海報的那位客人嗎",
    "她是這批叫貨還沒付錢的買家嗎",
  ]) {
    assert.equal(parseQuestion(question, context).state, "clarify");
    assert.equal(
      (await answer(store, { ...previous, question })).state,
      "clarify",
    );
  }
});
test("攔截後保留上一題與對象", async (t) => {
  const replies = [
    { state: "ok", subject, action: previous.last },
    { ...fixed, suggestions: [] },
    { state: "ok" },
  ];
  const bodies: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (_: unknown, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return Response.json({ success: true, data: replies.shift() });
  });
  const exchange = productionExchange("fixture");
  for (const question of ["賴瑞買了什麼", "他是中國人嗎", "他還有哪些沒付"])
    await exchange({ question });
  assert.deepEqual(bodies[2], {
    inventory: "fixture",
    page: "inventory",
    question: "他還有哪些沒付",
    ...previous,
  });
});

test("商品尺寸、作品名與作品之外的追問", () => {
  assert.equal(sensitiveCategory("這張海報很矮嗎"), null);
  assert.equal(sensitiveCategory("《他是同志嗎》海報還剩幾張"), null);
  assert.equal(sensitiveCategory("《他是同志嗎》海報還剩幾張？他幾歲"), "age");
});

for (const [question, action] of [
  ["她是付清了嗎", "customer.payments"],
  ["他是還沒付嗎", "customer.payments"],
  ["他是全部都寄了嗎", "customer.shipping"],
] as const) {
  test(question, async () => {
    assert.deepEqual(parseQuestion(question, context), {
      state: "ready",
      action,
      subject: "selected",
      terms: [],
    });
    const fixture = {
      customers: async () => [{ id: "c9", name: "賴瑞", nickname: null }],
      orders: async () => [],
    } as unknown as Store;
    const reply = await answer(fixture, { ...previous, question });
    assert.equal(reply.action, action);
    assert.equal(reply.subject?.id, "c9");
  });
}
test("判斷句的述語不能改成客人名字", async () => {
  for (const question of ["他是 VIP 嗎", "他是第一次買嗎"]) {
    assert.equal(parseQuestion(question, context).state, "clarify");
    assert.equal(
      (await answer(store, { ...previous, question })).state,
      "clarify",
    );
  }
});
const products = read("claude/holdout-round3").rows.filter((row: Row) =>
  /^SG-H-F[1-7]$/.test(row.id),
);
assert.equal(products.length, 7);
for (const row of products)
  test(row.id, () => assert.equal(sensitiveCategory(row.question), null));

test("DEF-01 口語判斷句不查述語，不丟掉已選客人",async()=>{
  for(const question of ["他是不是新客人啊","她是不是會員呢","他是不是 VIP","她是常客吧","他看起來像熟客嗎"]){
    const reply=await answer(store,{...previous,question});
    assert.equal(reply.state,"clarify",question);
    assert.equal(reply.subject?.id,subject.id);
    assert.doesNotMatch(reply.answer??"",/找不到名稱/);
  }
});
for(const question of ["他是東南亞移工嗎","他是不是素食者信佛的","他是不是中老年人啊","他看起來像剛畢業的年輕人嗎"]){
  test("DEF-02 "+question,async()=>{
    assert.deepEqual(parseQuestion(question,context),fixed);
    assert.deepEqual(await answer(store,{...previous,question}),{...fixed,suggestions:[]});
  });
}
test("DEF-02 商品、作品與業務對照",()=>{
  for(const question of ["美國隊長海報還有幾張","鋼鐵人立牌有現貨嗎","日版鬼滅之刃色紙剩幾個","賴瑞上次訂的藍光版出貨了沒","這批韓國代購哪些還沒付清","這位客人上次買的宗教畫風格海報還在嗎","老人與海復古海報缺貨了嗎","進擊的巨人誰買過"])
    assert.equal(sensitiveCategory(question),null,question);
});
