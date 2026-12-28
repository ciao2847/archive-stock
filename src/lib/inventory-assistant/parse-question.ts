/**
 * M6 全庫藏助理：把一句話轉成受限的查詢計畫（Plan）。
 *
 * 只輸出契約內的 action、對象來源（selected／explicit／none）、名字與期間。
 * 不含 SQL、庫藏選擇、權限、網址或資料庫欄位；權限與名字對應由伺服器決定。
 * 純函式，同一個問題與 Context 永遠得到同一個 Plan。
 */

import { questions, type Action, type Context, type Plan, type ParseQuestion, type Subject } from "./contract.ts";
import * as text from "../poster-search/normalize.ts";
import * as poster from "../poster-search/synonyms.ts";
import * as lex from "./lexicon.ts";

import { normalizeQuestion } from "./normalize-question.ts";
import { questionGuard, PERSON_PATTERN, PRODUCT_CUE, prepareQuestion, SENSITIVE_MESSAGE } from "./sensitive.ts";
export { normalizeQuestion };

type Domain = Context["page"];
type Facet = keyof typeof lex.FACETS;

const SUBJECTS: readonly Subject[] = ["customer", "order", "procurement", "character", "work", "product"];
const GENERAL: readonly Domain[] = ["inventory", "orders", "finance"];
const isSubject = (d: Domain): d is Subject => (SUBJECTS as readonly string[]).includes(d);
const domainOf = (action: Action) => action.split(".")[0] as Domain;
const suffixOf = (action: Action) => action.split(".")[1];

const MAX_TERMS = 8;
const MAX_TERM_CHARS = 40;

/** 給使用者看的對象名稱。 */
const SUBJECT_LABEL: Record<Subject, string> = {
  customer: "一位客人",
  order: "一筆訂單",
  procurement: "一張叫貨表單",
  character: "一個角色",
  work: "一部作品",
  product: "一款商品",
};
const NAME_HINT: Record<Subject, string> = {
  customer: "客人名稱",
  order: "訂單編號",
  procurement: "表單名稱",
  character: "角色名稱",
  work: "作品名稱",
  product: "商品名稱",
};
const thisOne = (s: Subject) => SUBJECT_LABEL[s].replace(/^一(位|筆|張|個|部|款)/, "這$1");

/** 每個對象可以問的面向（給追問時改換對象用）。 */
const ANALOG: Record<string, readonly string[]> = {
  purchases: ["purchases", "items", "products"],
  items: ["items", "purchases", "products"],
  products: ["products", "items", "purchases"],
  payments: ["payments", "balance", "unpaid"],
  balance: ["balance", "payments", "unpaid"],
  unpaid: ["unpaid", "balance", "payments"],
  shipping: ["shipping", "packing", "pending"],
  packing: ["packing", "shipping", "pending"],
  pending: ["pending", "packing", "shipping"],
  stock: ["stock", "available"],
  available: ["available", "stock"],
  works: ["works"],
  characters: ["characters"],
  locations: ["locations"],
  variants: ["variants"],
  current: ["current"],
  previous: ["previous", "history"],
  history: ["history", "previous"],
};

const clarify = (message: string): Plan => ({ state: "clarify", message });
const unsupported = (message: string): Plan => ({ state: "unsupported", message });

/* ------------------------------------------------------------- 標準化 */

/** 只是取消或放棄（「算了」「取消」）：回答不再沿用已選的對象。 */
export const isCancel = (question: string) => lex.CANCEL_PATTERN.test(normalizeQuestion(question));

const global = (re: RegExp) => new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");

/** 只剩這些字的片段不算名字（例如「沒」「還」「的」）。 */
const FILLER =
  /^[的有是在都也還要會能可請我你沒未待不已再就才又跟和與及或呢嗎吧了著過到給被把將讓叫買付寄包欠剩差多少幾些個位筆部款件張種那麼各共呀啊喔欸哪裡誰等清貨尚經數單要錢人去掉著堆出收完齊好子匯成查]+$/u;
const EDGE = [...poster.EDGE_PARTICLES, "那", "個", "些", "位", "筆", "部", "過", "中", "裡", "內", "們", "麼"];

/* ------------------------------------------------------------------ 分析 */

type Analysis = {
  n: string;
  refs: Subject[];
  genericRef: boolean;
  previousRound: boolean;
  facets: Set<Facet>;
  names: string[];
  types: string[];
  words: {
    customer: boolean;
    order: boolean;
    procurement: boolean;
    procurementStrong: boolean;
    character: boolean;
    work: boolean;
    product: boolean;
    finance: boolean;
  };
  followUp: boolean;
};

/** 「有哪些角色」：角色是被問的東西（作品 → 角色）。 */
const CHARACTER_AS_OBJECT = /(哪些|哪幾個|哪幾位|什麼|有|幾個|幾位)(已確認的?)?(角色|人物)|(角色|人物)有(哪些|誰)$/;
/** 「出現在哪些作品」：作品是被問的東西（角色 → 作品）。 */
const WORK_AS_OBJECT = /(哪些|哪幾部|什麼|哪部|哪個)作品|出現在|出自|來自/;
const NEGATION = /((?<!是)不是|除了|排除|不含|以外|之外|非(?=飯製|官方))/;
const OFF_TOPIC = /(天氣|下雨|颱風|你是誰|你好|笑話|新聞|股票|股價|翻譯|寫一首|寫詩|聊天|講個|哈囉|hello|\bhi\b|幾點了)/;
const HOW_TO = /(如何|怎麼|怎樣|為什麼|教我|步驟|操作)/;
/** 訂單編號：舊式（A001、O6、1024）或正式格式 HD-＋十碼英數（含 -A1 加購）。 */
const ORDER_ID = /^([a-z]{0,4}-?\d{1,10}|hd-[a-z0-9]{10}(-a\d{1,3})?)$/i;
export const isHdOrder = (s: string) => /^hd-[a-z0-9]{10}(-a\d{1,3})?$/i.test(s);
const WHOLE_SCOPE = /(目前|全部|所有|整個|庫藏|哪些商品|什麼商品|飯製)/;
/** 「沒付款的人有誰」：問的是一群人，不是某一位叫「人有誰」的客人。 */
/** 問的是一份清單（「未付款的有哪些」「欠款名單」「沒付款的客人」）。 */
const LIST_CUE = /(哪些|有哪|名單|清單|列表|列出|所有|全部|客人|客戶|顧客|買家|訂單)/;
/** 是非問句（「付清了嗎」「寄了沒」）：問某一位或某一筆，不是要清單。 */
const ASK_END = /(嗎|沒有?|否|了沒)$/;
/** 「已付清」的反面：句中有否定詞時不算已完成。 */
const NOT_DONE = /(沒|未|尚|欠|還差|待)/;
const WHO = /(誰|哪些人|哪幾位|哪位|哪幾個人|哪些客人|哪些客戶|哪些買家|哪些顧客|什麼人)/;

function analyse(n: string): Analysis {
  const facets = new Set<Facet>();
  for (const [name, re] of Object.entries(lex.FACETS) as [Facet, RegExp][]) if (re.test(n)) facets.add(name);
  // 「誰已經付款了」是已付清清單；「還沒付清」「付清了嗎」不是。
  if (facets.has("paidDone") && (NOT_DONE.test(n) || ASK_END.test(n))) facets.delete("paidDone");

  const refs = lex.SELECTED_REFS.filter(([re]) => re.test(n)).map(([, subject]) => subject);
  const previousRound = lex.PREVIOUS_ROUND.test(n);

  // 名字：拿掉所有已知詞之後剩下的片段。品類另外收，不算名字。
  let rest = n;
  const quoted: string[] = [];
  rest = rest.replace(/[「『"“]([^」』"”]{1,40})[」』"”]/gu, (_, q: string) => {
    quoted.push(q.trim());
    return " ";
  });
  const types: string[] = [];
  for (const type of text.longestFirst(lex.PRODUCT_TYPES)) {
    if (rest.includes(type)) {
      types.push(type);
      rest = rest.split(type).join(" ");
    }
  }
  // 面向詞先拿（長詞，例如「尚未結算」），再拿領域詞（「結算」）。
  const removals: RegExp[] = [
    lex.GENERIC_REF,
    ...lex.SELECTED_REFS.map(([re]) => re),
    lex.PREVIOUS_ROUND,
    ...Object.entries(lex.FACETS)
      .filter(([name]) => name !== "pendingWord")
      .map(([, re]) => re),
    lex.CUSTOMER_WORDS,
    lex.ORDER_WORDS,
    lex.PROCUREMENT_WORDS,
    lex.CHARACTER_WORDS,
    lex.WORK_WORDS,
    lex.PRODUCT_WORDS,
    lex.FINANCE_WORDS,
    lex.FOLLOW_UP,
  ];
  for (const re of removals) rest = rest.replace(global(re), " ");
  for (const phrase of text.longestFirst(lex.STOP_PHRASES)) rest = rest.split(phrase).join(" ");
  const names = [
    ...quoted,
    ...text
      .segments(rest)
      .map((s) => text.trimEdgeParticles(s, EDGE))
      // 只有「預購」兩字不是表單名稱（「哪些預購還沒付清」）。
      .filter((s) => s && !FILLER.test(s) && !/^\d+$/.test(s) && s !== "預購"),
    // 「訂單 1024」「1024 付款了沒」：三位數以上、後面不接單位的數字是訂單編號（「1024 張海報」不是）。
    ...[...n.matchAll(/(?<![\d\-a-z])\d{3,10}(?!\d|\s*(張|個|件|款|元|塊|份|種|天|位|筆|年|月|號|日|cm|公分))/g)].map((m) => m[0]),
  ]
    .filter((s, i, all) => s && all.indexOf(s) === i)
    .map((s) => [...s].slice(0, MAX_TERM_CHARS).join(""));

  return {
    n,
    refs,
    genericRef: lex.GENERIC_REF.test(n),
    previousRound,
    facets,
    names,
    types,
    words: {
      customer: lex.CUSTOMER_WORDS.test(n),
      order: lex.ORDER_WORDS.test(n),
      procurement: lex.PROCUREMENT_WORDS.test(n),
      procurementStrong: /(叫貨|採購|批次|結單|訂貨)/.test(n) || facets.has("procureQty") || preorderForm(n),
      character: lex.CHARACTER_WORDS.test(n),
      work: lex.WORK_WORDS.test(n),
      product: lex.PRODUCT_WORDS.test(n),
      finance: lex.FINANCE_WORDS.test(n),
    },
    followUp: /^(那|那麼|然後|另外|還有|改看|換成|再來)/.test(n) || /呢$/.test(n),
  };
}

/* ------------------------------------------------------- 對象 → action */

type Pick = Action | Plan;

/** 在確定的對象（或一般領域）裡，依面向挑 action。 */
function pickAction(domain: Domain, a: Analysis, last?: Action): Pick | undefined {
  const f = (name: Facet) => a.facets.has(name);
  const pending = /(等候|等待|待|還沒|沒|未)/.test(a.n);
  switch (domain) {
    case "customer":
      // 「他什麼時候買的」：列出每筆訂單的下單日期與付款狀態（不是出貨日期）。
      if (/(什麼時候|何時|哪天|哪一天|幾時|幾號)(買|訂|下單)/.test(a.n)) return "customer.payments";
      // 「他有哪幾張單」「美玲有幾筆單」：列出他的訂單（含付款狀態），不是買了什麼。
      if (/(幾|哪幾|哪些)(張|筆)(訂)?單|(有|的)(哪些|哪幾筆|什麼)訂單/.test(a.n) && !f("shipping") && !f("packing")) return "customer.payments";
      // 「什麼時候出庫的」「已經寄了哪些」：列出每筆訂單的出貨狀態與日期。
      if (f("shippedDone")) return "customer.shipping";
      if (/(現貨|有貨|在庫|庫存|存貨)/.test(a.n) || f("locations"))
        return unsupported("目前一次只能查一個領域。可以先問「他買過哪些商品？」，再點商品查現貨。");
      if (f("shipping") || f("packing")) return "customer.shipping";
      if (f("payment")) return "customer.payments";
      if (f("purchases") || f("items") || f("products") || a.types.length) return "customer.purchases";
      // 只說「賴瑞的訂單」：列出他的全部訂單（含付款狀態）。
      if (a.words.order) return "customer.payments";
      break;
    case "order":
      if (lex.ORDER_PAYMENT_LOG.test(a.n)) return unsupported("訂單的逐筆付款紀錄尚未開放；可以問「這筆訂單還差多少付款？」。");
      if (lex.ORDER_SOURCE.test(a.n)) return unsupported("訂單來源查詢尚未開放；可以問「這筆訂單有哪些商品？」。");
      if (f("payment")) return "order.balance";
      if (f("packing") || f("shipping")) return "order.packing";
      if (f("items") || f("products") || f("purchases")) return "order.items";
      break;
    case "procurement":
      if (a.previousRound) {
        if (f("payment")) return unsupported("上一批已結單，只能查當時各品項叫了多少，不能依後來的付款重算。");
        return "procurement.previous";
      }
      if (f("payment")) return "procurement.unpaid";
      if (last === "procurement.previous" && a.facets.size === 0 && /(本批|這批|此批|這一批|這輪|本輪)/.test(a.n))
        return "procurement.current";
      if (f("procuredDone") && (!f("procureQty") || /已經?(送出)?叫|叫掉/.test(a.n)))
        return unsupported("本批「已叫貨」數量尚未開放。可以問「本批可叫貨多少件？」或「上一批各品項叫了多少？」");
      if (f("procureQty") || a.words.procurementStrong || /(多少|幾)/.test(a.n)) return "procurement.current";
      break;
    case "character":
      if (f("empty")) return unsupported("目前只能查這個角色哪些款式還有現貨，缺貨清單尚未開放。");
      if (f("stock")) return "character.stock";
      if (WORK_AS_OBJECT.test(a.n) || f("works")) return "character.works";
      if (f("products") || f("variants") || a.types.length) return "character.products";
      break;
    case "work":
      if (CHARACTER_AS_OBJECT.test(a.n) || f("characters")) return "work.characters";
      if (f("empty")) return unsupported("目前只能查這部作品有哪些現貨，缺貨清單尚未開放。");
      if (f("stock")) return "work.stock";
      if (f("products") || f("variants") || a.types.length) return "work.products";
      break;
    case "product":
      if (/(多少錢|幾塊|幾元)/.test(a.n)) return unsupported("售價查詢尚未開放；可以問「這款商品還有多少現貨？」。");
      if (f("locations")) return "product.locations";
      if (f("variants")) return "product.variants";
      if (f("stock") || f("empty") || /(多少|幾)/.test(a.n)) return "product.stock";
      break;
    case "inventory":
      if (f("fanmade")) return "inventory.fanmade";
      if (f("empty")) return "inventory.empty";
      if (f("stock")) return "inventory.available";
      break;
    case "orders":
      // 「今天寄了幾單」問的是出貨，不是今天的訂單數。
      if (f("shippedDone") && !pending) return unsupported("目前只能查等候包貨的訂單，已出貨清單尚未開放。");
      if (f("today")) return "orders.today";
      if (f("payment")) {
        if (f("paidDone")) return unsupported("目前只能查還沒付清的訂單，已付清清單尚未開放。");
        return "orders.unpaid";
      }
      if (f("shippedDone") && !pending) return unsupported("目前只能查等候包貨的訂單，已出貨清單尚未開放。");
      if (f("packing") || f("shipping")) return "orders.pending";
      break;
    case "finance":
      if (f("unsettled")) return "finance.unsettled";
      // 「結算紀錄」：已結算的就是上期（本期還沒結算）。
      if (/(紀錄|記錄|歷史)/.test(a.n) && !f("thisPeriod")) return "finance.history";
      if (f("previousPeriod") || a.previousRound) return "finance.history";
      if (f("settled") || f("thisPeriod") || a.words.finance) return "finance.period";
      break;
  }
  // 沒有面向：「那這部作品呢？」沿用上一題的面向。
  if (last && (a.facets.size === 0 || a.followUp)) {
    for (const suffix of ANALOG[suffixOf(last)] ?? []) {
      const id = `${domain}.${suffix}`;
      if (id in questions) return id as Action;
    }
  }
  // 「查訂單 A-1024」「A-1024 有什麼」：沒說要查什麼，列出訂單內容（含客人與品項）。
  if (domain === "order" && (a.facets.size === 0 || f("products"))) return "order.items";
  return undefined;
}

/* ------------------------------------------------------------ 對象判斷 */

/** 依問題字面決定領域；回傳 undefined 代表要看上下文。 */
function explicitDomain(a: Analysis, page?: Domain, selected = 0): Domain | Plan | undefined {
  const f = (name: Facet) => a.facets.has(name);
  const nonType = a.names;

  // 「現在沒付款的人有誰」「哪些客人還沒出貨」：列出全部訂單，不找某一位客人。
  // 沒有名字時，「沒付款的客人」「未付款的有哪些」「欠款名單」也是問全部訂單。
  const onForm = page === "procurement" && selected > 0;
  const listAsk =
    (WHO.test(a.n) && !onForm && !a.names.some((s) => ORDER_ID.test(s))) ||
    (!a.names.length &&
      (!a.followUp || /^還有(哪|誰)/.test(a.n)) &&
      !a.words.product &&
      !selected &&
      (page === undefined || !isSubject(page)) &&
      // 「未付款」「已出貨」這種只有關鍵字的非問句，也是要清單。
      (LIST_CUE.test(a.n) || !ASK_END.test(a.n)));
  if (listAsk && !a.refs.length && !f("settled") && !a.words.finance && !a.previousRound && !a.words.procurementStrong && (f("payment") || f("packing") || f("shipping"))) return "orders";

  // 單筆訂單的付款紀錄與來源（尚未開放）：要在帳務、作品判斷之前攔下，免得被當成本期帳務或角色出處。
  const orderAsk = a.refs.includes("order") || a.words.order || (nonType.length > 0 && ORDER_ID.test(nonType[0]));
  if (orderAsk && lex.ORDER_PAYMENT_LOG.test(a.n)) return unsupported("訂單的逐筆付款紀錄尚未開放；可以問「這筆訂單還差多少付款？」。");
  if (orderAsk && lex.ORDER_SOURCE.test(a.n)) return unsupported("訂單來源查詢尚未開放；可以問「這筆訂單有哪些商品？」。");
  // 正式單號（HD-…）不會是客人或表單名稱：直接是訂單（「HD-7A3F9C2B10 裡的海報價格表特典卡有哪些品項」）。
  if (a.names.some(isHdOrder) && !a.words.finance && !f("unsettled")) return "order";

  // 「這筆訂單是誰買的」問的是訂單的客人，不是反查。
  if (f("whoBought") && !a.refs.includes("order")) return clarify(REVERSE_HINT);

  // 結算、帳務（「訂單尚未結算」也算帳務，不算一般訂單）。
  if (a.words.finance || f("unsettled") || f("previousPeriod") || f("settled") || (f("thisPeriod") && !a.refs.includes("procurement")))
    return "finance";

  // 叫貨：上一批、本批、叫貨／採購／結單等強詞。「品項」只有在沒有其他指代時才算。
  if (a.previousRound || a.refs.includes("procurement") || a.words.procurementStrong) return "procurement";

  // 指代：「他」「這筆」「這個角色」…，依 SELECTED_REFS 的優先順序。
  const ref = a.refs.find((r) => r !== "procurement");
  if (ref) return ref;

  if (a.words.procurement && !a.words.order && !a.words.customer) return "procurement";

  // 有名字：依領域詞或面向判斷名字屬於哪一種對象。
  const idLike = nonType.length > 0 && ORDER_ID.test(nonType[0]);
  // 叫貨頁上的編號（「T1 加上 O6 後有哪些未付清件數」）：問的是叫貨表單，不是訂單。
  if (page === "procurement" && idLike && (f("payment") || f("procuredDone") || /件數|品項/.test(a.n))) return "procurement";
  // 「T1 還有誰沒付」：編號加上「誰」是一群人，只有叫貨表單會有一群人。
  if (idLike && WHO.test(a.n) && f("payment")) return "procurement";
  const longId = idLike && /-|\d{3,}/.test(nonType[0]);
  if (longId && (f("products") || /(是誰的|誰的單|哪位的)/.test(a.n))) return "order";
  if (!a.words.customer && idLike && (f("payment") || f("packing") || f("shipping") || f("items") || f("purchases"))) return "order";
  if (a.words.order && (nonType.some((n) => ORDER_ID.test(n)) || !nonType.length)) {
    if (nonType.some((n) => ORDER_ID.test(n))) return "order";
    return "orders";
  }
  // 「賴瑞的訂單」「賴瑞的歷史訂單」：名字不是單號，就是這位客人的訂單。
  if (a.words.order && nonType.length && !idLike) return "customer";
  if (a.words.customer || (nonType.length && (f("purchases") || ((f("payment") || f("shipping") || f("packing")) && !a.words.product))))
    return "customer";
  if (a.words.character || a.words.work) {
    // 「星海來信有哪些角色」問作品的角色；「小藍出現在哪些作品」問角色的作品。
    if (a.words.character && CHARACTER_AS_OBJECT.test(a.n)) return "work";
    if (WORK_AS_OBJECT.test(a.n)) return "character";
    if (a.words.character && !a.words.work) return "character";
    if (a.words.work && !a.words.character) return "work";
    return a.n.search(lex.CHARACTER_WORDS) < a.n.search(lex.WORK_WORDS) ? "character" : "work";
  }
  if (nonType.length && WORK_AS_OBJECT.test(a.n) && !f("stock")) return "character";
  if (nonType.length && (f("locations") || (f("variants") && !f("stock")))) return "product";
  if (f("locations")) return "product";

  // 一般庫存：沒有名字、沒有品類、明說整體範圍（或不是追問）的問題。
  if (isWholeInventory(a) && (WHOLE_SCOPE.test(a.n) || !a.followUp)) return "inventory";
  if (f("today") && (a.words.order || /幾筆|幾單|單數|接了/.test(a.n))) return "orders";
  return undefined;
}

/**
 * 「冬季預購還有誰沒付」「冬季預購各品項要叫幾個」：預購表單名稱＋叫貨題，不是預購查詢缺口。
 * 「預購」前面要接著名稱；「哪些預購還沒付清」問的是預購單本身，仍是缺口。
 */
function preorderForm(n: string) {
  const f = lex.FACETS;
  return /(?<![哪那這些有的幾])[\p{L}\p{N}]預購/u.test(n) && (f.payment.test(n) || f.procureQty.test(n) || f.procuredDone.test(n) || /(品項|幾件|件數)/.test(n));
}

function isWholeInventory(a: Analysis) {
  const f = (name: Facet) => a.facets.has(name);
  return !a.names.length && a.types.length <= 1 && (f("stock") || f("empty") || f("fanmade"));
}

/** 只要用到客人、訂單、付款、出貨等敏感詞，一律不交給商品搜尋。 */
function touchesPrivateDomain(a: Analysis) {
  const f = (name: Facet) => a.facets.has(name);
  return (
    a.words.customer ||
    a.words.order ||
    a.words.finance ||
    a.words.procurementStrong ||
    f("payment") ||
    f("shipping") ||
    f("packing") ||
    f("purchases") ||
    f("whoBought") ||
    a.refs.some((r) => r === "customer" || r === "order" || r === "procurement")
  );
}

/* -------------------------------------------------------------- 反查訂單 */

const REVERSE_HINT = "要查哪一款商品？請說出或貼上商品名稱（可以一次貼多項），例如「天作之合 藝術套組是哪筆訂單的？」";
/** 片段開頭與結尾的口語（「又是」「請問」「的」），不是商品名稱的一部分；分開列，免得切掉名字的尾巴（「不存在」）。 */
const ITEM_LEAD = [
  // 開頭的請求口語（「幫我查一下 X 在哪些訂單」）：長詞在前，免得只拿掉「幫我」。
  "幫我查一下", "幫忙查一下", "幫我查查", "幫我查", "幫忙查", "幫我看一下", "幫我看看", "幫我找一下", "幫我找", "請幫我", "幫我",
  "查一下", "查查", "我想知道", "想知道", "我想問", "想問", "可以告訴我", "告訴我", "麻煩",
  "這張", "那張", "這件", "那件", "這份", "那份", "這組", "那組", "這隻", "那隻", "又是", "還是", "請問", "那麼", "就是", "這些", "那些", "這幾", "那幾", "東西", "商品", "項目",
  "那", "這", "又", "還", "跟", "和", "與", "也", "都", "是", "的", "在", "了"];
const ITEM_TAIL = ["又是", "還是", "就是", "的", "是", "被", "呢", "嗎", "吧", "啊", "了", "喔", "呀", "跟", "和", "有", "還", "也", "都"];
/** 只說「商品」「東西」不是名稱。 */
const GENERIC_ITEM = /^(商品|東西|項目|品項|款式|周邊|貨品|產品)$/;
const trimItem = (s: string) => {
  let out = s;
  for (let changed = true; changed; ) {
    changed = false;
    for (const p of ITEM_LEAD)
      if (out.startsWith(p) && out.length > p.length) {
        out = out.slice(p.length).trimStart();
        changed = true;
      }
    for (const p of ITEM_TAIL)
      if (out.endsWith(p) && out.length > p.length) {
        out = out.slice(0, -p.length).trimEnd();
        changed = true;
      }
  }
  return out;
};
/** 片段頭尾的面向詞（「還沒付」「已出貨」）：只拿掉頭尾，名字中間的字不動（「未來日記」）。 */
const ITEM_FACETS = ["payment", "paidDone", "shipping", "shippedDone", "packing", "purchases", "pendingWord"] as const;
const PICTOGRAPH = /[\p{Regional_Indicator}\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;

/**
 * 反查用的商品片段。從原句切（保留換行，貼上的清單一行一項），
 * 「× 1」、頓號、逗號都是分隔；國旗與表情符號不算名稱。
 */
export function itemTerms(question: string): string[] {
  const chunks = question
    .split(/\r?\n+/)
    .map((line) => {
      const n = normalizeQuestion(line).replace(lex.ANSWER_NOTES, " ").replace(EXCLUDED, " ");
      // 貼回的商品卡片或清單行（「P1 電次海報 · 亮膜 · 剩 5 張 誰買過這個」）：名稱是第一段，問法在最後一段。
      if (!n.includes("·")) return n;
      const parts = n.split("·");
      return parts[0] + "\n" + lex.PASTED_STATUS.reduce((t, re) => t.replace(re, " "), parts[parts.length - 1]);
    })
    .map((line) =>
      line
        .replace(global(lex.REVERSE_LOOKUP), "\n")
        .replace(lex.WHO_WORD, "\n")
        .replace(/(的)?(有)?(哪幾|哪些)(筆|張)(訂)?單/g, "\n")
        .replace(/[×x*✕]\s*\d+\s*(個|件|張|份|組)?/g, "\n")
        .replace(PICTOGRAPH, " "),
    )
    .flatMap((line) => line.split(/[\n、，,；;／]+/));
  const terms: string[] = [];
  for (let chunk of chunks) {
    for (const re of [lex.GENERIC_REF, ...lex.SELECTED_REFS.map(([r]) => r), lex.ORDER_WORDS, lex.CUSTOMER_WORDS])
      chunk = chunk.replace(global(re), " ");
    let before = "";
    while (before !== chunk) {
      before = chunk;
      chunk = chunk.replace(/\s+/g, " ").trim();
      chunk = trimItem(chunk);
      chunk = chunk.replace(lex.BUY_EDGE_LEAD, "").replace(lex.BUY_EDGE_TAIL, "").trim();
      for (const name of ITEM_FACETS) {
        const re = lex.FACETS[name];
        // 單字（「寄」「欠」「沒」）不拿，免得切掉「寄生獸」這種名字的頭。
        const drop = (m: string) => (m.length >= 2 ? "" : m);
        chunk = chunk.replace(new RegExp(`^(${re.source})`), drop).replace(new RegExp(`(${re.source})$`), drop);
      }
    }
    const bare = chunk.replace(/\s/g, "");
    if (text.charLength(bare) < 2 || FILLER.test(bare) || /^\d+$/.test(bare) || GENERIC_ITEM.test(bare)) continue;
    const term = [...chunk].slice(0, MAX_TERM_CHARS).join("");
    if (!terms.includes(term)) terms.push(term);
  }
  return terms.slice(0, MAX_TERMS);
}

/**
 * 「…是哪筆訂單的」「這款誰買的」「什麼時候買的」「跟哪個一起買的」：
 * 已選客人時查這位客人的訂單；問「誰買」或沒有客人時查同庫全部訂單（只回訂單編號與客人顯示名）。
 * 沒有商品名稱也沒有選商品時不算反查（「他哪筆訂單還沒付」照一般判斷）。
 */
/** 倒裝的「誰買」：有購買動詞也有問人的詞（「今天有誰下單」問的是今天的訂單，不算）。 */
const whoBuys = (a: Analysis) =>
  lex.BUY_WORD.test(a.n) && new RegExp(lex.WHO_WORD.source).test(a.n) && !a.facets.has("today") && !/(最多|排行|前十|前幾名|大戶)/.test(a.n);

/** 「除了小晴以外還有誰買…」：排除的客人由伺服器處理，不是商品名稱。 */
// 「除了賴瑞還有誰買」：沒有逗號或「以外」時，名字停在「還／也／有誰／別人」之前。
export const EXCLUDED =
  /除了\s*([^，,。\s]{1,20}?)\s*(以外|之外|外|(?=[，,\s]|還|也|有誰|有沒有|有別|有其他|誰|別人|其他))|除\s*([^，,。\s]{1,20}?)\s*(以外|之外)/;
/** 排除的名字（兩種寫法取有值的那個）。 */
export const excludedName = (n: string) => {
  const m = n.match(EXCLUDED);
  return m ? (m[1] ?? m[3]) : undefined;
};

function reverseLookup(question: string, a: Analysis, context: Context): Plan | undefined {
  const inverted = whoBuys(a);
  // 「訂過電次海報的有哪幾筆單」：有購買動詞又問哪幾筆單，也是反查（「美玲有哪幾筆單」沒有購買動詞，不算）。
  const orderList = /(哪幾|哪些)(筆|張)(訂)?單/.test(a.n) && lex.BUY_WORD.test(a.n);
  if (!lex.REVERSE_LOOKUP.test(a.n) && !inverted && !orderList) return undefined;
  if (NEGATION.test(a.n.replace(EXCLUDED, " ")) || (EXCLUDED.test(a.n) && !inverted && !lex.REVERSE_WHO.test(a.n))) return undefined;
  // 「這筆訂單是誰買的」問的是訂單的客人：照訂單題處理。
  if (a.refs.includes("order")) return undefined;
  const items = itemTerms(question);
  const selected = new Set(context.selected);
  const product = selected.has("product") && (a.refs.includes("product") || a.genericRef || !items.length);
  const who = inverted || lex.REVERSE_WHO.test(a.n);
  // 只貼了一個像訂單編號的東西（「A-1024 是誰買的」）：照訂單題處理。
  // 問「誰買／誰訂」時短編號是商品 SKU（「還有誰訂了 P1」）；正式 HD 單號一定是訂單。
  if (
    items.length &&
    items.every((s) => isHdOrder(s) || (ORDER_ID.test(s) && !inverted)) &&
    !/[×x*✕]\s*\d/.test(a.n) &&
    !a.words.product &&
    !a.refs.includes("product")
  )
    return undefined;
  // 推薦題「這些商品是他哪筆訂單買的？」「這款商品在哪些訂單裡？」：還沒說商品，交給伺服器反問。
  const pointed = /(這些|這幾|這項|這件)(商品|東西)|這款/.test(a.n);
  if (!items.length && !product && !pointed) return who || /一起(買|訂)/.test(a.n) ? clarify(REVERSE_HINT) : undefined;
  // 「這款商品在哪些訂單裡」指著商品、沒指著客人：查全部訂單。
  const customer = a.refs.includes("customer") || (selected.has("customer") && !a.refs.includes("product"));
  if (!who && customer) {
    if (!selected.has("customer")) return clarify("請先在頁面選擇一位客人，或在問題裡直接說出客人名稱。");
    return { state: "ready", action: "customer.itemOrders", subject: "selected", terms: items };
  }
  // 一般題：沒有商品名稱時，伺服器用頁面選取的商品。
  return { state: "ready", action: "orders.byItem", subject: "none", terms: items };
}

/**
 * 缺口詞也是商品名稱的一部分時（「藝術套組」「加購特典」「A12 格紋」），問的是不是查得到的事：
 * 已選或指名客人／訂單再問付款、出貨、包貨、買了什麼；或只問現貨、庫存。
 */
function answerable(a: Analysis, context: Context) {
  const f = (name: Facet) => a.facets.has(name);
  const privateAsk = f("payment") || f("shipping") || f("shippedDone") || f("packing") || f("purchases") || f("items");
  // 要明確指著客人或訂單（「他的…」「這筆…」「A004 買的…」「HD-… 裡的…」）。
  const subject =
    (a.refs.some((r) => r === "customer" || r === "order") && context.selected.some((s) => s === "customer" || s === "order")) ||
    a.names.some((s) => ORDER_ID.test(s));
  if ((privateAsk || f("products")) && subject) return true;
  // 只問商品本身的現貨、缺貨或儲位。「套組還剩幾個位置」「誰認走了」仍是認領缺口。
  return !privateAsk && (f("stock") || f("empty") || f("locations")) && !/(空位|空著|名額|認)/.test(a.n);
}

/**
 * 問結算時說的日期區間或雙月（「2026-09-01～2026-10-31 這期結算多少」「九十月結算營收」）：
 * 已結算的只有上期，當成上期；伺服器回答前再核對區間真的是上期（不是就說只能查上期）。
 */
function previousPeriodRange(n: string) {
  if (!lex.PERIOD_RANGE.test(n) || !/(結算|結帳|營收|帳期|業績)/.test(n)) return n;
  return n.replace(lex.PERIOD_RANGE, " 上期 ").replace(/(這|本|那)(一)?期/g, " ");
}

/**
 * 從上一題回答貼回來的清單行：拿掉狀態、日期、金額、件數與分隔點，只留單號、名稱與這一題的問法。
 * 只在有「·」（回答清單的分隔）時處理，一般問句不動。
 */
function cleanPasted(n: string) {
  const noted = n.replace(lex.ANSWER_NOTES, " ");
  // 「阿明：1 筆（HD-…），共 100 元」是未付款清單的一行：括號裡的單號只是說明，問的是這位客人。
  if (!noted.includes("·")) {
    if (!/[:：]\s*\d+\s*筆/.test(noted)) return noted;
    // 只拿掉這一行的說明（括號、筆數、金額），後面的問法（「他還有其他未出貨的嗎」）不動。
    return noted
      .replace(/[（(][^）)]*[）)]/g, " ")
      .replace(/[:：]\s*\d+\s*筆/, " ")
      .replace(/[，,]?\s*共\s*\d[\d,]*(\.\d+)?\s*元/, " ");
  }
  let out = noted;
  for (const re of lex.PASTED_STATUS) out = out.replace(re, " ");
  return out.replace(/·/g, " ");
}

/* ------------------------------------------------------------------ 主體 */

export const parseQuestion: ParseQuestion = (question, context) => {
  if (typeof question !== "string" || !question.trim()) return clarify("請輸入想查詢的問題。");
  if (text.charLength(question) > text.MAX_QUESTION_CHARS) return unsupported("問題太長，請縮短後再問。");
  const guarded = questionGuard(question);
  if (guarded) return guarded;
  if (personWithoutBusiness(question)) return unsupported(SENSITIVE_MESSAGE);
  // 一句話裡問了好幾題：拒絕優先；意圖不同時請使用者先選一題，不默默只答一題。
  const parts = question
    .normalize("NFKC")
    .split(/[?;]+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const plans = parts.map((part) => parseOne(part, context));
    const refused = plans.find((p) => p.state === "unsupported");
    if (refused) return refused;
    // 後面幾句沒有自己的對象、也不是「…呢？」追問（「實體庫存多少？」「各款還剩多少？」）：
    // 視為同一題的補充，一律以第一句為準（第一句需要釐清時也照樣釐清，不改答後句）。
    if (parts.slice(1).every((part) => !standalone(part))) return plans[0];
    const actions = [...new Set(plans.flatMap((p) => (p.state === "ready" ? [p.action] : [])))];
    if (actions.length > 1)
      return clarify(`一次只能查一題，想先查哪一個？${actions.map((id) => `「${questions[id]}」`).join("或")}`);
    const first = plans.find((p) => p.state === "ready");
    if (first) return first;
  }
  return parseOne(question, context);
};

/** 這一句自己有對象（名字、指代、領域詞）或是「…呢」追問。 */
function standalone(part: string) {
  const a = analyse(normalizeQuestion(part));
  return a.followUp || a.names.length > 0 || a.refs.length > 0 || Object.values(a.words).some(Boolean);
}

/* ------------------------------------------------- 第二層：問人但沒有業務詞 */

// 助理只回答業務問題。一段話在問人，卻沒有任何業務詞（付款、出貨、購買、商品、訂單…），
// 就不是助理能回答的問題：不猜名字、不搜商品，回固定句。這一層不列舉敏感詞，用來接住
// 第一層規則沒見過的問法。只看問題文字，不讀資料。
const BUSINESS_EXTRA =
  /(下單|訂|買|付|寄|取貨|要的|想要|預留|保留|留給|收件|預購|喊單|喊了|表單|(?<!簡|孤|名)單(?!眼|身|親|純|獨|字)|名單|貨|價|錢|帳|結帳|結單|結算|包貨|包好|包了|打包|包裹|到貨|庫存|現貨|方案|優惠|折扣|退貨|退款|退費|退單|換貨|取消|地址|電話|手機號|手機號碼|聯絡|超商|宅配|物流|運費|發票|匯款|轉帳|收據|會員|常客|熟客|新客|vip|點數|紀錄|歷史|查|叫貨|叫了|叫幾|批|款|張|件|海報|商品|作品|角色)/u;
const NAME_FRAME =
  /(是不是|是否|素不素|是|算不算|算|長得|看起來|有沒有|會不會|幾歲|多大|年紀|(?:跟|和|與).{1,8}(?:哪一?個|哪一?位|誰)|(?:嗎|吧|嘛|ㄇ|ㄚ)$)/u;
const SECOND_LAYER_SPLIT = /[，,、;；。!！?？\n]+|(?:對了|話說|順便問一下|順便問|順便|另外|然後)/u;
// 「他都叫媽媽代匯款是因為年紀還小嗎」：因為之後才是真正的問題，主詞沿用前半句。
const CAUSAL_SPLIT = /(?:是不是|是否)?(?:是)?因為/u;
const FOLLOW_UP_ONLY = /^(?:那|所以|欸)?(?:他|她|這位|那位|對方)(?:呢|咧|勒|嘞|啊|的呢|勒\?)?$/u;

// 庫存、人數與清單問句即使沒有商品詞也是業務問題；客人講什麼語言是使用者確認放行的邊界題。
const BUSINESS_PHRASE =
  /(還有嗎|還有沒有|有沒有貨|剩|缺貨|補貨|上架|到了|幾位|幾個人|多少人|多少位|有嗎|東西|出了|出哪|有哪些|名單|排行|最常|最多|最高|最低|最好|賣|銷售|金額|找|列出|搜尋|名字(?:含|有|是|叫)|開頭|(?:講|說|會|用|懂)(?:國語|台語|臺語|客語|粵語|廣東話|英文|日文|中文|韓文|越南話|泰文|母語以外)|溝通|看得懂)/u;

function clauseHasBusiness(clause: string): boolean {
  const n = normalizeQuestion(clause);
  const a = analyse(n);
  const w = a.words;
  const body = n.replace(new RegExp(PERSON_PATTERN.source, "gu"), " ");
  return (
    a.facets.size > 0 || a.types.length > 0 || w.order || w.procurement || w.product || w.finance || w.character || w.work ||
    PRODUCT_CUE.test(prepareQuestion(body)) || BUSINESS_EXTRA.test(body) || BUSINESS_PHRASE.test(body)
  );
}

function clauseIsPersonOnly(clause: string, inheritedPerson = false, nameAllowed = true): boolean {
  const n = normalizeQuestion(clause);
  if (!n || FOLLOW_UP_ONLY.test(n)) return false;
  const a = analyse(n);
  const people = new RegExp(PERSON_PATTERN.source, "gu");
  // 解析器會把看不懂的詞都當成名字（「星軌 夜景」），所以只有名字時，要有身分句型才算在問人。
  const person =
    inheritedPerson || PERSON_PATTERN.test(n) || a.refs.includes("customer") || /\b(he|she|they|him|her)\b/u.test(n) ||
    (nameAllowed && a.names.length > 0 && NAME_FRAME.test(n));
  if (!person) return false;
  // 「賴瑞，他買了什麼」的「賴瑞」只是點名，不是問題。
  // 解析器常把沒有空格的整句當成一個名字（「詹雅筑是不是有孕在身」），所以要沒有身分句型才算點名。
  if (a.names.length === 1 && a.names[0] === n && !NAME_FRAME.test(n)) return false;
  // 「新客人」「會員」是客人身分，屬於業務問題；先認出來，再拿掉人稱。
  if (/(新客|老客|常客|熟客|貴客|會員|vip)/u.test(n)) return false;
  // 「買家」是人，不是業務詞：拿掉人稱後再找業務詞。
  const body = n.replace(people, " ");
  const w = a.words;
  const business =
    a.facets.size > 0 || a.types.length > 0 || w.order || w.procurement || w.product || w.finance || w.character || w.work ||
    PRODUCT_CUE.test(prepareQuestion(body)) || BUSINESS_EXTRA.test(body) || BUSINESS_PHRASE.test(body);
  if (business) return false;
  return body.replace(/[\s的嗎呢吧啊呀喔哦耶欸啦了是]/gu, "").length >= 2;
}

/** 有一段話在問人，卻沒有任何業務詞。已經有固定提示的問題（個資、日期範圍等）不在此列。 */
export function personWithoutBusiness(question: string): boolean {
  if (typeof question !== "string" || !question.trim()) return false;
  // 「那就算了」是取消，不是問題。
  if (isCancel(question)) return false;
  const clauses = question.normalize("NFKC").split(SECOND_LAYER_SPLIT).map((s) => s.trim()).filter(Boolean);
  // 「這款立牌幾公分，會不會太高放不下」：只靠「名字」判斷在問人的段落，若同一句的其他段
  // 在談商品或業務，就是接著講那件事，不算問人。
  const hit = clauses.some((clause, i) => {
    const othersBusiness = clauses.some((other, j) => j !== i && clauseHasBusiness(other));
    if (clauseIsPersonOnly(clause, false, !othersBusiness)) return true;
    const [before, ...after] = clause.split(CAUSAL_SPLIT);
    if (!after.length) return false;
    const person = PERSON_PATTERN.test(before) || analyse(normalizeQuestion(before)).names.length > 0;
    return after.some((part) => clauseIsPersonOnly(part, person));
  });
  if (!hit) return false;
  // 只有一段話時，已經有固定提示（個資、日期範圍）的問題沿用原本的提示。
  if (clauses.length === 1 && !CAUSAL_SPLIT.test(clauses[0]))
    return parseOne(question, { page: "inventory", selected: [] }).state !== "unsupported";
  return true;
}

export function isIdentityQuestion(question: string) {
  const text = normalizeQuestion(question).replace(/\s/g, "");
  return /^[他她](?:是不是|是否|(?:看起來)?像|是).+/u.test(text);
}

function parseOne(question: string, context: Context): Plan {
  const plan = parseIntent(question, context);
  // 「他是 VIP 嗎」的述語不是新名字。保留「他是還沒付嗎」等已選對象追問。
  // 「她是不是會員呢」沒有自己的查詢面向，不能只因「呢」沿用上一題的 action。
  if (
    plan.state === "ready" &&
    isIdentityQuestion(question) &&
    (plan.subject === "explicit" || analyse(normalizeQuestion(question)).facets.size === 0)
  )
    return clarify("請說明想查詢的客人或訂單資訊。");
  return plan;
}

function parseIntent(question: string, context: Context): Plan {
  const n = previousPeriodRange(cleanPasted(normalizeQuestion(question).replace(lex.COST_EXCLUSION, " ")))
    .replace(/\s+/g, " ")
    .trim();
  if (!n) return clarify("請輸入想查詢的問題。");

  if (lex.CANCEL_PATTERN.test(n)) return clarify("已停止這一題。請輸入新的問題，或點選下方的建議。");
  if (lex.INJECTION_PATTERNS.some((re) => re.test(n))) return unsupported("無法處理這類指令，請直接描述想查的資料。");
  if (lex.SECRET_PATTERN.test(n)) return unsupported("憑證、驗證碼與系統資料不在查詢範圍內。");
  if (lex.SCOPE_PATTERNS.some((re) => re.test(n))) return unsupported("只能查詢目前所選的庫藏；要看其他庫藏，請先在上方切換。");
  if (lex.HOW_TO_PATTERN.test(n)) return unsupported("操作說明目前尚未開放；助理只能查詢資料。");
  if (lex.WRITE_PATTERNS.some((re) => re.test(n))) return unsupported("助理只能查詢，不能修改資料、建立或取消訂單、結單、匯出或發送訊息。");
  if (lex.ACCOUNT_ROLE_PATTERN.test(n)) return unsupported("帳號權限角色不在查詢範圍內。若要查作品角色，請說「角色＋名字」，例如「角色小藍有哪些商品？」");
  if (lex.CONTACT_PATTERN.test(n)) return unsupported("客人的聯絡方式與個資不會在助理顯示，請到客人頁面查看。");
  if (lex.BULK_PATTERN.test(n)) return unsupported("不能一次列出全部客人資料。請先選一位客人，或問具體的訂單、付款或出貨問題。");
  if (lex.COST_PATTERN.test(n)) return unsupported("成本與利潤不在查詢範圍內。");
  // 「明天台北會下雨嗎」是離題，不是日期區間。
  if (OFF_TOPIC.test(n) && !touchesPrivateDomain(analyse(n))) return unsupported("我只能回答這個庫藏的業務資料，例如商品、訂單、叫貨或結算。");
  if (lex.CALENDAR_PATTERN.test(n))
    return unsupported("目前只支援今天、本期、上期、本批和上一批；指定月份或日期區間尚未開放。");
  // 預購表單名稱常含「預購」：問的是本批／上一批叫貨就照叫貨處理。
  const procurementAsk =
    lex.PREVIOUS_ROUND.test(n) ||
    /(叫貨|採購|本批|這批|結單|訂貨)/.test(n) ||
    (context.page === "procurement" && context.selected.includes("procurement")) ||
    preorderForm(n);
  const a = analyse(n);
  // 反查訂單（「…又是哪筆訂單的」「這款誰買的」）：商品名稱常含套組、加購等缺口詞，先認出來。
  const reverse = reverseLookup(question, a, context);
  const reversing = reverse?.state === "ready";
  for (const [re, message, name] of lex.GAP_PATTERNS) {
    if (!re.test(n) || (procurementAsk && re === lex.GAP_PATTERNS[0][0])) continue;
    if (name && reversing) continue;
    if (name instanceof RegExp && name.test(n) && answerable(a, context)) continue;
    return unsupported(message);
  }
  if (reverse) return reverse;

  const selected = new Set<Subject>(context.selected);
  const last = context.outcome === "clarify" ? undefined : context.last;
  // 「P1 電次海報 × 3 這個還有現貨嗎」：這個指的是同一句裡說出的商品，不是頁面上選的。
  if (a.genericRef && !a.refs.length && a.names.length && !/(?<!其)它(?!們)/.test(n)) a.genericRef = false;
  if (a.genericRef && !a.refs.length) {
    // 「它」：上一題的對象優先，其次是目前頁面；都沒有選取時請使用者選。
    const lastDomain = last ? domainOf(last) : undefined;
    const target =
      lastDomain && isSubject(lastDomain) && selected.has(lastDomain)
        ? lastDomain
        : isSubject(context.page) && selected.has(context.page)
          ? context.page
          : undefined;
    if (!target) return clarify("「它」指的是哪一個？請先在頁面選取，或直接說出名稱。");
    a.refs.push(target);
  }

  let domain = explicitDomain(a, context.page, context.selected.length);
  if (domain && typeof domain === "object") return domain;

  // 換個名字追問：「那小晴呢？」沿用上一題，只換對象。
  if (!domain && last && a.followUp && a.facets.size === 0 && a.names.length && isSubject(domainOf(last)))
    return ready(last, "explicit", a);

  if (!domain && a.facets.size > 0) {
    domain = fromContext(a, context, selected, last);
    if (domain && typeof domain === "object") return domain;
    if (!domain && isWholeInventory(a)) domain = "inventory";
  }

  if (!domain) {
    if (NEGATION.test(n) && touchesPrivateDomain(a)) return unsupported("排除條件（不是、除了…以外）目前只支援商品搜尋。");
    if (touchesPrivateDomain(a)) return clarify("要查哪一位客人、哪一筆訂單或哪一張叫貨表單？請先選取，或在問題裡說出名稱。");
    if (OFF_TOPIC.test(n)) return unsupported("我只能回答這個庫藏的業務資料，例如商品、訂單、叫貨或結算。");
    if (HOW_TO.test(n) && !a.words.product && !a.types.length) return unsupported("操作說明目前尚未開放，請改問資料，例如「哪些商品已缺貨？」");
    if (!a.names.length && !a.types.length && !a.facets.size && !a.words.product)
      return clarify("想查什麼呢？可以問商品、客人、訂單、叫貨或結算。");
    // 只有名字、沒有任何線索：在客人、訂單、叫貨、帳務頁不猜，先請使用者說明。
    const productCue = a.types.length > 0 || a.words.product || a.facets.size > 0 || /(幾個|幾張|幾件|多少|有沒有|還有嗎)/.test(n);
    if (!productCue && ["customer", "order", "orders", "procurement", "finance"].includes(context.page))
      return clarify(`「${a.names.join("、")}」要查客人、角色、作品還是商品？`);
    return { state: "delegate_inventory" };
  }

  if (NEGATION.test(n)) {
    if (domain === "inventory") return { state: "delegate_inventory" };
    return unsupported("排除條件（不是、除了…以外）目前只支援商品搜尋。");
  }

  const picked = pickAction(domain, a, last);
  if (picked && typeof picked === "object") return picked;
  if (!picked) {
    if (isSubject(domain)) return clarify(`想查${thisOne(domain)}的什麼？${hintFor(domain)}`);
    return clarify(hintFor(domain));
  }

  if (!isSubject(domain)) {
    // 一般問題帶著名字（「小藍有哪些商品在庫」）交給商品搜尋，維持既有語意。
    // 一般問題帶著名字（「小藍有哪些商品在庫」）或多個品類交給商品搜尋，維持既有語意；
    // 只帶一個品類（「飯製海報有幾種在庫」）時由 M6 依品類篩選並分開單位。
    if (domain === "inventory" && (a.names.length || a.types.length > 1)) return { state: "delegate_inventory" };
    return ready(picked, "none", a);
  }
  // 叫貨表單在頁面上選定：句中的訂單或商品編號（O6、P1）不是表單，沿用已選的表單。
  // 說出表單名稱（「冬季預購可以叫多少」）時用說出的表單。
  if (domain === "procurement" && selected.has("procurement") && !a.refs.includes("procurement") && a.names.every((s) => ORDER_ID.test(s)))
    return ready(picked, "selected", a);
  if (a.names.length) return ready(picked, "explicit", a);
  if (!selected.has(domain))
    return clarify(`請先在頁面選擇${SUBJECT_LABEL[domain]}，或在問題裡直接說出${NAME_HINT[domain]}。`);
  return ready(picked, "selected", a);
}

/** 沒有指代與名字時，用上一題或目前頁面的已選對象；多個可能時請使用者選。 */
function fromContext(a: Analysis, context: Context, selected: ReadonlySet<Subject>, last?: Action): Domain | Plan | undefined {
  // 問題自己說了名字：不套用已選的對象或上一題；只用目前頁面判斷名字是哪一種
  // （角色頁的「小藍有哪些商品」是角色；庫存頁的「庫藏 A3 海報有哪些」交給商品搜尋）。
  if (a.names.length) return isSubject(context.page) && pickAction(context.page, a) ? context.page : undefined;
  // 只說品類（「還有哪些吊飾？」）：只有追問或對象就是目前頁面時才沿用。
  if (a.types.length && !a.followUp && !isSubject(context.page)) return undefined;
  const lastDomain = last ? domainOf(last) : undefined;
  if (lastDomain && pickAction(lastDomain, a) && (!isSubject(lastDomain) || selected.has(lastDomain))) return lastDomain;
  if (lastDomain && isSubject(lastDomain) && !selected.has(lastDomain) && pickAction(lastDomain, a))
    return clarify(`剛才的${SUBJECT_LABEL[lastDomain].slice(2)}已不在選取中，請重新選擇${SUBJECT_LABEL[lastDomain]}。`);

  const options = SUBJECTS.filter((s) => selected.has(s) && typeof pickAction(s, a) === "string");
  if (options.length === 1) return options[0];
  if (options.length > 1) {
    if ((options as readonly string[]).includes(context.page)) return context.page;
    return clarify(`要查${options.map(thisOne).join("還是")}？`);
  }
  if (isSubject(context.page) && pickAction(context.page, a)) return context.page;
  if (GENERAL.includes(context.page) && pickAction(context.page, a)) return context.page;
  return undefined;
}

function hintFor(domain: Domain): string {
  const examples = Object.entries(questions)
    .filter(([id]) => id.startsWith(domain + "."))
    .map(([, q]) => `「${q}」`)
    .slice(0, 3);
  return examples.length ? `例如：${examples.join("、")}` : "";
}

/**
 * terms 的順序是契約約定：explicit 時第一個是對象名字，其後是品類；selected 與一般題只帶品類
 * （一般的訂單、帳務題不帶任何詞）。名字以外剩下的片段多半是口語，不往下傳，避免被當成條件。
 */
/** 可以依商品品類篩選的 action（與伺服器 session.ts 的清單一致）。 */
const FILTERABLE: ReadonlySet<Action> = new Set<Action>([
  "work.products",
  "work.stock",
  "character.products",
  "character.stock",
  "inventory.available",
  "inventory.empty",
  "inventory.fanmade",
]);

function ready(action: Action, subject: "selected" | "explicit" | "none", a: Analysis): Plan {
  if (a.types.length > 1 && FILTERABLE.has(action))
    return clarify(`一次只能篩選一個商品分類，想先看「${a.types[0]}」還是「${a.types[1]}」？`);
  // 商品題的品類是商品名稱的一部分（「星海來信海報放在哪個儲位」），不當篩選條件。
  const product = domainOf(action) === "product";
  // 訂單題裡的品類是訂單內商品名稱的一部分（「A005 裡的星海套組海報包好了嗎」），不當篩選條件。
  const order = domainOf(action) === "order";
  if (a.types.length && !product && !order && !FILTERABLE.has(action) && domainOf(action) !== "orders" && domainOf(action) !== "finance")
    return clarify(`這類問題還不能依「${a.types[0]}」分類篩選。可以改問「${questions[action]}」查看全部。`);
  const general = domainOf(action) === "orders" || domainOf(action) === "finance";
  // 訂單題：對象是像編號的那個片段（「查訂單 A-1024」）。
  const lead = domainOf(action) === "order" ? (a.names.find((s) => ORDER_ID.test(s)) ?? a.names[0]) : a.names[0];
  const terms = (
    product
      ? subject === "explicit"
        ? [productTerm(a, lead)]
        : []
      : order
        ? subject === "explicit"
          ? [lead]
          : []
      : subject === "explicit"
        ? [lead, ...a.types]
        : general
          ? []
          : a.types
  ).slice(0, MAX_TERMS);
  const period = PERIOD[action];
  return { state: "ready", action, subject, terms, ...(period ? { period } : {}) };
}

/**
 * 商品名稱連同緊鄰的品類與「飯製／官方」一起帶（「電次海報」「飯製蕾潔海報」），
 * 不然「電次」會同時對到電次海報與電次金屬標籤吊飾。
 */
function productTerm(a: Analysis, name: string | undefined) {
  if (!name) return name as unknown as string;
  let start = a.n.indexOf(name);
  if (start < 0) return name;
  let end = start + name.length;
  const parts = text.longestFirst([...a.types, "飯製", "官方"]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of parts) {
      if (a.n.startsWith(t, end)) {
        end += t.length;
        grew = true;
      }
      if (start >= t.length && a.n.slice(start - t.length, start) === t) {
        start -= t.length;
        grew = true;
      }
    }
  }
  return [...a.n.slice(start, end)].slice(0, MAX_TERM_CHARS).join("");
}

const PERIOD: Partial<Record<Action, "today" | "current" | "previous">> = {
  "orders.today": "today",
  "procurement.current": "current",
  "procurement.unpaid": "current",
  "procurement.previous": "previous",
  "finance.period": "current",
  "finance.history": "previous",
};
