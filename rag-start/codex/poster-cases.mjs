import qa from "../qa/cases.json" with { type: "json" };

// Reuse only poster scenarios from the read-only QA suite.
export const posterCases = [
  ...qa.cases.filter((c) =>
    ["TC-01", "TC-02", "TC-03", "TC-04", "TC-07", "TC-11"].includes(c.id),
  ),
  {
    id: "TC-09",
    scope: "B",
    question: "紫色樣品限定版的工藝是什麼？",
    expectedSourceIds: ["B99"],
  },
  {
    id: "TC-10",
    scope: "A",
    question: "星際旅行限定海報",
    expectedSourceIds: [],
  },
  {
    id: "TC-12",
    scope: "A",
    question: "燙金",
    scenario: "A-update",
    expectedSourceIds: ["P02"],
  },
  {
    id: "TC-13",
    scope: "A",
    question: "蕾潔電話亭韓國版有哪些工藝？",
    scenario: "A-remove",
    expectedSourceIds: ["P02"],
    forbiddenSourceIds: ["P01"],
  },
  {
    id: "TC-15",
    scope: "A -> B -> A",
    question:
      "在 A 搜尋「蕾潔」，切至 B 搜尋「紫色樣品」，再切回 A 確認對話清空。",
  },
];
