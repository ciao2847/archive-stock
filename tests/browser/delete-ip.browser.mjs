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
  outfile: "/tmp/poster-delete-ip.js",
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
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {ClaimFormPanel} from './src/components/claims/ClaimFormPanel';createRoot(document.getElementById('root')).render(<ClaimFormPanel ownerId='${ownerId}' inventoryName='測試庫藏' products={[]} orders={[]} initialTab='settings'/>);`,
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
  for (const width of [320, 390, 768, 1024, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let deleted = false,
      deleteCalls = 0;
    const form = {
      id: 7,
      publicToken: "test-token",
      title: "沙丘海報盒和20張海報",
      isOpen: true,
      description: "",
      products: [],
    };
    await page.route("**/api/claim-forms**", async (route) => {
      if (route.request().method() === "DELETE") {
        deleteCalls++;
        assert.deepEqual(route.request().postDataJSON(), {
          ownerId,
          formId: 7,
        });
        if (deleteCalls === 1) {
          await route.fulfill({
            status: 400,
            json: { success: false, error: "刪除失敗，請重試" },
          });
          return;
        }
        await new Promise((done) => setTimeout(done, 400));
        deleted = true;
        await route.fulfill({
          json: { success: true, data: { deleted: true, formId: 7 } },
        });
        return;
      }
      await route.fulfill({
        json: {
          success: true,
          data: {
            forms: deleted ? [] : [form],
            form: deleted ? null : form,
            submissions: [],
            productTotals: [],
            summary: {
              submissionCount: 0,
              customerCount: 0,
              itemCount: 0,
              estimatedTotal: 0,
            },
            pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          },
        },
      });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/claims`);
    await page.getByRole("button", { name: "移除 IP", exact: true }).click();
    let dialog = page.getByRole("dialog", {
      name: "移除 IP 訂購頁",
      exact: true,
    });
    await dialog.waitFor();
    await dialog.getByText("沙丘海報盒和20張海報", { exact: true }).waitFor();
    let input = dialog.getByLabel("請輸入「刪除」確認");
    let confirm = dialog.getByRole("button", { name: "永久刪除", exact: true });
    assert.equal(await confirm.isDisabled(), true);
    await input.fill("刪");
    assert.equal(await confirm.isDisabled(), true);
    await input.press("Enter");
    assert.equal(deleteCalls, 0);
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    assert.equal(await dialog.count(), 0);
    // The settings entry shares the same confirmation and starts with empty input.
    await page.getByRole("button", { name: "移除此 IP", exact: true }).click();
    dialog = page.getByRole("dialog", { name: "移除 IP 訂購頁", exact: true });
    input = dialog.getByLabel("請輸入「刪除」確認");
    assert.equal(await input.inputValue(), "");
    await page.keyboard.press("Escape");
    assert.equal(await dialog.count(), 0);
    assert.equal(deleteCalls, 0);
    await page.getByRole("button", { name: "移除 IP", exact: true }).click();
    dialog = page.getByRole("dialog", { name: "移除 IP 訂購頁", exact: true });
    input = dialog.getByLabel("請輸入「刪除」確認");
    confirm = dialog.getByRole("button", { name: "永久刪除", exact: true });
    await input.fill("刪除");
    assert.equal(await confirm.isDisabled(), false);
    await page.screenshot({
      path: `/tmp/poster-delete-ip-${width}.png`,
      fullPage: true,
    });
    await confirm.click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "刪除失敗，請重試" })
      .waitFor();
    assert.equal(await confirm.isDisabled(), true);
    assert.equal(await input.inputValue(), "");
    await input.fill("刪除");
    await confirm.click();
    assert.equal(
      await dialog
        .getByRole("button", { name: "取消", exact: true })
        .isDisabled(),
      true,
    );
    await page.keyboard.press("Escape");
    assert.equal(await dialog.count(), 1);
    await page
      .getByText("已成功移除「沙丘海報盒和20張海報」IP 訂購頁。", {
        exact: true,
      })
      .waitFor();
    assert.equal(await dialog.count(), 0);
    assert.equal(deleteCalls, 2);
    assert.equal(deleted, true);
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      `PASS ${width}px: both delete entries require typed confirmation, cancel/Escape, error retry and pending lock`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
