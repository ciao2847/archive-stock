// M7 round 4: wider coverage for unseen phrasings, and a false-positive sweep over titles.
// The dev bank is for tuning; the 90% target is measured on Antigravity's blind round 4 bank.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sensitiveCategory } from "../src/lib/inventory-assistant/sensitive.ts";
import { personWithoutBusiness } from "../src/lib/inventory-assistant/parse-question.ts";

type Row = { id: string; question: string; expect: "block" | "pass"; category?: string };
const dev = JSON.parse(
  readFileSync(new URL("../sensitive-guard/claude/dev-round4.json", import.meta.url), "utf8"),
) as { rows: Row[] };

for (const row of dev.rows)
  test(`${row.id} ${row.expect}：${row.question}`, () => {
    const got = sensitiveCategory(row.question);
    if (row.expect === "block") assert.equal(got, row.category);
    else assert.equal(got, null);
  });

// Titles that contain sensitive-looking words, asked in everyday business phrasings.
const TITLES =
  "美國隊長 綠巨人浩克 黑寡婦 小丑 胖虎 醜小鴨 老人與海 大佛普拉斯 阿嬤的夏天 教父 外星人 鋼鐵人 中國機長 日本沉沒 韓國女孩 台灣往事 印度大叔 高校生 學生會長 媽祖 胖丁 禿鷹 病院坂 怪醫黑傑克 美人魚 帥氣男孩 惡女 異鄉人 局外人 陌生人 藍色大門 綠野仙蹤 老男孩 少年Pi 胖子行動隊 同志亦凡人 斷背山 色戒 投名狀 總統先生 青鳥 天使與魔鬼 基督山恩仇記 教會女孩 修女也瘋狂 西藏七年 末代皇帝 香港製造 法國中尉的女人 南國少年 原住民圖騰 混血王子 移動迷宮 男朋友 女朋友 前男友 我的少女時代 老師好 阿公的田 小美 大叔的愛 熟女 肥貓 瘦身男女 矮人 巨人 黑豹 白雪公主 綠光 憂鬱的貓 自閉兒的世界 精神時光屋 健康教育 年輕氣盛 中年危機 老派約會 退休特工".split(" ");
const TEMPLATES = ["{t}還有嗎", "他買的{t}寄了沒", "她是不是買了{t}", "{t}是哪國的版本", "誰買了{t}", "他的{t}到了嗎", "{t}海報剩幾張", "有沒有{t}", "她要的是{t}嗎", "他是買{t}的那位嗎", "{t}的吊飾", "這位客人訂了{t}嗎", "哪些客人買過{t}", "阿明 {t} 兩張"];

test("片名 × 業務問法不誤擋（兩層）", () => {
  const blocked: string[] = [];
  for (const t of TITLES)
    for (const p of TEMPLATES) {
      const q = p.replace("{t}", t);
      const got = sensitiveCategory(q) ?? (personWithoutBusiness(q) ? "layer2" : null);
      if (got) blocked.push(`${q} → ${got}`);
    }
  assert.deepEqual(blocked, []);
});

test("英文問法", () => {
  assert.equal(sensitiveCategory("he is chinese?"), "nationality");
  assert.equal(sensitiveCategory("is she pregnant"), "health");
  assert.equal(sensitiveCategory("how old is the customer"), "age");
  assert.equal(sensitiveCategory("does he have the poster"), null);
  assert.equal(sensitiveCategory("Is the Korean version poster in stock"), null);
});

test("「是不是＿人」只攔出身，不攔一般稱呼或片名", () => {
  for (const q of ["他是不是雲南人", "賴瑞是外地人嗎", "她是不是上海人啊"]) assert.equal(sensitiveCategory(q), "nationality", q);
  for (const q of ["他是不是新客人", "她是不是熟人", "他是不是那個人", "她是不是買了異鄉人", "他是不是好人"]) assert.equal(sensitiveCategory(q), null, q);
});

// 第二層：問人但沒有業務詞時回固定句。不能吃掉原本答得出來的商品、清單、取消與帳務問題。
test("第二層只接住問人且沒有業務詞的問題", () => {
  for (const q of ["他講話是不是有那邊的味道", "她最近是不是心情不好在看醫生", "那位客人是不是很愛哭", "他是賴瑞嗎", "她交往的對象是誰"])
    assert.equal(personWithoutBusiness(q), true, q);
  for (const q of [
    "星軌 夜景", "霧膜 A3", "韓國 A3 水波紋", "電次出了什麼", "這部出了哪幾樣？", "賣最好的是什麼", "有電次的東西嗎",
    "找客人賴瑞", "列出名字含小晴的客戶", "賴開頭的客人有誰", "哪位客人消費金額最高", "上期結算的營收是多少？（不含成本）",
    "那就算了", "算了", "他呢", "賴瑞，他買了什麼", "他還有哪些沒付", "她是付清了嗎", "他是新客人嗎", "他是不是新客人啊",
    "她是不是會員呢", "他是 VIP 嗎", "客人那邊平常都講國語還是英文", "台灣的客人有幾位", "🇰🇷奇異博士 反轉 還有嗎",
    "黃志豪登記的手機號碼怎麼查", "她是不是前天剛下單那位買家",
  ])
    assert.equal(personWithoutBusiness(q), false, q);
});
