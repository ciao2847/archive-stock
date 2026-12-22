import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3216";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [width, height] of [
    [1280, 800],
    [375, 800],
    [375, 667],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(origin);
    if (width === 1280) {
      const statuses = await page.evaluate(async () => {
        const id = crypto.randomUUID();
        const send = async (input, key = id) => {
          const r = await fetch("/api/assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: key, input }),
          });
          const data = await r.json();
          if (r.status !== 200 && (data.suggestions?.length || data.rows))
            throw Error("denial leak");
          return [r.status, data];
        };
        const open = {
          open: true,
          scope: "A",
          mode: "base",
          user: "staff",
          page: "customer",
        };
        const other = crypto.randomUUID();
        const results = [];
        for (const user of ["signedout", "anonymous", "staff"])
          results.push((await send({ ...open, user }))[0]);
        results.push(
          (
            await send({ question: "小晴買過哪些商品", allowed: ["customers"] })
          )[0],
        );
        const [, r] = await send({ question: "小晴買過哪些商品" });
        await send(open, other);
        results.push(
          (await send({ choice: r.choices[0].reference }, other))[0],
        );
        results.push((await send({ action: "finance.history" }))[0]);
        await send({ clear: true });
        results.push((await send({ choice: r.choices[0].reference }))[0]);
        await send({ clear: true }, other);
        return results;
      });
      assert.deepEqual(statuses, [401, 403, 200, 400, 409, 409, 409]);
    }
    const input = page.getByRole("textbox"),
      log = page.getByRole("log"),
      chips = page.locator("[data-action]");
    const ready = async () => {
      await chips.first().waitFor();
      assert.equal(await chips.count(), 3);
    };
    const answer = async (expected) => {
      await log
        .locator(":scope > div")
        .last()
        .getByText(expected)
        .first()
        .waitFor();
    };
    async function ask(q, expected) {
      await input.fill(q);
      await input.press("Enter");
      await answer(expected);
    }
    const button = (name) => page.getByRole("button", { name, exact: true });
    const select = async (label, value) => {
      await page.getByLabel(label).selectOption(value);
      await ready();
    };
    await ready();
    await input.fill("兩行");
    await input.press("Shift+Enter");
    assert.equal(await input.inputValue(), "兩行\n");
    await ask("小晴買過哪些商品？", /同名/);
    await button("客人 1").click();
    await answer(/數量 5/);
    await button("他的付款進度如何？").click();
    await answer(/未付 120 元/);
    await ask("他還有哪幾筆沒寄？", /未包 4/);
    await button("清空對話").click();
    await ready();
    assert.ok(!(await log.innerText()).includes("120"));
    await ask("小晴買過哪些商品？", /同名/);
    await button("客人 1").click();
    await answer(/數量 5/);
    await button("查看這筆訂單").last().click();
    await answer(/數量 2/);
    await button("這筆訂單還差多少付款？").click();
    await answer(/未付 120 元/);
    await ask("T1 本批可叫貨多少件？", /數量 3/);
    await ask("上一批呢？", /OLD-01/);
    await select("目前頁面", "character");
    await select("頁面選取", "R1");
    assert.equal(
      await chips.first().getAttribute("data-action"),
      "character.products",
    );
    await chips.first().click();
    await answer(/5 張/);
    await ask("這個角色還有哪些吊飾？", /2 個/);
    await select("測試情境", "advanced");
    await ask("飯制目前有幾種在庫", /4 張/);
    await ask("P1放在哪裡", /A-01/);
    await ask("星海からの手紙", /顯示 2/);
    await select("測試情境", "many");
    await button("目前有哪些商品在庫？").click();
    await answer(/25 種/);
    await log.getByRole("button", { name: /下一頁/ }).click();
    await answer(/SEA-25/);
    const rect = await input.boundingBox();
    assert.ok(rect.y + rect.height <= height);
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    );
    await select("測試情境", "delay");
    await input.fill("O2還差多少");
    await input.press("Enter");
    await log.getByText("查詢中…").waitFor();
    await select("測試庫藏", "B");
    await page.waitForTimeout(600);
    assert.ok(!(await log.innerText()).includes("120"));
    await ask("目前有哪些商品在庫？", /88 張/);
    await button("關閉庫藏智慧助理").click();
    await button("開啟助理").click();
    await ready();
    assert.ok(!(await log.innerText()).includes("88"));
    await page.getByLabel("測試帳號").selectOption("staff");
    await log.getByText(/沒有此庫藏/).waitFor();
    assert.equal(await chips.count(), 0);
    await select("測試庫藏", "A");
    await select("測試情境", "revoke");
    await chips.first().click();
    await log.getByText(/沒有此庫藏/).waitFor();
    assert.equal(await chips.count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, height, "OK");
  }
} finally {
  await browser.close();
}
