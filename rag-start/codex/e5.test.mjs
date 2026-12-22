import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { ask } from "./assistant.mjs";
import { localModel } from "./e5.mjs";

test("取消 E5 查詢會停止子行程且不再執行文字搜尋", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rag-e5-"));
  const path = process.env.PATH;
  t.after(async () => {
    process.env.PATH = path;
    await rm(dir, { recursive: true, force: true });
  });
  // A sleeping executable stands in for the local Python model, with the same PID after exec.
  await writeFile(
    join(dir, "python3"),
    '#!/bin/sh\necho $$ > "$(dirname "$0")/pid"\nexec sleep 15\n',
    { mode: 0o700 },
  );
  process.env.PATH = dir + ":" + path;
  const controller = new AbortController();
  const model = localModel("a".repeat(40));
  let lookups = 0;
  const pending = ask(
    "海報工藝",
    controller.signal,
    async () => {
      lookups++;
      return [];
    },
    model,
  );
  const rejected = assert.rejects(pending, { name: "AbortError" });
  let pid;
  for (let i = 0; i < 100 && !pid; i++) {
    await wait(10);
    pid = Number(await readFile(join(dir, "pid"), "utf8").catch(() => ""));
  }
  controller.abort();
  assert.ok(pid > 1);
  await rejected;
  assert.equal(lookups, 0);
  for (let i = 0; i < 100; i++) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      assert.equal(error.code, "ESRCH");
      return;
    }
    await wait(10);
  }
  assert.fail("E5 child still running");
});
