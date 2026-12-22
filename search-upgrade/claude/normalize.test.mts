// 執行（專案根目錄）：node --experimental-strip-types --test search-upgrade/claude/*.test.mts
import assert from "node:assert/strict";
import test from "node:test";
import {
  applyVariants,
  basicNormalize,
  charLength,
  longestFirst,
  segments,
  trimEdgeParticles,
} from "./normalize.ts";
import { CRAFTS, EDGE_PARTICLES, VARIANTS } from "./synonyms.ts";

test("NFKC、空白、大小寫、不可見字元", () => {
  assert.equal(basicNormalize("  Ａ３　ＩＭＡＸ\u200B\n蕾潔  "), "a3 imax 蕾潔");
  assert.equal(basicNormalize("ＫＲ－０２"), "kr-02");
  assert.equal(basicNormalize("\u202E蕾潔\u2066"), "蕾潔");
});

test("charLength 以 code point 計", () => {
  assert.equal(charLength("🎬蕾潔"), 3);
});

test("applyVariants：完整詞替換與 guard", () => {
  assert.equal(applyVariants("飯制 飯制", VARIANTS), "飯製 飯製");
  assert.equal(applyVariants("飯制度", VARIANTS), "飯制度");
  assert.equal(applyVariants("限制", VARIANTS), "限制");
  assert.equal(applyVariants("臺灣版", VARIANTS), "台灣版");
});

test("longestFirst：長詞在前", () => {
  const order = longestFirst(CRAFTS);
  assert.ok(order.indexOf("局部雷射") < order.indexOf("雷射"));
});

test("segments：以空白與標點切分", () => {
  assert.deepEqual(segments("蕾潔， 電話亭！ (IMAX)"), ["蕾潔", "電話亭", "IMAX"]);
});

test("trimEdgeParticles：只動頭尾", () => {
  assert.equal(trimEdgeParticles("蕾潔的", EDGE_PARTICLES), "蕾潔");
  assert.equal(trimEdgeParticles("還有蕾潔嗎", EDGE_PARTICLES), "蕾潔");
  assert.equal(trimEdgeParticles("你的名字", EDGE_PARTICLES), "你的名字");
  assert.equal(trimEdgeParticles("的", EDGE_PARTICLES), "");
});
