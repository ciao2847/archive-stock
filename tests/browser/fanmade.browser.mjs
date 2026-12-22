// Component integration: actual UI and API clients, controlled API/storage responses.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import { compile } from "sass";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { chromium } from "playwright";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const header = {
  title: "飯製海報現貨訂購",
  storeName: "ARCHIVE 庫藏",
  description: "各工藝獨立現貨，請先觀看商品實拍。",
  isOpen: true,
  price: 350,
  officialLineId: "@archive",
  completionMessage: "請聯繫官方 LINE 完成付款",
  bannerPosition: { x: 50, y: 50 },
  theme: {
    primaryColor: "#5A87B1",
    backgroundColor: "#F3F7FB",
    surfaceColor: "#FFFFFF",
    headerTextColor: "#172433",
  },
  groups: [
    { id: id(10), name: "蜘蛛人", count: 13 },
    { id: id(11), name: "另一個 IP", count: 1 },
  ],
};
const makeProduct = (i, variant = 0) => ({
  id: id(100 + i * 2 + variant),
  catalogGroupId: id(500 + i),
  sku: `FM-${i}-${variant}`,
  name: `夜景${i}｜${variant ? "水波紋" : "亮銀龍"}`,
  title: `夜景${i}`,
  work: i === 13 ? "另一個 IP" : "蜘蛛人",
  craft: variant ? "水波紋" : "亮銀龍",
  category: "飯製海報",
  price: 350,
  available: i === 2 && variant === 1 ? 0 : variant ? 6 : 10,
  maxQuantity: i === 2 && variant === 1 ? 99 : variant ? 6 : 10,
  isEnabled: !(i === 3 && variant === 1),
  crafts: [],
  imageUrl: i === 2 ? undefined : `/fixture/thumb-${i}.webp`,
  thumbnailPath: `${id(100 + i)}/thumb.webp`,
  posterPath: i === 0 ? "fixture/poster.webp" : null,
  videoAvailable: i === 0 || (i === 4 && variant === 1),
});
const bundle = await build({
  outfile: "/tmp/archive-fanmade-browser.js",
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  alias: { "@": resolve("src") },
  define: {
    "process.env.NODE_ENV": '"development"',
    "process.env.NEXT_PUBLIC_SUPABASE_URL": '"http://127.0.0.1"',
    "process.env": "{}",
  },
  plugins: [
    {
      name: "fixtures",
      setup(b) {
        const fixtures = [
          [
            /lib\/api\/products$/,
            "uploads",
            `export async function uploadProductImages(){window.imageUploads=(window.imageUploads||0)+1;const id='00000000-0000-4000-8000-'+String(window.imageUploads).padStart(12,'0');return {paths:[id+'/main.webp',id+'/thumb.webp']}}`,
          ],
          [
            /fanmade\/upload$/,
            "video",
            `export async function uploadFanmadeVideo(owner,file,progress){window.videoUploads=(window.videoUploads||0)+1;const path=owner+'/00000000-0000-4000-8000-'+String(9000+window.videoUploads).padStart(12,'0')+'/source.mov';window.uploadedVideoFiles=[...(window.uploadedVideoFiles||[]),{name:file.name,path}];progress(100);return path}`,
          ],
          [
            /claims\/TurnstileWidget$/,
            "turnstile",
            `import{useEffect}from'react';export function TurnstileWidget({onTokenChange}){useEffect(()=>onTokenChange('test-token'),[onTokenChange]);return null}`,
          ],
        ];
        for (const [filter, path, contents] of fixtures) {
          b.onResolve({ filter }, () => ({ path, namespace: "fixture" }));
          b.onLoad(
            { filter: new RegExp(`^${path}$`), namespace: "fixture" },
            () => ({ contents, loader: "tsx", resolveDir: process.cwd() }),
          );
        }
        b.onLoad({ filter: /\.module\.scss$/ }, (args) => ({
          contents: compile(args.path).css,
          loader: "local-css",
          resolveDir: resolve(args.path, ".."),
        }));
      },
    },
  ],
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `import React from'react';import{createRoot}from'react-dom/client';import{FanmadePublicForm}from'./src/components/fanmade/FanmadePublicForm';import{FanmadeManagement}from'./src/components/fanmade/FanmadeManagement';const header=${JSON.stringify(header)};const params=new URLSearchParams(location.search);if(params.has('closed'))header.isOpen=false;if(params.has('empty'))header.groups=[];if(params.has('dark'))header.theme={primaryColor:'#446D93',backgroundColor:'#111827',surfaceColor:'#1F2937',headerTextColor:'#FFFFFF'};createRoot(document.getElementById('root')).render(location.pathname==='/admin'?<div style={{padding:20,maxWidth:1300,margin:'auto'}}><FanmadeManagement ownerId='${id(1)}'/></div>:<FanmadePublicForm header={header} token='${id(2)}' turnstileSiteKey='test'/>);`,
  },
});
const css =
  (
    await postcss([tailwind()]).process(
      await readFile("styles/tailwind.css", "utf8"),
      { from: resolve("styles/tailwind.css") },
    )
  ).css +
  compile("styles/app.global.scss").css +
  bundle.outputFiles
    .filter((f) => f.path.endsWith(".css"))
    .map((f) => f.text)
    .join("\n");
const server = createServer((req, res) => {
  if (req.url === "/app.js") {
    res.setHeader("Content-Type", "text/javascript");
    return res.end(bundle.outputFiles.find((f) => f.path.endsWith(".js")).text);
  }
  if (req.url === "/app.css") {
    res.setHeader("Content-Type", "text/css");
    return res.end(css);
  }
  if (req.url.startsWith("/fixture/")) {
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end(
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600"><rect width="480" height="600" fill="#2f4860"/><circle cx="240" cy="230" r="100" fill="#b6cddd"/><text x="240" y="420" fill="white" text-anchor="middle" font-size="32">商品實拍</text></svg>`,
    );
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><html lang="zh-Hant"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
  );
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
let browser;
try {
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROME_PATH ||
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const width of [375, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } }),
      errors = [],
      calls = [],
      media = [],
      mediaProducts = [],
      confirmations = [];
    let dismissNextConfirm = false;
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (dialog) => {
      if (dialog.type() === "confirm") {
        confirmations.push(dialog.message());
        if (dismissNextConfirm) {
          dismissNextConfirm = false;
          return dialog.dismiss();
        }
      }
      return dialog.accept();
    });
    let failNext = true;
    await page.route("**/api/public/fanmade-forms/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/media")) {
        media.push(url.searchParams.get("kind"));
        mediaProducts.push(url.searchParams.get("productId"));
        return route.fulfill({
          json: {
            success: true,
            data: {
              url: `${base}/fixture/${url.searchParams.get("kind") === "video" ? "video.mp4" : "main.webp"}`,
            },
          },
        });
      }
      const ip = url.searchParams.get("ip"),
        n = Number(url.searchParams.get("page"));
      calls.push({ ip, page: n });
      if (n === 2 && failNext) {
        failNext = false;
        return route.fulfill({
          status: 503,
          json: { success: false, error: "暫時無法讀取" },
        });
      }
      const products =
        ip === id(11)
          ? [makeProduct(13)]
          : Array.from({ length: n === 1 ? 12 : 1 }, (_, i) =>
              n === 1 ? i : 12,
            ).flatMap((i) => [makeProduct(i), makeProduct(i, 1)]);
      return route.fulfill({
        json: {
          success: true,
          data: {
            products,
            total: ip === id(11) ? 1 : 13,
            page: n,
            hasMore: ip === id(10) && n === 1,
          },
        },
      });
    });
    await page.route("**/storage/v1/object/public/**", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="gray"/></svg>',
      }),
    );
    let submitted;
    await page.route("**/api/public/claim-forms/**", (route) => {
      submitted = route.request().postDataJSON();
      return route.fulfill({
        json: {
          success: true,
          data: {
            confirmationCode: "FM-TEST",
            submittedAt: "2026-11-14T10:00:00Z",
          },
        },
      });
    });
    // Closed forms retain browsing/media while preventing order entry.
    await page.goto(`${base}/public?closed`);
    await page.getByText("這次訂購已經截止", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("訂購聯絡資料").count(), 0);
    assert.equal(
      await page.getByRole("button", { name: "確認訂購", exact: true }).count(),
      0,
    );
    assert.equal(calls.length, 0);
    await page.getByRole("button", { name: /蜘蛛人/ }).click();
    await page.getByLabel("夜景0｜亮銀龍數量", { exact: true }).waitFor();
    assert.equal(await page.getByRole("article").count(), 12);
    assert.equal(
      await page
        .getByRole("spinbutton")
        .evaluateAll((inputs) => inputs.every((input) => input.disabled)),
      true,
      "a closed form must disable every craft quantity",
    );
    assert.equal(await page.locator("video").count(), 0);
    assert.equal(media.length, 0);
    await page
      .getByRole("button", { name: "夜景0 亮銀龍觀看實拍影片", exact: true })
      .click();
    await page.locator("video").waitFor();
    assert.deepEqual(mediaProducts, [id(100)]);
    await page.getByRole("button", { name: "關閉媒體" }).click();
    assert.equal(await page.locator("video").count(), 0);
    assert.match(await page.getByLabel("飯製訂購總額").innerText(), /共 0 張/);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    calls.length = media.length = mediaProducts.length = 0;

    // An empty catalog has no contact form and does not request product/media pages.
    await page.goto(`${base}/public?empty`);
    await page.getByText("商品即將上架", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("訂購聯絡資料").count(), 0);
    assert.equal(await page.getByLabel("搜尋 IP", { exact: true }).count(), 0);
    assert.equal(await page.getByRole("article").count(), 0);
    assert.equal(await page.getByRole("spinbutton").count(), 0);
    assert.equal(calls.length, 0);
    assert.equal(media.length, 0);
    assert.equal(await page.locator("video").count(), 0);
    assert.match(await page.getByLabel("飯製訂購總額").innerText(), /共 0 張/);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );

    // Cards, native craft selection, and steppers inherit the shared dark theme.
    await page.goto(`${base}/public?dark`);
    await page.getByRole("button", { name: /蜘蛛人/ }).waitFor();
    assert.equal(calls.length, 0);
    await page.getByRole("button", { name: /蜘蛛人/ }).click();
    const darkDesign = page.getByRole("article", {
      name: "夜景0 工藝選擇",
      exact: true,
    });
    await darkDesign.waitFor();
    assert.deepEqual(
      await page.locator("main").evaluate((element) => {
        const style = getComputedStyle(element);
        return [
          style.getPropertyValue("--claim-background").trim(),
          style.getPropertyValue("--claim-surface").trim(),
          style.getPropertyValue("--claim-surface-text").trim(),
        ];
      }),
      ["#111827", "#1F2937", "#FFFFFF"],
    );
    assert.equal(
      await darkDesign.evaluate((element) => getComputedStyle(element).color),
      "rgb(255, 255, 255)",
    );
    assert.equal(
      await page
        .getByText("飯製海報統一單價", { exact: true })
        .evaluate((element) => getComputedStyle(element).color),
      "rgb(255, 255, 255)",
      "the uniform-price label must remain legible on a dark surface",
    );
    assert.equal(
      await page
        .getByRole("button", { name: /蜘蛛人/ })
        .locator("b")
        .evaluate((element) => getComputedStyle(element).color),
      "rgb(255, 255, 255)",
      "IP accordion names must inherit the configured surface text color",
    );
    assert.equal(
      await darkDesign
        .getByRole("combobox")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
      "rgb(31, 41, 55)",
    );
    assert.equal(
      await darkDesign
        .getByLabel("夜景0｜亮銀龍數量", { exact: true })
        .evaluate((element) => getComputedStyle(element).color),
      "rgb(255, 255, 255)",
    );
    assert.equal(media.length, 0);
    assert.equal(await page.locator("video").count(), 0);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.screenshot({
      path: `/tmp/archive-fanmade-public-dark-${width}.png`,
      fullPage: false,
      animations: "disabled",
    });
    calls.length = media.length = mediaProducts.length = 0;

    await page.goto(`${base}/public`);
    await page.getByRole("button", { name: /蜘蛛人/ }).waitFor();
    assert.equal(calls.length, 0);
    assert.equal(await page.getByRole("img").count(), 0);
    assert.equal(await page.locator("video").count(), 0);
    await page.screenshot({
      path: `/tmp/archive-fanmade-public-collapsed-${width}.png`,
      fullPage: true,
    });
    assert.match(
      await page.getByLabel("商品與訂購總額").innerText(),
      /共 14 款 · 2 個 IP/,
    );
    await page.getByRole("button", { name: /蜘蛛人/ }).click();
    await page.getByLabel("夜景0｜亮銀龍數量", { exact: true }).waitFor();
    assert.equal(await page.getByRole("article").count(), 12);
    const design = page.getByRole("article", {
      name: "夜景0 工藝選擇",
      exact: true,
    });
    assert.equal(
      await design.getByRole("img", { name: "夜景0", exact: true }).count(),
      1,
    );
    assert.equal(
      await design.getByRole("spinbutton").count(),
      2,
      "one poster card contains both independent crafts",
    );
    assert.equal(media.length, 0);
    assert.equal(await page.locator("video").count(), 0);
    assert.equal(await page.getByRole("button", { name: /^放大 / }).count(), 0);
    const unready = page.getByRole("article", {
      name: "夜景1 工藝選擇",
      exact: true,
    });
    assert.doesNotMatch(await unready.innerText(), /實拍影片準備中/);
    assert.equal(await unready.getByRole("img").count(), 1);
    assert.equal(
      await unready.getByRole("button", { name: /觀看實拍影片/ }).count(),
      0,
    );
    await unready.getByLabel("夜景1｜亮銀龍數量", { exact: true }).fill("1");
    assert.match(await page.getByLabel("飯製訂購總額").innerText(), /共 1 張/);
    await unready.getByLabel("夜景1｜亮銀龍數量", { exact: true }).fill("0");
    assert.equal(
      await page
        .getByRole("article", { name: "夜景2 工藝選擇", exact: true })
        .getByRole("img")
        .count(),
      0,
    );
    const zeroStock = page.getByLabel("夜景2｜水波紋數量", { exact: true });
    await zeroStock.fill("2");
    assert.match(await page.getByLabel("飯製訂購總額").innerText(), /共 2 張/);
    await zeroStock.fill("0");
    assert.equal(
      await page.getByLabel("夜景3｜水波紋數量", { exact: true }).isDisabled(),
      true,
    );
    assert.equal(
      await page.getByLabel("夜景4實拍工藝", { exact: true }).inputValue(),
      id(109),
    );
    await page.getByLabel("搜尋 IP", { exact: true }).fill("沒有這個 IP");
    await page
      .getByText("找不到符合的 IP，請試試其他關鍵字。", { exact: true })
      .waitFor();
    await page.getByLabel("搜尋 IP", { exact: true }).fill("");
    assert.equal(media.length, 0);
    await page.getByLabel("夜景0｜亮銀龍數量", { exact: true }).fill("2");
    await page.getByLabel("夜景0｜水波紋數量", { exact: true }).fill("3");
    assert.match(
      await page.getByLabel("飯製訂購總額").innerText(),
      /共 5 張[\s\S]*1,750/,
    );
    await page.getByRole("button", { name: /載入更多/ }).click();
    await page.getByRole("button", { name: "重試讀取" }).waitFor();
    assert.equal(
      await page.getByLabel("夜景0｜亮銀龍數量", { exact: true }).inputValue(),
      "2",
    );
    await page.getByRole("button", { name: "重試讀取" }).click();
    await page.getByLabel("夜景12｜亮銀龍數量", { exact: true }).waitFor();
    await page.getByLabel("夜景12｜亮銀龍數量", { exact: true }).fill("3");
    await page.getByLabel("夜景0｜水波紋數量", { exact: true }).fill("0");
    await page.getByRole("button", { name: /蜘蛛人/ }).click();
    assert.equal(await page.getByRole("article").count(), 0);
    assert.match(
      await page.getByLabel("飯製訂購總額").innerText(),
      /共 5 張[\s\S]*1,750/,
    );
    const requestCount = calls.length;
    await page.getByRole("button", { name: /蜘蛛人/ }).click();
    assert.equal(calls.length, requestCount);
    assert.equal(
      await page.getByLabel("夜景12｜亮銀龍數量", { exact: true }).inputValue(),
      "3",
    );
    await page.getByRole("button", { name: /另一個 IP/ }).click();
    await page.getByLabel("夜景13｜亮銀龍數量", { exact: true }).waitFor();
    const videoPicker = page.getByLabel("夜景0實拍工藝", { exact: true });
    await videoPicker.selectOption(id(101));
    assert.equal(
      media.length,
      0,
      "switching the craft cover must not request playback",
    );
    await page
      .getByRole("button", { name: "夜景0 水波紋觀看實拍影片", exact: true })
      .click();
    await page.locator("video").waitFor();
    assert.deepEqual(media, ["video"]);
    assert.deepEqual(
      mediaProducts,
      [id(101)],
      "video requests the selected craft SKU",
    );
    assert.equal(await page.locator("video").getAttribute("preload"), "none");
    await page.getByRole("button", { name: "關閉媒體" }).click();
    assert.equal(await page.locator("video").count(), 0);
    await videoPicker.selectOption(id(100));
    assert.equal(media.length, 1);
    await page
      .getByRole("button", { name: "夜景0 亮銀龍觀看實拍影片", exact: true })
      .click();
    await page.locator("video").waitFor();
    assert.deepEqual(mediaProducts, [id(101), id(100)]);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("video").count(), 0);
    assert.equal(
      media.includes("image"),
      false,
      "public covers play video instead of fetching enlarged photos",
    );
    await page.getByLabel("搜尋 IP", { exact: true }).fill("另一個");
    assert.match(
      await page.getByLabel("已選飯製商品").innerText(),
      /蜘蛛人／夜景0/,
    );
    assert.match(
      await page.getByLabel("飯製訂購總額").innerText(),
      /共 5 張[\s\S]*1,750/,
    );
    await page.getByLabel("搜尋 IP", { exact: true }).fill("");
    assert.equal(
      await page.getByLabel("夜景0｜亮銀龍數量", { exact: true }).inputValue(),
      "2",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.screenshot({
      path: `/tmp/archive-fanmade-public-${width}.png`,
      fullPage: true,
    });
    await page.getByLabel("群組暱稱").fill("小明");
    await page.getByLabel("手機號碼").fill("0912345678");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "確認訂購", exact: true }).click();
    await page.getByText("FM-TEST", { exact: true }).waitFor();
    assert.equal(submitted.formKind, "fanmade");
    assert.equal(submitted.expectedPrice, 350);
    assert.deepEqual(submitted.items, [
      { productId: id(100), quantity: 2 },
      { productId: id(124), quantity: 3 },
    ]);
    assert.match(await page.locator("body").innerText(), /蜘蛛人／夜景0/);
    await page.reload();
    await page.getByText("FM-TEST", { exact: true }).waitFor();
    // Admin: images only upload once on a lost response, retries retain batch ID and video association.
    let attempts = 0,
      failNextBatch = true,
      releaseBatch;
    let notifyBatchStarted;
    const firstBatchStarted = new Promise((done) => {
      notifyBatchStarted = done;
    });
    const batches = [],
      actions = [];
    const currentRound = {
      id: id(700),
      number: 1,
      submissionCount: 2,
      paidSubmissionCount: 1,
      unpaidSubmissionCount: 1,
      itemCount: 5,
      totalAmount: 1750,
    };
    await page.route("**/api/claim-procurement**", (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            current: currentRound,
            selected: {
              ...currentRound,
              status: "open",
              createdAt: "2026-11-15T00:00:00Z",
              closedAt: null,
              customerCount: 1,
              lines: [
                {
                  productId: id(100),
                  sku: "FM-0-0",
                  name: "夜景0",
                  ip: "蜘蛛人",
                  craft: "亮銀龍",
                  quantity: 2,
                  customerCount: 1,
                  amount: 700,
                },
                {
                  productId: id(101),
                  sku: "FM-0-1",
                  name: "夜景0",
                  ip: "蜘蛛人",
                  craft: "水波紋",
                  quantity: 3,
                  customerCount: 1,
                  amount: 1050,
                },
              ],
              productTotals: [
                {
                  productId: id(100),
                  sku: "FM-0-0",
                  name: "夜景0",
                  ip: "蜘蛛人",
                  craft: "亮銀龍",
                  quantity: 12,
                  paidQuantity: 2,
                  customerCount: 3,
                },
                {
                  productId: id(101),
                  sku: "FM-0-1",
                  name: "夜景0",
                  ip: "蜘蛛人",
                  craft: "水波紋",
                  quantity: 5,
                  paidQuantity: 3,
                  customerCount: 2,
                },
              ],
            },
            history: [],
            historyHasMore: false,
          },
        },
      }),
    );
    let conversionStatus = "pending";
    await page.route("**/api/fanmade**", async (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({
          json: {
            success: true,
            data: {
              price: 350,
              forms: [{ id: 1, title: "飯製表單", token: id(2), isOpen: true }],
              products: [0, 1].map((variant) => ({
                ...makeProduct(0, variant),
                ip: "蜘蛛人",
                ipId: id(10),
                stock: variant ? 6 : 10,
                videoStatus: variant ? "ready" : conversionStatus,
                videoPath:
                  variant || conversionStatus === "ready"
                    ? "ready/video.mp4"
                    : null,
                reserved: variant ? 1 : 2,
                active: true,
                listed: true,
                imagePaths: [`${id(100)}/main.webp`, `${id(100)}/thumb.webp`],
                updatedAt: "2026-11-15T00:00:00Z",
              })),
              total: 1,
              variantTotal: 2,
              legacy: [
                {
                  id: id(900),
                  name: "舊飯製資料",
                  stock: 9,
                  crafts: ["亮銀龍", "水波紋"],
                },
              ],
            },
          },
        });
      const data = route.request().postDataJSON();
      actions.push(data);
      if (data.action === "batch") {
        attempts++;
        batches.push(data);
        if (attempts === 1) {
          await new Promise((done) => {
            releaseBatch = done;
            notifyBatchStarted();
          });
        }
        if (failNextBatch) {
          failNextBatch = false;
          return route.abort("failed");
        }
        const productIds = data.items.map((_, index) => id(200 + index));
        return route.fulfill({
          json: {
            success: true,
            data: {
              productIds,
              versions: Object.fromEntries(
                productIds.map((productId) => [
                  productId,
                  "2026-11-14T10:00:00Z",
                ]),
              ),
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: { saved: true } } });
    });
    await page.goto(`${base}/admin`);
    const procurementTab = page.getByRole("tab", {
      name: "採購統計",
      exact: true,
    });
    const settingsTab = page.getByRole("tab", {
      name: "表單與商品設定",
      exact: true,
    });
    const procurementPanel = page.getByRole("region", {
      name: "飯製表單本次結單與叫貨",
      exact: true,
    });
    const uniformPrice = page.getByLabel("飯製統一售價", { exact: true });
    await page.getByRole("tablist", { name: "飯製管理分頁" }).waitFor();
    await procurementPanel.waitFor();
    await procurementPanel.getByRole("button", { name: /第 1 批/ }).waitFor();
    const batchStatistics = procurementPanel.getByRole("region", {
      name: "本批商品統計",
      exact: true,
    });
    await batchStatistics.waitFor();
    for (const [craft, people, quantity, unpaid, paid] of [
      ["亮銀龍", 3, 12, 10, 2],
      ["水波紋", 2, 5, 2, 3],
    ]) {
      const product = batchStatistics
        .getByRole("article")
        .filter({ hasText: craft });
      assert.equal(
        await product.count(),
        1,
        "same poster crafts have separate statistics",
      );
      for (const [label, value] of [
        ["訂購人數", `${people} 人`],
        ["總訂購數量", `${quantity} 件`],
        ["未結清數量", `${unpaid} 件`],
        ["已付款數量", `${paid} 件`],
      ]) {
        assert.equal(
          await product
            .getByText(label, { exact: true })
            .locator("..")
            .locator("dd")
            .innerText(),
          value,
        );
      }
    }
    assert.equal(
      await procurementPanel.getByRole("article").count(),
      2,
      "fanmade management shows one full statistics card per craft",
    );
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("button")).some(
        (button) =>
          button.textContent.trim() === "重新載入" && !button.disabled,
      ),
    );
    assert.equal(await procurementTab.getAttribute("aria-selected"), "true");
    assert.equal(await uniformPrice.isVisible(), false);
    assert.equal(
      await page
        .getByRole("button", { name: "新增飯製商品", exact: true })
        .isVisible(),
      false,
      "procurement displays the round summary separately from product settings",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      "procurement layout must fit narrow screens",
    );
    await page.mouse.move(0, 0);
    await page.screenshot({
      path: `/tmp/archive-fanmade-management-procurement-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
    await procurementTab.focus();
    await page.keyboard.press("End");
    assert.equal(await settingsTab.getAttribute("aria-selected"), "true");
    assert.equal(
      await settingsTab.evaluate((tab) => tab === document.activeElement),
      true,
    );
    await page.keyboard.press("Home");
    assert.equal(await procurementTab.getAttribute("aria-selected"), "true");
    await page.keyboard.press("ArrowLeft");
    assert.equal(await settingsTab.getAttribute("aria-selected"), "true");
    await page.keyboard.press("ArrowRight");
    assert.equal(await procurementTab.getAttribute("aria-selected"), "true");
    await page.keyboard.press("ArrowRight");
    await page.getByLabel("飯製統一售價", { exact: true }).waitFor();
    assert.equal(await settingsTab.getAttribute("aria-selected"), "true");
    assert.equal(await procurementPanel.isVisible(), false);
    const uniformFields = page.getByLabel("統一售價 (TWD)", { exact: true });
    assert.equal(await uniformFields.count(), 2);
    assert.equal(await uniformFields.first().inputValue(), "350");
    assert.equal(await uniformFields.first().isEditable(), false);
    const oldSearch = page.getByLabel("搜尋品名、作品、SKU 或類別", {
      exact: true,
    });
    await oldSearch.fill("舊飯製資料");
    await page.getByRole("button", { name: "加入所有篩選結果" }).click();
    const transfer = page.getByRole("button", { name: "確認整筆轉入" });
    assert.equal(await transfer.isDisabled(), true);
    await page.getByLabel("舊飯製資料轉入工藝").fill("水波紋");
    assert.equal(await transfer.isEnabled(), true);
    await page
      .getByRole("button", { name: "已選入", exact: true })
      .filter({ has: page.locator("svg") })
      .click();
    assert.equal(await transfer.count(), 0);
    await oldSearch.fill("");
    assert.equal(
      await page.getByRole("heading", { name: "飯製庫存與工藝" }).count(),
      0,
    );
    const adminDesign = page.getByRole("group", {
      name: "夜景0｜水波紋",
      exact: true,
    });
    await adminDesign.waitFor();
    // No explanatory notices; the tiles beside each card show the media state.
    assert.equal(
      await page.getByLabel("影片尚未公開提醒", { exact: true }).count(),
      0,
    );
    // A converted video shows its first frame (poster.webp) in the left tile.
    assert.match(
      await adminDesign
        .getByRole("button", { name: "更換 夜景0｜水波紋 的實拍影片" })
        .locator("img")
        .getAttribute("src"),
      /fanmade-video-playback\/ready\/poster\.webp$/,
    );
    await adminDesign.getByRole("button", { name: "預覽影片" }).click();
    const videoDialog = page.getByRole("dialog", {
      name: "夜景0 水波紋影片預覽",
    });
    await videoDialog.waitFor();
    assert.match(
      await videoDialog.locator("video").getAttribute("src"),
      /fanmade-video-playback\/ready\/video.mp4/,
    );
    await videoDialog.getByRole("button", { name: "關閉預覽" }).click();
    await videoDialog.waitFor({ state: "hidden" });
    await page.getByText("已選 2 項", { exact: true }).waitFor();
    const clearSelection = page.getByRole("button", { name: "清空已選商品" });
    dismissNextConfirm = true;
    await clearSelection.click();
    assert.match(confirmations.pop(), /移出本頁 2 項/);
    // Listed products stay in the order list, not in the existing-data picker.
    assert.equal(
      await page
        .getByRole("article", { name: "夜景0 亮銀龍商品資料", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page.getByLabel("盤點後實際庫存", { exact: true }).count(),
      0,
    );
    await uniformPrice.fill("420");
    if (width === 375) {
      const tile = page.getByRole("button", {
        name: "更換 夜景0｜亮銀龍 的實拍影片",
      });
      assert.match(await tile.innerText(), /排隊中/);
      conversionStatus = "processing";
      await tile.getByText("轉檔中").waitFor({ timeout: 16000 });
      conversionStatus = "ready";
      await tile.locator("img").waitFor({ timeout: 16000 });
      assert.equal(await uniformPrice.inputValue(), "420");
    }
    await procurementTab.click();
    await procurementPanel.waitFor();
    assert.equal(await adminDesign.isVisible(), false);
    await settingsTab.click();
    assert.equal(await uniformPrice.inputValue(), "420");
    await uniformPrice.fill("350");

    await page
      .getByRole("button", { name: "新增飯製表單", exact: true })
      .click();
    await page.getByLabel("新表單名稱", { exact: true }).fill("新飯製表單草稿");
    await page.getByRole("button", { name: "取消新增", exact: true }).click();
    assert.equal(
      await page.getByLabel("飯製訂購表單", { exact: true }).inputValue(),
      "1",
    );
    assert.equal(
      await page.getByLabel("表單名稱", { exact: true }).inputValue(),
      "飯製表單",
    );
    assert.equal(
      actions.length,
      0,
      "opening and cancelling form creation must not save",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      "settings layout must fit narrow screens",
    );
    await page.mouse.move(0, 0);
    await page.screenshot({
      path: `/tmp/archive-fanmade-management-settings-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );

    const openBatch = page.getByRole("button", {
      name: "新增飯製商品",
      exact: true,
    });
    assert.equal(await openBatch.count(), 1);
    assert.equal(
      await page.getByRole("button", { name: /整圖多款上架/ }).count(),
      0,
    );
    const batchDialog = page.getByRole("dialog", {
      name: "新增飯製商品",
      exact: true,
    });
    const closeBatch = batchDialog.getByRole("button", {
      name: "關閉新增飯製商品",
      exact: true,
    });
    const createBatch = batchDialog.getByRole("button", {
      name: "上架飯製商品",
      exact: true,
    });
    const retryBatch = batchDialog.getByRole("button", {
      name: "重試上架",
      exact: true,
    });
    const row = (title, craft) =>
      batchDialog.getByRole("group", {
        name: title + "｜" + craft + "上架資料",
        exact: true,
      });
    const fileInput = batchDialog.getByLabel("上傳飯製圖片", { exact: true });
    const batchIp = batchDialog.getByLabel("IP", { exact: true });
    const photo = { name: "夜景.png", mimeType: "image/png", buffer: png };
    await openBatch.click();
    await batchDialog.waitFor();
    assert.equal(await createBatch.isDisabled(), true);
    assert.equal(await fileInput.evaluate((input) => input.multiple), false);
    assert.equal(await batchDialog.locator("textarea").count(), 0);
    await fileInput.setInputFiles(photo);
    await batchDialog.getByRole("button", { name: "移除商品草稿" }).click();
    await fileInput.setInputFiles(photo);
    const draft = row("夜景", "亮銀龍");
    await draft.waitFor();
    assert.equal(await draft.getByLabel("現貨庫存").count(), 0);
    await createBatch.click();
    await batchDialog.getByRole("button", { name: "查看問題欄位" }).click();
    assert.equal(
      await batchIp.evaluate((input) => document.activeElement === input),
      true,
    );
    await batchIp.fill("蜘蛛人");
    await draft.getByLabel("夜景 亮銀龍實拍影片").setInputFiles({
      name: "demo.mov",
      mimeType: "video/quicktime",
      buffer: Buffer.from("video fixture"),
    });
    await closeBatch.click();
    await openBatch.click();
    assert.equal(await batchIp.inputValue(), "蜘蛛人");
    assert.equal(
      await draft
        .getByLabel("夜景 亮銀龍實拍影片")
        .evaluate((input) => input.files[0].name),
      "demo.mov",
    );
    assert.equal(
      await batchDialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
    await createBatch.click();
    await firstBatchStarted;
    assert.equal(await closeBatch.isDisabled(), true);
    await page.keyboard.press("Escape");
    assert.equal(await batchDialog.isVisible(), true);
    releaseBatch();
    await retryBatch.waitFor();
    assert.equal(await batchIp.isDisabled(), true);
    await closeBatch.click();
    await openBatch.click();
    await retryBatch.click();
    await batchDialog.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => window.imageUploads), 1);
    assert.equal(await page.evaluate(() => window.videoUploads), 1);
    assert.deepEqual(batches[0], batches[1]);
    assert.deepEqual(
      batches[0].items.map(({ ip, title, craft, stock }) => ({
        ip,
        title,
        craft,
        stock,
      })),
      [{ ip: "蜘蛛人", title: "夜景", craft: "亮銀龍", stock: 0 }],
    );
    assert.equal(actions.find((a) => a.action === "video").productId, id(200));
    assert.deepEqual(actions.find((a) => a.action === "publish").productIds, [
      id(200),
    ]);
    // The tile under the image uploads the chosen video directly.
    await adminDesign
      .getByRole("button", { name: "更換 夜景0｜水波紋 的實拍影片" })
      .waitFor();
    assert.equal(await page.evaluate(() => window.videoUploads), 1);
    const update = adminDesign.getByLabel("夜景0 水波紋商品實拍");
    await update.setInputFiles({
      name: "replacement.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.from("replacement"),
    });
    await page
      .getByText("影片已排入背景轉檔，完成後才會出現在公開頁。", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      actions.filter((a) => a.action === "video").at(-1).productId,
      makeProduct(0, 1).id,
    );
    const textButton = page.getByRole("button", {
      name: "文字批量上架",
      exact: true,
    });
    await textButton.click();
    const textDialog = page.getByRole("dialog", { name: "飯製文字批量上架" });
    await textDialog.waitFor();
    // Same dialog as the order-management text import; the first line is the IP.
    assert.equal(await textDialog.getByLabel("共用 IP").count(), 0);
    await textDialog.getByRole("button", { name: "帶入範例" }).waitFor();
    await textDialog
      .getByLabel("貼上商品文字")
      .fill("範例，全部 A3\n晨光｜霧面\n晚霞\t雷射");
    await textDialog.getByRole("button", { name: "辨識商品" }).click();
    await textDialog.getByText("商品預覽 · 共 2 項", { exact: true }).waitFor();
    await textDialog
      .getByRole("region", { name: "飯製商品第 2 項" })
      .getByLabel("工藝")
      .waitFor();
    const submitText = textDialog.getByRole("button", {
      name: "建立並加入 2 項",
    });
    // Text batches need only text; images and videos are uploaded later.
    assert.equal(await submitText.isEnabled(), true);
    assert.equal(await textDialog.locator('input[type="file"]').count(), 0);
    assert.equal(
      await textDialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
    await submitText.click();
    await textDialog.waitFor({ state: "hidden" });
    assert.deepEqual(
      batches
        .at(-1)
        .items.map(({ ip, title, craft, stock }) => [ip, title, craft, stock]),
      [
        ["範例", "晨光", "霧面", 0],
        ["範例", "晚霞", "雷射", 0],
      ],
    );
    assert.deepEqual(
      batches.at(-1).items.map((item) => item.imagePaths),
      [[], []],
    );
    assert.equal(await page.evaluate(() => window.videoUploads), 2);
    const imagesBefore = await page.evaluate(() => window.imageUploads);
    // Like order management, clicking the card image replaces it directly.
    await adminDesign
      .getByRole("button", { name: "更換 夜景0｜水波紋 的商品圖片" })
      .waitFor();
    assert.equal(
      await adminDesign.getByRole("button", { name: "上傳圖片" }).count(),
      0,
    );
    await adminDesign
      .getByLabel("夜景0｜水波紋商品圖片", { exact: true })
      .setInputFiles({ ...photo, name: "replacement.png" });
    await page.getByText("商品圖片已更新", { exact: true }).waitFor();
    const imageAction = actions.filter((a) => a.action === "image").at(-1);
    assert.equal(imageAction.productId, makeProduct(0, 1).id);
    assert.equal(imageAction.imagePaths.length, 2);
    assert.equal(
      await page.evaluate(() => window.imageUploads),
      imagesBefore + 1,
    );
    // Either attachment, both, or neither may be provided.
    for (const kind of ["none", "video", "image"]) {
      await openBatch.click();
      await batchIp.fill("測試");
      const title = batchDialog.getByLabel("商品名稱", { exact: true });
      await title.fill("選填" + kind);
      if (kind !== "video") await fileInput.setInputFiles(photo);
      if (kind !== "image")
        await batchDialog
          .getByLabel("選填" + kind + " 亮銀龍實拍影片", { exact: true })
          .setInputFiles({
            name: "demo.mov",
            mimeType: "video/quicktime",
            buffer: Buffer.from("video fixture"),
          });
      if (kind === "none") {
        await batchDialog
          .getByRole("button", { name: "移除圖片", exact: true })
          .click();
        await batchDialog
          .getByRole("button", { name: "移除影片", exact: true })
          .click();
      }
      assert.equal(await title.inputValue(), "選填" + kind);
      const before = await page.evaluate(() => [
        window.imageUploads,
        window.videoUploads,
      ]);
      await createBatch.click();
      await batchDialog.waitFor({ state: "hidden" });
      assert.equal(
        batches.at(-1).items[0].imagePaths.length,
        kind === "image" ? 2 : 0,
      );
      assert.deepEqual(
        await page.evaluate(() => [window.imageUploads, window.videoUploads]),
        [
          before[0] + Number(kind === "image"),
          before[1] + Number(kind === "video"),
        ],
      );
    }
    // A new inventory can upload before creating any form, then save its shared price and first form.
    await page.unroute("**/api/fanmade**");
    let setupPrice = 350;
    let setupForms = [];
    const setupActions = [];
    await page.route("**/api/fanmade**", async (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          json: {
            success: true,
            data: {
              price: setupPrice,
              forms: setupForms,
              products: [],
              total: 0,
              variantTotal: 0,
              legacy: [],
            },
          },
        });
      }
      const input = route.request().postDataJSON();
      setupActions.push(input);
      if (input.action === "price") setupPrice = input.price;
      if (input.action === "create_form") {
        setupForms = [
          { id: 8, title: input.title, token: id(8), isOpen: true },
        ];
        return route.fulfill({
          json: { success: true, data: { formId: 8, saved: true } },
        });
      }
      if (input.action === "form") {
        setupForms = setupForms.map((form) =>
          form.id === input.formId
            ? { ...form, title: input.title, isOpen: input.isOpen }
            : form,
        );
      }
      return route.fulfill({ json: { success: true, data: { saved: true } } });
    });
    await page.goto(`${base}/admin`);
    await page.getByText("沒有符合條件的商品資料", { exact: true }).waitFor();
    assert.equal(await procurementTab.isDisabled(), true);
    assert.equal(await settingsTab.getAttribute("aria-selected"), "true");
    assert.equal(
      await page.getByLabel("新表單名稱", { exact: true }).isVisible(),
      true,
    );
    assert.equal(await openBatch.isEnabled(), true);
    await openBatch.click();
    await batchDialog.waitFor();
    assert.match(await batchDialog.innerText(), /商品建立後，可再選擇加入表單/);
    await closeBatch.click();
    await page.getByLabel("新表單名稱", { exact: true }).fill("第一份飯製表單");
    await page
      .getByRole("button", { name: "建立飯製表單", exact: true })
      .click();
    await page
      .getByRole("option", { name: "第一份飯製表單 · 接單中", exact: true })
      .waitFor({ state: "attached" });
    assert.equal(
      await page.getByLabel("飯製訂購表單", { exact: true }).inputValue(),
      "8",
    );
    assert.equal(setupActions[0].action, "create_form");
    assert.equal(setupActions[0].title, "第一份飯製表單");
    await settingsTab.click();
    await page.getByLabel("表單名稱", { exact: true }).fill("重新命名飯製表單");
    await page
      .getByRole("button", { name: "儲存商品設定", exact: true })
      .click();
    await page
      .getByRole("option", { name: "重新命名飯製表單 · 接單中", exact: true })
      .waitFor({ state: "attached" });
    assert.deepEqual(
      {
        action: setupActions[1].action,
        formId: setupActions[1].formId,
        title: setupActions[1].title,
        isOpen: setupActions[1].isOpen,
      },
      { action: "form", formId: 8, title: "重新命名飯製表單", isOpen: true },
    );
    setupPrice = null;
    setupForms = [];
    await page.goto(`${base}/admin`);
    await page
      .getByText("請先儲存統一售價，再建立表單。", { exact: true })
      .waitFor();
    assert.equal(await procurementTab.isDisabled(), true);
    assert.equal(await settingsTab.getAttribute("aria-selected"), "true");
    const createFirstForm = page.getByRole("button", {
      name: "建立飯製表單",
      exact: true,
    });
    assert.equal(await createFirstForm.isDisabled(), true);
    await openBatch.click();
    await batchDialog.waitFor();
    assert.match(
      await batchDialog.innerText(),
      /請先在飯製管理主頁儲存統一價格/,
    );
    assert.equal(await createBatch.isDisabled(), true);
    await fileInput.setInputFiles({
      name: "待定售價.png",
      mimeType: "image/png",
      buffer: png,
    });
    await batchIp.fill("蜘蛛人");
    const priceVideo = row("待定售價", "亮銀龍").getByLabel(
      "待定售價 亮銀龍實拍影片",
      { exact: true },
    );
    await priceVideo.setInputFiles({
      name: "price-pending.mov",
      mimeType: "video/quicktime",
      buffer: Buffer.from("retained while setting unified price"),
    });
    const pricePreview = await row("待定售價", "亮銀龍")
      .getByRole("img")
      .getAttribute("src");
    await batchDialog
      .getByRole("button", { name: "前往設定統一售價", exact: true })
      .click();
    await batchDialog.waitFor({ state: "hidden" });
    assert.equal(await uniformPrice.isVisible(), true);
    await uniformPrice.fill("350");
    await page
      .getByRole("button", { name: "儲存統一價格", exact: true })
      .click();
    await page.getByRole("status").filter({ hasText: "設定已儲存" }).waitFor();
    assert.equal(await createFirstForm.isEnabled(), true);
    assert.equal(
      await page.getByLabel("新表單名稱", { exact: true }).isVisible(),
      true,
    );
    assert.equal(setupActions[2].action, "price");
    assert.equal(setupActions[2].price, 350);
    await openBatch.click();
    assert.equal(await batchIp.inputValue(), "蜘蛛人");
    assert.equal(
      await row("待定售價", "亮銀龍").getByRole("img").getAttribute("src"),
      pricePreview,
    );
    assert.equal(
      await priceVideo.evaluate((input) => input.files[0]?.name),
      "price-pending.mov",
    );
    assert.equal(await createBatch.isEnabled(), true);
    await closeBatch.click();
    assert.equal(errors.length, 0, errors.join("\n"));
    await page.close();
    console.log(
      `飯製 UI ${width}px：管理分頁與草稿保留、按需載入、送單收據、單品及文字批量上架、無庫存預購、影片預覽更新與失敗重試通過`,
    );
  }
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
