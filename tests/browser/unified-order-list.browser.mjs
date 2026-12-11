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
  outfile: "/tmp/poster-unified-order-list.js",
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
    contents: `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {OrdersWorkspace} from './src/components/orders/OrdersWorkspace';import {ClaimFormPanel} from './src/components/claims/ClaimFormPanel';
const orders=[1,2].map(n=>({dbId:'stall-'+n,id:'STALL-00000'+n,source:'stall',customer:'攤位客人'+n,ownerId:'${ownerId}',createdAt:'2026/12/11 10:00',status:n===1?'已包裝':'已取消',payment:'已付款',total:300*n,items:[],itemIds:[],packedIds:[]}));
function App(){const [query,setQuery]=useState('');return <OrdersWorkspace ownerId='${ownerId}' orders={orders.filter(o=>JSON.stringify(o).includes(query))} query={query} onQueryChange={setQuery} loading={false} onChanged={()=>{window.changed=true}} onPack={()=>{}} renderClaimManagement={(submissions,onReload,entries)=><ClaimFormPanel ownerId='${ownerId}' inventoryName='測試庫藏' products={[]} orders={orders} managementSubmissions={submissions} managementEntries={entries} managementQuery={query} onManagementReload={onReload}/>}/>};
const original=history.pushState.bind(history);history.pushState=(...args)=>{original(...args);dispatchEvent(new PopStateEvent('popstate'));};createRoot(document.getElementById('root')).render(<App/>);`,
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
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const submissions = Array.from({ length: 10 }, (_, index) => ({
      source: index === 9 ? "bundle" : "claim",
      id: index + 1,
      formId: 1,
      formTitle: "預售活動",
      confirmationCode: `HD-${index + 1}`,
      nickname: `預售客人${index + 1}`,
      phone: "0912345678",
      paymentStatus: "pending",
      createdAt: "2026-12-10T00:00:00Z",
      items: [
        { id: 1, name: "預售商品", sku: "PRE-01", quantity: 1, unitPrice: 300 },
      ],
      payments: [],
    }));
    await page.route("**/api/claim-forms?**", (route) =>
      route.fulfill({
        json: {
          success: true,
          data:
            new URL(route.request().url()).searchParams.get("scope") === "all"
              ? { submissions }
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
      }),
    );
    let paymentPayload;
    await page.route("**/api/claim-payments", async (route) => {
      paymentPayload = route.request().postDataJSON();
      const submission = submissions.find(
        (row) => row.id === paymentPayload.submissionId,
      );
      submission.paymentStatus = "paid";
      submission.payments = [
        {
          id: 1,
          amount: paymentPayload.amount,
          transferredAt: paymentPayload.transferredAt,
          createdAt: paymentPayload.transferredAt,
          payerAccountLastFive: paymentPayload.payerAccountLastFive,
          note: paymentPayload.note,
        },
      ];
      await route.fulfill({ json: { success: true, data: { paymentId: 1 } } });
    });
    await page.route("**/api/checkout/orders?**", (route) => {
      const query = new URL(route.request().url()).searchParams.get("query");
      return route.fulfill({
        json: {
          success: true,
          data: {
            orders: [
              {
                id: query === "STALL-000001" ? "stall-1" : "stall-2",
                orderNo: query,
                createdAt: "2026-12-11T02:00:00Z",
                status: query === "STALL-000001" ? "packed" : "cancelled",
                revision: 0,
                note: "現場備註",
                settled: false,
                total: 300,
                items: [
                  {
                    id: "item-1",
                    productId: "product-1",
                    sku: "A000001",
                    name: "現場商品完整名稱",
                    quantity: 1,
                    unitPrice: 300,
                    stock: 2,
                  },
                ],
              },
            ],
            total: 1,
            page: 1,
            pageSize: 20,
          },
        },
      });
    });
    const url = `http://127.0.0.1:${server.address().port}/orders`;
    await page.goto(url);
    const list = page.getByRole("group", { name: "顧客清單", exact: true });
    await page
      .getByRole("heading", { name: "訂購清單 · 12 筆", exact: true })
      .waitFor();
    assert.equal(await list.getByRole("button").count(), 10);
    assert.equal(await page.locator("tbody tr").count(), 0);
    assert.equal(
      await page
        .getByRole("group", { name: "訂單來源" })
        .getByRole("button", { name: "一般訂單", exact: true })
        .count(),
      0,
    );
    const stall = list.getByRole("button", {
      name: "查看 攤位客人1 的明細",
      exact: true,
    });
    const claim = list.getByRole("button", {
      name: "查看 預售客人1 的明細",
      exact: true,
    });
    assert.equal(
      await stall.getAttribute("class"),
      (await claim.getAttribute("class")).replace(
        "border-line bg-white hover:border-primary/50",
        "border-primary bg-primary-soft/55",
      ),
    );
    await page.screenshot({
      path: `/tmp/poster-unified-order-list-${width}.png`,
      fullPage: true,
    });
    await stall.click();
    await page
      .getByRole("article", { name: "攤位訂單 STALL-000001" })
      .getByRole("button", { name: "編輯訂單", exact: true })
      .waitFor();
    await page
      .getByRole("article", { name: "攤位訂單 STALL-000001" })
      .getByRole("button", { name: "撤銷並復原", exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("region", { name: "攤位訂單清單" }).count(),
      0,
    );
    await page.getByText("查看商品明細", { exact: false }).click();
    await page.getByText("現場商品完整名稱", { exact: true }).waitFor();
    await page.reload();
    await page
      .getByRole("heading", { name: "訂購清單 · 12 筆", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "下一頁", exact: true }).click();
    await list
      .getByRole("button", { name: "查看 預售客人9 的明細", exact: true })
      .waitFor();
    assert.equal(await list.getByRole("button").count(), 2);
    await page
      .getByRole("button", { name: "查看 預售客人9 的明細", exact: true })
      .click();
    await page
      .getByRole("region", { name: "訂購明細" })
      .getByText("預售客人9", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByText("快速付款狀態", { exact: true }).count(),
      0,
    );
    const paymentSection = page.getByRole("region", { name: "訂購明細" });
    await paymentSection
      .getByRole("button", { name: "登記匯款", exact: true })
      .click();
    const paymentForm = page.getByRole("form", { name: "匯款紀錄表單" });
    await paymentForm.waitFor();
    assert.equal(
      await paymentForm
        .getByRole("spinbutton", { name: "匯款金額" })
        .inputValue(),
      "300",
    );
    await paymentForm
      .getByRole("button", { name: "儲存匯款紀錄", exact: true })
      .click();
    await page.getByText("匯款紀錄已儲存。", { exact: true }).waitFor();
    assert.equal(paymentPayload.amount, 300);
    assert.equal(paymentPayload.submissionId, 9);
    assert.equal(
      await paymentSection
        .getByRole("button", { name: "登記匯款", exact: true })
        .count(),
      0,
    );

    await page.reload();
    await page
      .getByRole("searchbox", { name: "搜尋訂單" })
      .fill("STALL-000002");
    await page
      .getByRole("heading", { name: "訂購清單 · 1 筆", exact: true })
      .waitFor();
    await list
      .getByRole("button", { name: "查看 攤位客人2 的明細", exact: true })
      .waitFor();
    await page
      .getByRole("group", { name: "訂單來源" })
      .getByRole("button", { name: "預售訂購", exact: true })
      .click();
    assert.equal(
      await list.getByRole("button", { name: /攤位客人/ }).count(),
      0,
    );
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      `PASS ${width}px: stall and claim orders share one list, total and pagination; stall details/actions, search and source filters`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
