import assert from "node:assert/strict";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { build } from "esbuild";
import { compile } from "sass";
import { chromium } from "playwright";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bundle = await build({
  outfile: "/tmp/packing-addons-ui.js",
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  alias: { "@": resolve("src") },
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
  plugins: [
    {
      name: "scss",
      setup(b) {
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
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{PackingPanel}from'./src/components/packing/PackingPanel';createRoot(document.getElementById('root')).render(<PackingPanel customer={{key:'same',ownerId:'${id(1)}',name:'測試顧客',orders:[{}]}} products={[]} packerName='包貨員'/>);`,
  },
});
const css =
  bundle.outputFiles
    .filter((f) => f.path.endsWith(".css"))
    .map((f) => f.text)
    .join("\n") +
  compile("styles/app.global.scss", { logger: { warn() {}, debug() {} } }).css;
const server = createServer((req, res) => {
  res.setHeader(
    "Content-Type",
    req.url === "/app.js"
      ? "text/javascript"
      : req.url === "/app.css"
        ? "text/css"
        : "text/html",
  );
  res.end(
    req.url === "/app.js"
      ? bundle.outputFiles.find((f) => f.path.endsWith(".js")).text
      : req.url === "/app.css"
        ? css
        : '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root" style="padding:16px"></div><script src="/app.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
try {
  for (const width of [375, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    let addons = [],
      count = 1,
      attempt = 0;
    const creates = new Map();
    let paid = 0,
      refunds = 0;
    const pkg = () => ({
      id: id(2),
      packageNo: "PACK-TEST",
      customerName: "測試顧客",
      scannedCount:
        1 +
        addons
          .filter((a) => a.state === "paid")
          .reduce((n, a) => n + a.quantity, 0),
      orders: [
        {
          orderId: id(3),
          orderNo: "ORIGINAL",
          status: "pending",
          items: [
            {
              orderItemId: id(4),
              productId: id(5),
              sku: "A000001",
              name: "原訂單商品",
              quantity: 1,
              packedQuantity: 0,
              scannedQuantity: 1,
              packageQuantity: 1,
            },
          ],
        },
      ],
    });
    await page.route("**/api/packing/addons", async (route) => {
      const r = route.request().postDataJSON();
      let data = { addons };
      if (r.action === "inspect")
        data = {
          productId: id(6),
          sku: "A000002",
          name: "追加海報",
          price: 350,
          available: 5,
          value: r.value,
        };
      if (r.action === "add") {
        attempt++;
        if (!creates.has(r.requestId)) {
          const addon = {
            orderId: id(100 + count++),
            orderNo: "ADDON-" + count,
            parentOrderId: id(3),
            state: "pending",
            amount: r.quantity * r.unitPrice,
            quantity: r.quantity,
            unitPrice: r.unitPrice,
            productId: id(6),
            sku: "A000002",
            name: "追加海報",
          };
          addons.push(addon);
          creates.set(r.requestId, addon);
        }
        data = { addons };
        if (attempt === 1) return route.abort("failed");
      }
      if (r.action === "cancel") {
        addons.find((a) => a.orderId === r.orderId).state = "cancelled";
        data = { addons };
      }
      if (r.action === "checkout") {
        paid++;
        for (const a of addons.filter((a) => r.orderIds.includes(a.orderId))) {
          a.state = "paid";
          a.paymentMethod = r.method;
        }
        data = { addons };
      }
      if (r.action === "refund") {
        refunds++;
        const a = addons.find((a) => a.orderId === r.orderId);
        a.state = "refunded";
        a.refundMethod = r.method;
        data = { addons };
      }
      await route.fulfill({ json: { success: true, data } });
    });
    await page.route("**/api/packing?*", (r) =>
      r.fulfill({ json: { success: true, data: pkg() } }),
    );
    await page.route("**/api/packing", async (r) => {
      let input = r.request().postDataJSON();
      await r.fulfill({
        json: {
          success: true,
          data:
            input.action === "scan"
              ? {
                  result: { valid: false, reason: "no_customer_item" },
                  method: "manual_sku",
                }
              : pkg(),
        },
      });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const complete = page.getByRole("button", {
      name: "完成本次包裝",
      exact: true,
    });
    await complete.waitFor();
    await page.waitForFunction(
      () =>
        !document
          .querySelector('[aria-label="本次追加商品"]')
          .getAttribute("aria-busy") ||
        document
          .querySelector('[aria-label="本次追加商品"]')
          .getAttribute("aria-busy") === "false",
    );
    await page.getByPlaceholder("輸入商品 ID，例如 A000004").fill("A000002");
    await page.getByRole("button", { name: "確認", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "追加商品給 測試顧客" });
    await dialog.waitFor();
    const dialogBox = await dialog.boundingBox();
    assert.ok(
      Math.abs(dialogBox.x + dialogBox.width / 2 - width / 2) <= 1,
      "addition dialog is horizontally centered",
    );
    assert.ok(
      Math.abs(dialogBox.y + dialogBox.height / 2 - 500) <= 1,
      "addition dialog is vertically centered",
    );

    await dialog.getByLabel("追加數量", { exact: true }).fill("2");
    await dialog.getByLabel("追加單價", { exact: true }).fill("300");
    await dialog.getByRole("button", { name: "確認追加並預留" }).click();
    await dialog.getByRole("button", { name: "重試確認追加" }).waitFor();
    await dialog.getByRole("button", { name: "重試確認追加" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(addons.length, 1);
    assert.equal(await complete.isDisabled(), true);
    const panel = page.getByRole("region", { name: "本次追加商品" });
    await panel.getByLabel("實收金額", { exact: true }).fill("300");
    await panel.getByRole("checkbox").check();
    assert.equal(
      await panel
        .getByRole("button", { name: "確認收款並加入本次包裝" })
        .isDisabled(),
      true,
    );
    await panel.getByLabel("實收金額", { exact: true }).fill("600");
    await panel.getByRole("checkbox").check();
    await panel.getByRole("button", { name: "確認收款並加入本次包裝" }).click();
    await panel.getByText(/追加款已登記收齊/).waitFor();
    assert.equal(paid, 1);
    assert.equal(await complete.isEnabled(), true);
    await panel.getByRole("button", { name: "登記退款並取消" }).click();
    const refund = page.getByRole("dialog", { name: "確認追加退款並取消" });
    assert.equal(
      await refund
        .getByRole("button", { name: "已退款，取消追加" })
        .isDisabled(),
      true,
    );
    await refund.getByRole("textbox").fill("退款");
    await refund.getByRole("button", { name: "已退款，取消追加" }).click();
    await panel.getByText(/已退款／已取消/).waitFor();
    assert.equal(refunds, 1);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS ${width}px: scan addition, retry, full payment gate, automatic verification and typed refund`,
    );
  }
} finally {
  await browser.close();
  server.close();
}
