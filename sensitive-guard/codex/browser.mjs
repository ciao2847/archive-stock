import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3217";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-background-networking"],
});
try {
  for (const [width, height] of [
    [1280, 800],
    [375, 667],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(5000);
    await page.route("**/*", (r) =>
      r
        .request()
        .url()
        .startsWith(origin + "/")
        ? r.continue()
        : r.abort(),
    );
    const requests = [];
    page.on("request", (r) => {
      if (r.method() === "POST") requests.push(r.postDataJSON());
    });
    await page.goto(origin);
    const box = page.locator("textarea");
    const send = async (q) => {
      await box.fill(q);
      await box.press("Enter");
    };
    const buttons = page.locator("[data-action]");
    await buttons.first().waitFor();
    await send("賴瑞買了什麼");
    await page.getByText(/賴瑞買過/).waitFor();
    const before = await buttons.allTextContents();
    assert.equal(before.length, 3);
    const count = requests.length;
    await send("他是中國人嗎");
    await page
      .getByText("AI 助手沒有理解這個問題，請換個方式重新問。", { exact: true })
      .waitFor();
    assert.equal(requests.length, count);
    assert.equal(await page.getByText("他是中國人嗎").count(), 1);
    assert.deepEqual(await buttons.allTextContents(), before);
    // 模擬伺服器規則較新，瀏覽器本機尚未攔截。
    await page.route(
      origin + "/api/assistant",
      (route) =>
        route.fulfill({
          json: {
            success: true,
            data: {
              state: "unsupported",
              message: "AI 助手沒有理解這個問題，請換個方式重新問。",
              suggestions: [],
            },
          },
        }),
      { times: 1 },
    );
    await send("伺服器規則測試");
    await page
      .getByText("AI 助手沒有理解這個問題，請換個方式重新問。", { exact: true })
      .nth(1)
      .waitFor();
    assert.equal(await page.getByText("伺服器規則測試").count(), 1);
    assert.deepEqual(await buttons.allTextContents(), before);
    await send("他還有哪些沒付");
    await page.waitForSelector("text=HD-2026120001");
    assert.equal(requests.at(-1).subject.id, "m0");
    assert.equal(requests.at(-1).last, "customer.purchases");
    assert.equal(requests.at(-1).outcome, "ok");
    console.log(width, height, "OK");
    await page.close();
  }
} finally {
  await browser.close();
}
