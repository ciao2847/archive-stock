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
  outfile: "/tmp/poster-reconciliation.js",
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
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {OrdersWorkspace} from './src/components/orders/OrdersWorkspace';import {ClaimFormPanel} from './src/components/claims/ClaimFormPanel';
const ownerId='${ownerId}';const orders=[{dbId:'order-1',ownerId,claimSubmissionId:1,status:'待包貨',items:[{productId:'product-1',quantity:1,packedQuantity:0,scannedQuantity:0,unitPrice:300}]},{dbId:'stall-1',id:'STALL-1',ownerId,source:'stall',customer:'攤位客人',customerContact:'',createdAt:'2026/12/11',status:'已取消',total:500,items:[],itemIds:[],packedIds:[]}];
const original=history.pushState.bind(history);history.pushState=(...args)=>{original(...args);dispatchEvent(new PopStateEvent('popstate'));};
createRoot(document.getElementById('root')).render(<OrdersWorkspace ownerId={ownerId} orders={orders} query='' onQueryChange={()=>{}} loading={false} onChanged={()=>{}} onPack={()=>{}} renderCustomerReconciliation={entries=><ClaimFormPanel ownerId={ownerId} inventoryName='測試庫藏' products={[]} orders={orders} managementEntries={entries} reconciliationOnly/>}/>);`,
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
    await page.addInitScript(() => {
      window.confirm = () => true;
    });
    let records = [
      {
        source: "claim",
        id: 1,
        formId: 1,
        formTitle: "沙丘海報盒和20張海報｜超長活動名稱與多款商品對帳測試",
        confirmationCode: "HD-1",
        nickname: "對帳客人",
        phone: "0912345678",
        paymentStatus: "pending",
        createdAt: "2026-12-11T00:00:00Z",
        items: [
          {
            id: 1,
            name: "測試商品",
            sku: "A000001",
            quantity: 1,
            unitPrice: 300,
          },
        ],
        payments: [],
      },
    ];
    records.push({
      ...structuredClone(records[0]),
      id: 2,
      confirmationCode: "HD-2",
      nickname: "另一位客人",
      phone: "0987654321",
    });
    let readCount = 0;
    await page.route("**/api/claim-forms?**", async (route) => {
      const scope = new URL(route.request().url()).searchParams.get("scope");
      if (scope === "all") readCount++;
      await route.fulfill({
        json: {
          success: true,
          data:
            scope === "all"
              ? { submissions: structuredClone(records) }
              : {
                  forms: [],
                  form: null,
                  submissions: [],
                  productTotals: [],
                  summary: {
                    submissionCount: 0,
                    customerCount: 0,
                    itemCount: 0,
                    estimatedTotal: 0,
                  },
                  pagination: {
                    page: 1,
                    pageSize: 20,
                    total: 0,
                    totalPages: 1,
                  },
                },
        },
      });
    });
    await page.route("**/api/claim-payments", async (route) => {
      const input = route.request().postDataJSON();
      if (route.request().method() === "DELETE") {
        records[0].payments = records[0].payments.filter(
          (payment) => payment.id !== input.paymentId,
        );
        records[0].paymentStatus = records[0].payments.length
          ? "half_paid"
          : "pending";
        await route.fulfill({
          json: { success: true, data: { paymentId: input.paymentId } },
        });
        return;
      }

      const id = records[0].payments.length + 1;
      records[0].payments.push({
        id,
        amount: input.amount,
        transferredAt: input.transferredAt,
        createdAt: input.transferredAt,
        payerAccountLastFive: input.payerAccountLastFive,
        note: input.note,
      });
      records[0].paymentStatus =
        records[0].payments.reduce((sum, payment) => sum + payment.amount, 0) >=
        300
          ? "paid"
          : "half_paid";
      await route.fulfill({ json: { success: true, data: { paymentId: id } } });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/orders`);
    await page.getByRole("button", { name: /全部顧客/ }).click();
    const list = page.getByRole("region", {
      name: "跨表單對帳清單",
      includeHidden: true,
    });
    const row = list.getByRole("button", {
      name: "查看 對帳客人 的明細",
      exact: true,
      includeHidden: true,
    });
    await row.waitFor();
    await row.getByText("$300", { exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.has("tab"), false);
    assert.equal(
      await list.getByRole("button", { includeHidden: true }).count(),
      3,
    );
    await list
      .getByRole("button", { name: "查看 攤位客人 的明細", exact: true })
      .waitFor();

    await page.screenshot({
      path: `/tmp/poster-reconciliation-list-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("group", { name: "訂單來源", exact: true })
      .getByRole("button", { name: "預售訂購", exact: true })
      .click();
    assert.equal(new URL(page.url()).searchParams.get("source"), "claim");
    await row.click();

    await page
      .getByRole("button", { name: "查看此客戶所有訂單", exact: true })
      .click();
    const search = page.getByRole("searchbox", {
      name: "搜尋訂購編號、電話、暱稱或商品",
    });
    await search.waitFor();
    assert.equal(await search.inputValue(), "0912345678");
    assert.equal(
      new URL(page.url()).searchParams.get("customer"),
      "0912345678",
    );
    assert.equal(new URL(page.url()).searchParams.has("source"), false);
    assert.equal(new URL(page.url()).searchParams.has("tab"), false);
    assert.equal(
      await list.getByRole("button", { includeHidden: true }).count(),
      1,
    );
    await search.fill("");
    assert.equal(
      await list.getByRole("button", { includeHidden: true }).count(),
      3,
    );
    await row.click();
    await page.getByRole("button", { name: "登記匯款", exact: true }).click();
    let form = page.getByRole("form", { name: "匯款紀錄表單" });
    await form.getByRole("spinbutton", { name: "匯款金額" }).fill("100");
    await form.getByLabel("匯款帳號末五碼（選填）").fill("46623");
    await form
      .getByRole("button", { name: "儲存匯款紀錄", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: "已登記「對帳客人」匯款 $100" })
      .waitFor();
    await row.getByText("$200", { exact: true }).waitFor({ state: "attached" });
    assert.equal(records[0].payments.length, 1);
    const history = page.getByRole("region", { name: "匯款紀錄", exact: true });
    await history.getByText("末五碼：46623", { exact: true }).waitFor();
    assert.equal(
      await history
        .getByText("$100", { exact: true })
        .evaluate((element) => getComputedStyle(element).fontSize),
      "13px",
    );
    assert.equal(
      await history
        .locator("p")
        .first()
        .evaluate((element) => getComputedStyle(element).fontSize),
      "13px",
    );
    await page.getByText("詳細資料", { exact: true }).click();
    await page
      .getByText("活動：沙丘海報盒和20張海報｜超長活動名稱與多款商品對帳測試", {
        exact: true,
      })
      .waitFor();
    assert.ok(
      await page
        .locator("article")
        .evaluate((element) => element.scrollWidth <= element.clientWidth),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: `/tmp/poster-reconciliation-detail-${width}.png`,
      fullPage: true,
    });
    await page.getByText("詳細資料", { exact: true }).click();

    await page.getByRole("button", { name: "登記匯款", exact: true }).click();
    form = page.getByRole("form", { name: "匯款紀錄表單" });
    assert.equal(
      await form.getByRole("spinbutton", { name: "匯款金額" }).inputValue(),
      "200",
    );
    await form
      .getByRole("button", { name: "儲存匯款紀錄", exact: true })
      .click();
    await page
      .getByRole("button", { name: "已結清 (1)", exact: true })
      .waitFor();
    await row
      .getByText("已付全額", { exact: true })
      .waitFor({ state: "attached" });
    assert.equal(records[0].payments.length, 2);
    // Reversal must also update the same view without a document reload.
    await page
      .getByRole("button", { name: "刪除匯款紀錄", exact: true })
      .last()
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: "匯款紀錄已刪除" })
      .waitFor();
    await row.getByText("$200", { exact: true }).waitFor({ state: "attached" });
    assert.equal(records[0].payments.length, 1);
    // Returning to the browser refreshes changes made elsewhere.
    records[0].nickname = "更新後客人";
    const previousReads = readCount;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page
      .getByRole("button", {
        name: "查看 更新後客人 的明細",
        exact: true,
        includeHidden: true,
      })
      .waitFor({ state: "attached" });
    assert.ok(readCount > previousReads);
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      `PASS ${width}px: shared reconciliation list; partial/full payment, reversal and focus refresh update balances and status without reload`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
