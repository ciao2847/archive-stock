import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { build } from "esbuild";
import { compile } from "sass";
import {
  isolated as legacyStore,
  scenarios as legacyScenarios,
} from "./isolated.mjs";
import { posterCases as legacyCases } from "./poster-cases.mjs";

const upgrade = process.env.POSTER_DEMO === "inventory";
const { isolated, scenarios, posterCases, options } = upgrade
  ? await import("../../search-upgrade/codex/isolated.mjs")
  : {
      isolated: legacyStore,
      scenarios: legacyScenarios,
      posterCases: legacyCases,
      options: {
        base: "原始資料",
        update: "更新 P02 工藝為燙金",
        remove: "將 P01 合併至 P02",
      },
    };
const favicon = await readFile(
  new URL("../../public/brand/archive-favicon-v3-32.png", import.meta.url),
);
const port = Number(process.env.RAG_DEMO_PORT ?? (upgrade ? 3212 : 3210));
const host = "127.0.0.1:" + port;
const { outputFiles } = await build({
  entryPoints: ["rag-start/codex/site.tsx"],
  bundle: true,
  write: false,
  outfile: "site.js",
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    demoOptions: JSON.stringify(options),
    questions: JSON.stringify(
      posterCases.map(({ scope, id, question }) => ({ scope, id, question })),
    ),
  },
  plugins: [
    {
      name: "sass",
      setup(build) {
        build.onLoad({ filter: /\.scss$/ }, ({ path }) => ({
          contents: compile(path).css,
          loader: "local-css",
        }));
      },
    },
  ],
});
const fixtures = new Map();
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'",
  );
  function send(status, data, type = "application/json") {
    res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
    res.end(type === "application/json" ? JSON.stringify(data) : data);
  }
  if (req.headers.host !== host) return send(403, {});
  if (req.url === "/favicon.ico") {
    res.writeHead(200, { "Content-Type": "image/png" });
    return res.end(favicon);
  }
  if (req.url === "/")
    return send(
      200,
      '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>海報搜尋｜庫藏 Archive</title><link rel="stylesheet" href="/site.css"><div id="root"></div><script src="/site.js"></script></html>',
      "text/html",
    );
  if (req.url === "/site.css")
    return send(
      200,
      "body{margin:0;background:#f1f5f9}" +
        outputFiles.find((f) => f.path.endsWith(".css")).text,
      "text/css",
    );
  if (req.url === "/site.js")
    return send(
      200,
      outputFiles.find((f) => f.path.endsWith(".js")).contents,
      "text/javascript",
    );
  if (req.url !== "/api/assistant" || req.method !== "POST")
    return send(404, {});
  if (
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"] !== "application/json"
  )
    return send(403, {});
  const ctrl = new AbortController();
  res.on("close", () => ctrl.abort());
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 4096) return send(413, {});
    }
    const { inventory, question } = JSON.parse(body);
    if (
      !scenarios.includes(inventory) ||
      typeof question !== "string" ||
      !question.trim() ||
      question.length > 500
    )
      return send(400, {});
    if (!fixtures.has(inventory)) fixtures.set(inventory, isolated(inventory));
    const store = await fixtures.get(inventory);
    const data = await store.run(question, ctrl.signal);
    if (!data) return send(409, { error: "來源已更新，請重新查詢" });
    send(200, { success: true, data });
  } catch (error) {
    if (ctrl.signal.aborted) return;
    if (error.code === "UNAUTHENTICATED")
      return send(401, { error: "請先登入" });
    if (error.code === "42501") return send(403, { error: "無法讀取此庫藏" });
    if (!ctrl.signal.aborted) send(500, { error: "查詢失敗" });
  }
}).listen(port, "127.0.0.1", () => console.log("http://" + host + "/"));
