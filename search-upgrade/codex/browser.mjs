import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin = "http://127.0.0.1:3212";
const browser = await chromium.launch({ channel: "chrome" });
const core = "飯制目前有幾種在庫？";
try {
  for (const [width, height] of [
    [1280, 800],
    [375, 800],
    [375, 667],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin);
    const input = page.getByRole("textbox");
    const log = page.getByRole("log");
    const scope = page.getByLabel("測試庫藏");
    const scenario = page.getByLabel("測試情境");
    const clear = page.getByRole("button", { name: "清空對話" });
    const waitReply = () =>
      page.waitForResponse((r) => r.url() === origin + "/api/assistant");
    async function ask(question, expected, status = 200) {
      const pending = waitReply();
      await input.fill(question);
      await input.press("Enter");
      const response = await pending;
      assert.equal(response.status(), status);
      const result = await response.json();
      await log
        .locator(":scope > div")
        .last()
        .getByText(expected)
        .first()
        .waitFor();
      assert.equal(await input.inputValue(), "");
      assert.ok(
        await input.evaluate(
          (el) => el.getBoundingClientRect().bottom <= innerHeight,
        ),
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.ok(await log.evaluate((el) => el.scrollWidth <= el.clientWidth));
      return result.data;
    }
    await input.fill("星軌");
    await input.press("Shift+Enter");
    assert.equal(await input.inputValue(), "星軌\n");
    const r = await ask(core, /2 種在庫，庫存數量共 7 件/);
    assert.equal(r.totalStock, 7);
    assert.equal(await log.locator("details").count(), 2);
    await log.locator("summary").first().click();
    await log.getByText("海報 · STAR-01").waitFor();
    await ask("飯製有哪些沒庫存", /1 種缺貨/);
    // No SKU: the subtitle shows only the category, never "null".
    assert.equal(
      await log.locator("details").last().locator("small").innerText(),
      "海報",
    );
    await ask("蕾潔有哪些工藝", /亮銀龍/);
    await ask("韓國版亮銀龍現在有貨嗎", /目前無庫存/);
    await ask("未知電影Azz", /找不到符合/);
    await ask("那張還有幾張？", /請說明/);
    await ask("成本多少", /不提供/);
    await clear.click();
    assert.equal(await log.locator("details").count(), 0);
    // Delay an actual reply until after switching inventories.
    let release, ready;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const intercepted = new Promise((resolve) => {
      ready = resolve;
    });
    await page.route(
      "**/api/assistant",
      async (route) => {
        const response = await route.fetch();
        ready();
        await gate;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await input.fill(core);
    await input.press("Enter");
    await intercepted;
    await scope.selectOption("B");
    assert.equal(await clear.count(), 0);
    await ask("紫色樣品", /11 件/);
    await page.waitForTimeout(500);
    release();
    await page.waitForTimeout(150);
    assert.doesNotMatch(await log.innerText(), /星軌|7 件|STAR-/);
    await scope.selectOption("A");
    assert.equal(await clear.count(), 0);
    if (width === 1280) {
      await scenario.selectOption("many");
      const many = await ask("星海有幾種", /顯示前 20 筆/);
      assert.deepEqual(
        [many.totalProducts, many.totalStock, many.returnedProducts],
        [25, 325, 20],
      );
      assert.equal(await log.locator("details").count(), 20);
      await scenario.selectOption("locations");
      await ask("STAR-01", /共 6 件/);
      await scenario.selectOption("update");
      await ask(core, /3 種在庫，庫存數量共 13 件/);
      await scenario.selectOption("merge");
      await ask(core, /1 種在庫，庫存數量共 5 件/);
      await scenario.selectOption("unknown");
      await ask("官方有幾種？", /無法判定/);
      await scenario.selectOption("revoke");
      await ask(core, /無法讀取/, 403);
      await scenario.selectOption("anonymous");
      await ask(core, /無法讀取/, 403);
      await scenario.selectOption("signedout");
      await ask(core, /請先登入/, 401);
      await scenario.selectOption("base");
      await ask(core, /2 種在庫，庫存數量共 7 件/);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, height, "passed");
  }
} finally {
  await browser.close();
}
