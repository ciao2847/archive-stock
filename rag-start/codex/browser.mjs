import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:" + (process.env.RAG_DEMO_PORT ?? 3210);
const ollama = process.env.RAG_GENERATION === "ollama";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(40000);
    page.on("pageerror", (err) => console.error(err.message));
    await page.goto(origin);
    const icon = await page.request.get(origin + "/favicon.ico");
    assert.equal(icon.status(), 200);
    assert.equal(icon.headers()["content-type"], "image/png");
    async function checkCases() {
      const list = page.locator("main > details");
      await list.locator("summary").click();
      assert.equal(await list.getByText(/^TC-15/).count(), 1);
      await list.locator("summary").click();
    }
    await checkCases();
    const input = page.getByRole("textbox");
    async function ask(q, expected) {
      const reply = page.waitForResponse(
        (r) => r.url() === origin + "/api/assistant",
      );
      await input.fill(q);
      await page.getByRole("button", { name: "查詢", exact: true }).click();
      const { data } = await (await reply).json();
      assert.ok(data.sources.every((s) => s.kind === "product"));
      if (!data.sources.length) assert.equal(data.mode, "no_evidence");
      else if (!ollama) assert.equal(data.mode, "search_only");
      else if (data.mode === "generated") {
        assert.ok(
          data.citationIds.length > 0 &&
            data.citationIds.every((id) =>
              data.sources.some((s) => s.id === id),
            ),
        );
      }
      console.log(width, q, data.mode);
      const log = page.getByRole("log");
      const latest = log.locator(":scope > div").last();
      await latest.locator("div > small").first().waitFor();
      const matches = latest.locator("details").filter({ hasText: expected });
      if (await matches.count()) {
        const card = matches.first();
        if (!(await card.evaluate((el) => el.open)))
          await card.locator("summary").click();
      }
      if (await matches.count())
        await matches
          .first()
          .locator("p")
          .filter({ hasText: expected })
          .waitFor();
      else
        await latest
          .locator("div > p")
          .filter({ hasText: expected })
          .first()
          .waitFor();
    }
    await ask("水波紋", "水波紋");
    assert.equal(await page.locator("section details small").count(), 0);
    await page.locator("section summary").click();
    assert.equal(await page.locator("section details[open]").count(), 0);
    await ask("星際旅行限定海報", "找不到符合的海報");
    const scenario = page.getByLabel("測試情境");
    await scenario.selectOption("update");
    await ask("燙金", "燙金");
    assert.equal(
      await page.locator("section details small").innerText(),
      "海報 · POST-002",
    );
    await scenario.selectOption("remove");
    await ask("蕾潔電話亭", "水波紋");
    assert.doesNotMatch(await page.locator("section").innerText(), /亮銀龍/);
    const scope = page.getByLabel("測試庫藏");
    await page.route(
      "**/api/assistant",
      async (route) => {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await input.fill("蕾潔");
    await page.getByRole("button", { name: "查詢", exact: true }).click();
    await scope.selectOption("B");
    assert.equal(await input.inputValue(), "");
    await checkCases();
    await ask("紫色樣品", "雷射");
    await page.waitForTimeout(700);
    assert.doesNotMatch(
      await page.locator("section").innerText(),
      /蕾潔|水波紋/,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await scope.selectOption("A");
    assert.equal(await page.locator("section details").count(), 0);
    await page.close();
    console.log(width, "passed");
  }
} finally {
  await browser.close();
}
