import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { build } from "esbuild";
import { compile } from "sass";
import { z } from "zod";
import { environment, modes } from "./scenarios.mjs";
import { chat } from "./chat.mjs";
import { questions } from "../contract.ts";

const host = "127.0.0.1:3216";
const { outputFiles } = await build({
  entryPoints: ["inventory-assistant/codex/site.tsx"],
  bundle: true,
  write: false,
  outfile: "site.js",
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    demoModes: JSON.stringify(modes),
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
const pages = [...new Set(Object.keys(questions).map((a) => a.split(".")[0]))];
const payload = z.strictObject({
  id: z.uuid(),
  input: z.union([
    z.strictObject({
      open: z.literal(true),
      scope: z.enum(["A", "B"]),
      page: z.enum(pages),
      mode: z.enum(Object.keys(modes)),
      user: z.enum(["employee", "viewer", "staff", "anonymous", "signedout"]),
      hint: z.string().max(40).optional(),
    }),
    z.strictObject({ question: z.string().trim().min(1).max(500) }),
    z.strictObject({ action: z.enum(Object.keys(questions)) }),
    z.strictObject({ choice: z.uuid() }),
    z.strictObject({ order: z.uuid() }),
    z.strictObject({ next: z.literal(true) }),
    z.strictObject({ clear: z.literal(true) }),
  ]),
});
const sessions = new Map(),
  stores = new Map();
function forget(key) {
  sessions.get(key)?.chat?.clear();
  sessions.delete(key);
}
setInterval(() => {
  for (const [key, s] of sessions)
    if (Date.now() - s.used > 300000) forget(key);
}, 30000).unref();
function store(mode) {
  const key = ["delay", "revoke"].includes(mode) ? "base" : mode;
  if (!stores.has(key)) stores.set(key, environment(key));
  return stores.get(key);
}
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  function send(status, value = {}, type = "application/json") {
    res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
    res.end(type === "application/json" ? JSON.stringify(value) : value);
  }
  if (req.headers.host !== host) return send(403);
  const cookie = req.headers.cookie?.match(
    /(?:^|; )m6=([a-f0-9-]{36})(?:;|$)/,
  )?.[1];
  if (req.method === "GET") {
    if (req.url === "/") {
      if (!cookie)
        res.setHeader(
          "Set-Cookie",
          "m6=" + randomUUID() + "; Path=/; HttpOnly; SameSite=Strict",
        );
      return send(
        200,
        '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>庫藏智慧助理 · M6 隔離站</title><link rel="stylesheet" href="/site.css"><div id="root"></div><script src="/site.js"></script></html>',
        "text/html",
      );
    }
    if (req.url === "/favicon.ico") return send(204);
    if (["/site.js", "/site.css"].includes(req.url))
      return send(
        200,
        (req.url.endsWith("css") ? "body{margin:0;background:#eef3f8}" : "") +
          outputFiles.find((f) => f.path.endsWith(req.url)).text,
        req.url.endsWith("css") ? "text/css" : "text/javascript",
      );
  }
  if (req.url !== "/api/assistant" || req.method !== "POST") return send(404);
  if (!cookie || req.headers.origin !== "http://" + host)
    return send(403, { suggestions: [] });
  if (!req.headers["content-type"]?.startsWith("application/json"))
    return send(415);
  let parsed;
  try {
    let raw = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      raw += part;
      if (raw.length > 4096) return send(413);
    }
    parsed = payload.parse(JSON.parse(raw));
  } catch {
    return send(400, { state: "invalid", suggestions: [] });
  }
  const { id, input } = parsed,
    key = cookie + ":" + id;
  if (input.clear) {
    forget(key);
    return send(200, { state: "cleared" });
  }
  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abort.abort();
  });
  try {
    let entry = sessions.get(key);
    if (input.open) {
      forget(key);
      if (sessions.size >= 128) return send(429);
      entry = { used: Date.now() };
      sessions.set(key, entry);
      const env = await store(input.mode);
      if (entry !== sessions.get(key) || abort.signal.aborted) return send(409);
      entry.chat = chat(env, {
        ...input,
        user: input.user === "signedout" ? "" : input.user,
        session: id,
      });
    }
    if (!entry?.chat) return send(409, { state: "expired", suggestions: [] });
    entry.used = Date.now();
    const result = await entry.chat.run(input, abort.signal);
    if (entry !== sessions.get(key) || abort.signal.aborted) return send(409);
    if ([401, 403].includes(result.status)) forget(key);
    return send(result.status, result);
  } catch {
    forget(key);
    return send(503, { state: "unavailable", suggestions: [] });
  }
}).listen(3216, "127.0.0.1", () => console.log("M6 http://" + host));
