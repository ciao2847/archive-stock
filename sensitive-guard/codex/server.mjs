import { createServer } from "node:http";
import { build } from "esbuild";
import { compile } from "sass";
import { store } from "../../inventory-assistant/claude/realistic-run.mts";
import { answer } from "../../src/lib/inventory-assistant/answer.ts";
import { input } from "../../src/lib/inventory-assistant/request.ts";

const host = "127.0.0.1:3217";
const inventory = "00000000-0000-4000-8000-000000000007";
const now = new Date("2026-12-22T06:00:00Z");
const customers = [
  "賴瑞",
  "小晴",
  "小宇",
  "林小美",
  "陳大華",
  "Momo",
  "Kiki",
  "阿明",
].map((name, i) => ({ id: "m" + i, name, nickname: null }));
const orders = customers.map((customer, i) => ({
  id: "o" + i,
  orderNo: "HD-202612000" + (i + 1),
  customer,
  paid: false,
  status: "pending",
  createdAt: now.toISOString(),
  shippedAt: null,
  discount: 0,
  shippingIncome: 0,
  items: [
    { sku: "P1", name: "電次海報", quantity: 1, packed: 0, unitPrice: 300 },
  ],
}));
const fixtures = {
  ...store,
  customers: async () => customers,
  orders: async (f = {}) =>
    orders.filter(
      (o) =>
        (!f.customerId || o.customer.id === f.customerId) &&
        (!f.orderId || o.id === f.orderId),
    ),
};
const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents: `
    import {createRoot} from "react-dom/client";
    import {Assistant} from "./src/components/assistant/Assistant";
    import {productionExchange} from "./src/components/assistant/production-exchange";
    const inventory="${inventory}";
    createRoot(document.querySelector("main")).render(<Assistant name="M7 隔離庫藏 · 測試店員" inventory={inventory} exchange={productionExchange(inventory,location.pathname.slice(1)||"inventory")}/>);`,
  },
  jsx: "automatic",
  bundle: true,
  write: false,
  outfile: "site.js",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "sass",
      setup(b) {
        b.onLoad({ filter: /\.scss$/ }, ({ path }) => ({
          contents: compile(path).css,
          loader: "local-css",
        }));
      },
    },
  ],
});
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.headers.host !== host) return res.writeHead(403).end();
  if (
    /^\/(?:orders|customer|order|product|inventory|procurement|finance)?$/.test(
      req.url,
    )
  )
    return res
      .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      .end(
        `<!doctype html><html lang="zh-Hant"><meta name="viewport" content="width=device-width, initial-scale=1"><title>M7 隔離站</title><link rel="stylesheet" href="/site.css"><main style="max-width:640px;margin:auto"></main><script src="/site.js"></script></html>`,
      );
  const file = outputFiles.find(
    (f) =>
      (f.path.endsWith("/site.js") && req.url === "/site.js") ||
      (f.path.endsWith("/site.css") && req.url === "/site.css"),
  );
  if (file)
    return res
      .writeHead(200, {
        "Content-Type": req.url.endsWith("js") ? "text/javascript" : "text/css",
      })
      .end(file.contents);
  if (req.url !== "/api/assistant" || req.method !== "POST")
    return res.writeHead(404).end();
  try {
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 8192) return res.writeHead(413).end();
    }
    const ask = input.parse(JSON.parse(raw));
    if (ask.inventory !== inventory) return res.writeHead(403).end();
    const data = await answer(fixtures, ask, { now });
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify({ success: true, data }));
  } catch {
    res.writeHead(400).end();
  }
}).listen(3217, "127.0.0.1", () => console.log("http://" + host));
