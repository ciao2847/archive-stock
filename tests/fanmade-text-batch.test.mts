import assert from "node:assert/strict";
import test from "node:test";
import {
  FANMADE_TEXT_EXAMPLE,
  parseFanmadeText,
} from "../src/lib/fanmade/text-batch.ts";

test("the example parses into one IP with crafts split per line", () => {
  assert.deepEqual(parseFanmadeText(FANMADE_TEXT_EXAMPLE), {
    items: [
      { ip: "蜘蛛人", title: "夜景", craft: "亮銀龍" },
      { ip: "蜘蛛人", title: "夜景", craft: "水波紋" },
      { ip: "蜘蛛人", title: "晨光", craft: "霧面" },
    ],
  });
});

test("the first line keeps only the IP before a comma, like order management", () => {
  assert.deepEqual(parseFanmadeText("蜘蛛人，全部 A3\r\n晚霞\t雷射").items, [
    { ip: "蜘蛛人", title: "晚霞", craft: "雷射" },
  ]);
});

test("a missing craft defaults to 亮銀龍", () => {
  assert.deepEqual(parseFanmadeText("蜘蛛人\n夜景").items, [
    { ip: "蜘蛛人", title: "夜景", craft: "亮銀龍" },
  ]);
});

test("an IP heading switches the IP for later lines", () => {
  assert.deepEqual(
    parseFanmadeText("蜘蛛人\n夜景｜霧面\nIP：鋼鐵人\n晨光｜雷射").items.map(
      (item) => item.ip,
    ),
    ["蜘蛛人", "鋼鐵人"],
  );
});

test("an item without an IP line is rejected", () => {
  assert.match(parseFanmadeText("夜景｜亮銀龍").error ?? "", /第一行請填寫 IP/);
  assert.match(parseFanmadeText("蜘蛛人").error ?? "", /每行輸入一件商品/);
  assert.match(
    parseFanmadeText("蜘蛛人\n夜景｜霧面｜多一欄").error ?? "",
    /第 2 行/,
  );
});

test("more than 50 items is rejected", () => {
  const text = ["蜘蛛人", ...Array.from({ length: 51 }, (_, i) => `款${i}`)];
  assert.match(parseFanmadeText(text.join("\n")).error ?? "", /最多 50 件/);
});
