import ExcelJS from "exceljs";
// Run after npm run build: node tests/browser/stall-checkout.browser.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { compile } from "sass";
import { chromium } from "playwright";
const ownerId = "00000000-0000-4000-8000-000000000001";
const bundle = await build({
  outfile: "/tmp/poster-procurement-export.js",
  plugins: [
    {
      name: "next-navigation-fixture",
      setup(builder) {
        builder.onResolve({ filter: /^next\/navigation$/ }, () => ({
          path: "navigation",
          namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `import {useSyncExternalStore} from 'react';export function usePathname(){return location.pathname;}export function useSearchParams(){const value=useSyncExternalStore(callback=>{window.addEventListener('popstate',callback);return()=>window.removeEventListener('popstate',callback);},()=>location.search,()=> '');return new URLSearchParams(value);}`,
          resolveDir: process.cwd(),
        }));
      },
    },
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
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{ClaimFormPanel}from'./src/components/claims/ClaimFormPanel';const products=[{dbId:'product-1',id:'A000001',name:'主檔名稱',work:'沙丘',category:'海報',country:'香港',source:'',location:'未指定',stock:0,price:300,status:'售罄',accent:'#5285ae',thumbnail:'/product.webp',image:'/product.webp'}];createRoot(document.getElementById('root')).render(<ClaimFormPanel ownerId='${ownerId}' inventoryName='測試庫藏' products={products} orders={[]}/>);`,
  },
});
const css =
  (
    await Promise.all(
      (await readdir(".next/static/chunks"))
        .filter((name) => name.endsWith(".css"))
        .map((name) => readFile(`.next/static/chunks/${name}`, "utf8")),
    )
  ).join("\n") +
  "\n" +
  bundle.outputFiles
    .filter((file) => file.path.endsWith(".css"))
    .map((file) => file.text)
    .join("\n");
const server = createServer((request, response) => {
  if (request.url === "/app.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(
      bundle.outputFiles.find((file) => file.path.endsWith(".js")).text,
    );
  } else if (request.url === "/app.css") {
    response.setHeader("Content-Type", "text/css");
    response.end(css);
  } else {
    response.setHeader("Content-Type", "text/html");
    response.end(
      '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><style>#root{padding:24px}@media(max-width:991.98px){#root{padding:16px}}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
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
  for (const width of [390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      acceptDownloads: true,
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const webp = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 120;
      canvas.height = 180;
      const context = canvas.getContext("2d");
      context.fillStyle = "#5285ae";
      context.fillRect(0, 0, 120, 180);
      return canvas.toDataURL("image/webp").split(",")[1];
    });
    let pictureRequests = 0;
    await page.route("**/product.webp", async (route) => {
      pictureRequests++;
      await new Promise((done) => setTimeout(done, 300));
      await route.fulfill({
        contentType: "image/webp",
        body: Buffer.from(webp, "base64"),
      });
    });
    const totals = [
      {
        productId: "product-1",
        sku: "A000001",
        name: "沙丘海報盒和20張海報｜完整商品名稱",
        quantity: 5,
        paidQuantity: 3,
        customerCount: 2,
      },
      {
        productId: "product-2",
        sku: "A000002",
        name: "沒有圖片的商品",
        quantity: 2,
        paidQuantity: 2,
        customerCount: 1,
      },
      {
        productId: "product-3",
        sku: "A000003",
        name: "尚未付款",
        quantity: 1,
        paidQuantity: 0,
        customerCount: 1,
      },
    ];
    const form = {
      id: 1,
      publicToken: "test-token",
      title: "沙丘採購",
      isOpen: true,
      products: [],
    };
    await page.route("**/api/claim-forms?**", (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            forms: [form],
            form,
            submissions: [],
            productTotals: totals,
            summary: {
              submissionCount: 3,
              customerCount: 3,
              itemCount: 8,
              estimatedTotal: 2400,
            },
            pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          },
        },
      }),
    );
    await page.route("**/api/claim-procurement?**", (route) =>
      route.fulfill({
        status: 503,
        json: { success: false, error: "測試不載入批次資料" },
      }),
    );
    await page.goto(`http://127.0.0.1:${server.address().port}/claims`);
    const button = page.getByRole("button", {
      name: "下載採購 Excel（含圖片）",
      exact: true,
    });
    await button.waitFor();
    const downloaded = page.waitForEvent("download");
    await button.click();
    await page
      .getByRole("button", { name: "正在準備圖片與檔案…", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "正在準備圖片與檔案…", exact: true })
        .isDisabled(),
      true,
    );
    const download = await downloaded;
    assert.ok(download.suggestedFilename().endsWith(".xlsx"));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await readFile(await download.path()));
    const sheet = workbook.getWorksheet("採購統計");
    assert.equal(sheet.rowCount, 3);
    assert.equal(sheet.getCell("C2").value, totals[0].name);
    assert.equal(sheet.getCell("D2").value, 3);
    assert.equal(sheet.getCell("D3").value, 2);
    assert.equal(sheet.getCell("A3").value, "未提供圖片");
    const drawings = sheet.getImages();
    assert.equal(drawings.length, 1);
    const image = workbook.getImage(Number(drawings[0].imageId));
    assert.equal(image.extension, "png");
    assert.ok(image.buffer.byteLength > 0);
    assert.equal(pictureRequests, 1);
    await button.waitFor();
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: Excel download embeds converted WebP image with full names and paid quantities; missing images retained and export locked while preparing`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
