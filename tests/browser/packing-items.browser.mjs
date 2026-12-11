import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { build } from "esbuild";
import { compile } from "sass";
import { chromium } from "playwright";

const name =
  "🇭🇰 【港版–哥吉拉】 F款 第二款 超長完整商品名稱 D-BOX IMAX 特別場限定海報";
const picture =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="160"><rect width="100" height="160" fill="#5285ae"/><circle cx="50" cy="65" r="30" fill="#ffda87"/></svg>',
  );
const packageData = {
  id: "package-1",
  packageNo: "PK-1",
  customerName: "測試顧客",
  scannedCount: 1,
  orders: [
    {
      orderId: "order-1",
      orderNo: "HD-239BFA43AD",
      status: "pending",
      items: [
        {
          orderItemId: "item-1",
          productId: "product-1",
          sku: "A000514",
          name,
          quantity: 2,
          packedQuantity: 0,
          packageQuantity: 0,
        },
        {
          orderItemId: "item-2",
          productId: "product-2",
          sku: "A000579",
          name: "沒有圖片的商品也要完整顯示品名",
          quantity: 1,
          packedQuantity: 0,
          packageQuantity: 1,
        },
      ],
    },
  ],
};
const bundle = await build({
  outfile: "/tmp/poster-packing-items.js",
  plugins: [
    {
      name: "styles",
      setup(builder) {
        builder.onLoad({ filter: /\.module\.scss$/ }, (args) => ({
          contents: compile(args.path).css,
          loader: "local-css",
          resolveDir: resolve(args.path, ".."),
        }));
      },
    },
  ],
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  alias: { "@": resolve("src") },
  define: { "process.env.NODE_ENV": '"development"' },
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {PackingPanel} from './src/components/packing/PackingPanel';
    const products=[{dbId:'product-1',name:'主檔名稱',thumbnail:${JSON.stringify(picture)},image:${JSON.stringify(picture)}}];
    createRoot(document.getElementById('root')).render(<PackingPanel customer={{key:'customer-1',ownerId:'owner-1',name:'測試顧客',orders:[{}]}} products={products} packerName='測試包貨員'/>);
  `,
  },
});
const css =
  bundle.outputFiles
    .filter((file) => file.path.endsWith(".css"))
    .map((file) => file.text)
    .join("\n") +
  compile("styles/app.global.scss", {
    logger: { warn() {}, debug() {} },
  }).css;
const server = createServer((request, response) => {
  if (request.url === "/app.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(
      bundle.outputFiles.find((file) => file.path.endsWith(".js")).text,
    );
  } else if (request.url === "/app.css") {
    response.setHeader("Content-Type", "text/css");
    response.end(css);
  } else if (request.url === "/api/packing") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ success: true, data: packageData }));
  } else {
    response.setHeader("Content-Type", "text/html");
    response.end(
      '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><style>#root{padding:16px;max-width:1280px;margin:auto}body{margin:0}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
    );
  }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const browser = await chromium.launch({
  executablePath: existsSync(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  )
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined,
  headless: true,
});
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const row = page.locator(".pack-item").first();
    await row.waitFor();
    const image = row.locator("img");
    assert.equal(await image.getAttribute("alt"), name);
    assert.equal(
      await image.evaluate((img) => img.complete && img.naturalWidth > 0),
      true,
    );
    assert.equal(await row.locator("b").textContent(), name);
    const layout = await row.locator("b").evaluate((el) => ({
      whiteSpace: getComputedStyle(el).whiteSpace,
      overflow: getComputedStyle(el).overflow,
      textOverflow: getComputedStyle(el).textOverflow,
      client: el.clientWidth,
      scroll: el.scrollWidth,
    }));
    assert.equal(layout.whiteSpace, "normal");
    assert.notEqual(layout.textOverflow, "ellipsis");
    assert.ok(layout.scroll <= layout.client + 1);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    if (width <= 600) {
      const title = await row.locator("b").boundingBox();
      const status = await row.locator(".packing-product-status").boundingBox();
      assert.ok(status.y >= title.y + title.height);
    }
    await page
      .getByRole("img", { name: "沒有圖片的商品也要完整顯示品名 尚無圖片" })
      .waitFor();
    await row.getByRole("button", { name: `查看 ${name} 的商品圖片` }).click();
    const preview = page.getByRole("dialog", { name: "商品圖片預覽" });
    await preview.waitFor();
    assert.equal(await preview.locator("img").getAttribute("src"), picture);
    await preview.getByRole("button", { name: "關閉圖片" }).click();
    assert.equal(await preview.count(), 0);
    await page.screenshot({
      path: `/tmp/poster-packing-items-${width}.png`,
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: product image, preview, complete name, status layout and no horizontal overflow`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
