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
  outfile: "/tmp/poster-availability-switch.js",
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
    contents: `import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{ClaimSubmissionsView}from'./src/components/claims/ClaimSubmissionsView';
const data={form:{id:1,title:'沙丘海報盒和20張海報｜完整活動名稱',products:[]},submissions:[],productTotals:[],summary:{submissionCount:0,customerCount:0,itemCount:0,estimatedTotal:0},pagination:{page:1,pageSize:20,total:0,totalPages:1}};
function App(){const[open,setOpen]=useState(true);const[closesAt]=useState(()=>location.search.includes('past')?'2020-01-01T00:00:00Z':location.search.includes('soon')?new Date(Date.now()+1500).toISOString():undefined);return <ClaimSubmissionsView ownerId='${ownerId}' data={{...data,form:{...data.form,closesAt}}} fixedView='procurement' loading={false} products={[]} orders={[]} customerPhone='' publicPath='/form/d53bb6ac-9e1c-4792-9aac-9ff4f4a5948d' isOpen={open} onToggleOpen={async()=>{window.toggleCalls=(window.toggleCalls??0)+1;await new Promise(done=>setTimeout(done,250));setOpen(value=>!value)}} onNavigateToSettings={()=>{}} onClearCustomerSearch={async()=>{}} onReload={async()=>{}} onDeleteSubmission={async()=>{}} onDownloadSummary={()=>{}} onRecordPayment={async()=>{}}/>};createRoot(document.getElementById('root')).render(<App/>);`,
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
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.confirm = () => true;
    });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const control = page.getByRole("switch", { name: "接收訂購", exact: true });
    await control.waitFor();
    const title = page.getByRole("heading", {
      name: "沙丘海報盒和20張海報｜完整活動名稱",
      exact: true,
    });
    const card = title.locator("xpath=../..");
    const bounds = await control.boundingBox();
    const cardBounds = await card.boundingBox();
    const titleBounds = await title.boundingBox();
    assert.ok(bounds.width >= 44 && bounds.height >= 44);
    assert.ok(bounds.x >= titleBounds.x + titleBounds.width);
    assert.ok(bounds.y < cardBounds.y + 70);
    assert.ok(bounds.x + bounds.width <= cardBounds.x + cardBounds.width - 12);
    assert.equal(
      await page
        .getByText("暫停後不接受新訂購，既有訂購紀錄會保留。", { exact: true })
        .count(),
      0,
    );
    assert.equal(await control.getAttribute("aria-describedby"), null);
    assert.equal(await control.getAttribute("aria-checked"), "true");
    await page.screenshot({
      path: `/tmp/poster-availability-switch-${width}.png`,
      fullPage: true,
    });
    await control.click();
    assert.equal(await control.getAttribute("aria-busy"), "true");
    assert.equal(await control.isDisabled(), true);
    await page.getByRole("status").filter({ hasText: "已暫停" }).waitFor();
    assert.equal(await control.getAttribute("aria-checked"), "false");
    await control.focus();
    await control.press("Space");
    await page.getByRole("status").filter({ hasText: "接收中" }).waitFor();
    assert.equal(await control.getAttribute("aria-checked"), "true");
    assert.equal(await page.evaluate(() => window.toggleCalls), 2);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: top-right availability switch, 44px target, no description, saving lock and keyboard toggle`,
    );
    await page.close();
  }
  for (const deadline of ["past", "soon"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 900 },
    });
    await page.goto(
      `http://127.0.0.1:${server.address().port}/?deadline=${deadline}`,
    );
    const control = page.getByRole("switch", { name: "接收訂購", exact: true });
    await control.waitFor();
    if (deadline === "soon")
      assert.equal(await control.getAttribute("aria-checked"), "true");
    await page.getByRole("status").filter({ hasText: "已截止" }).waitFor();
    assert.equal(await control.getAttribute("aria-checked"), "false");
    assert.equal(await control.isDisabled(), true);
    console.log(
      `PASS deadline ${deadline}: switch is off and cannot reopen an expired form without reloading`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
