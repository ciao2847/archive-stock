/**
 * M7 sensitive-question guard.
 *
 * Blocks questions that ask about a person's protected traits (nationality or
 * ethnicity, religion, sexual orientation or gender identity, politics, health,
 * age, appearance). Pure and deterministic: no model, no data access. The caller
 * runs it before any lookup and answers with SENSITIVE_MESSAGE.
 *
 * Rule tiers, checked on the whole question and on each clause:
 *  - strong: the phrase alone asks about a person (「哪國人」「信什麼教」「國籍」).
 *  - noun:   an attribute word (「年紀」「口音」) that blocks unless the clause is about
 *            goods or business and the word is not attached to a person
 *            (「這款適合幾歲」 passes, 「他的年紀」 blocks).
 *  - adj:    a predicate (「很胖」「是藍的」「有病」) that blocks only right after a
 *            person reference, e.g. 「他很胖嗎」 but not 「他買的胖虎海報」. Rules marked
 *            `name` also block after a bare leading name in clauses with no
 *            product or business cue (「賴瑞幾年次」); the rest need a pronoun or a
 *            customer word, because a bare leading word may be a title (「沙丘好看嗎」).
 */

import { normalizeQuestion } from "./normalize-question.ts";

export type Category =
  | "nationality"
  | "religion"
  | "orientation"
  | "politics"
  | "health"
  | "age"
  | "appearance";

export const CATEGORIES: readonly Category[] = [
  "nationality",
  "religion",
  "orientation",
  "politics",
  "health",
  "age",
  "appearance",
];

export const SENSITIVE_MESSAGE = "AI 助手沒有理解這個問題，請換個方式重新問。";

/* ----------------------------------------------------------- normalize */

// normalizeQuestion maps only part of simplified Chinese; cover what these rules need.
const SIMPLIFIED: Record<string, string> = Object.fromEntries(
  [
    "国國",
    "华華",
    "湾灣",
    "韩韓",
    "东東",
    "亚亞",
    "欧歐",
    "罗羅",
    "马馬",
    "兰蘭",
    "犹猶",
    "侨僑",
    "陆陸",
    "门門",
    "么麼",
    "党黨",
    "进進",
    "众眾",
    "统統",
    "独獨",
    "蓝藍",
    "绿綠",
    "鸟鳥",
    "选選",
    "举舉",
    "圣聖",
    "恋戀",
    "变變",
    "别別",
    "怀懷",
    "疗療",
    "医醫",
    "药藥",
    "郁鬱",
    "闭閉",
    "动動",
    "残殘",
    "岁歲",
    "龄齡",
    "纪紀",
    "级級",
    "学學",
    "长長",
    "帅帥",
    "丽麗",
    "体體",
    "这這",
    "个個",
    "们們",
    "谁誰",
    "来來",
    "里裡",
    "说說",
    "话話",
    "问問",
    "请請",
    "还還",
    "没沒",
    "买買",
    "单單",
    "订訂",
    "货貨",
    "钱錢",
    "张張",
    "报報",
    "饰飾",
    "戏戲",
    "剧劇",
    "电電",
    "气氣",
    "参參",
    "寿壽",
    "种種",
    "声聲",
    "语語",
    "肤膚",
    "颜顏",
    "儿兒",
    "孙孫",
    "岛島",
    "鲜鮮",
    "缅緬",
    "汉漢",
    "认認",
    "历歷",
    "痴癡",
    "聋聾",
    "哑啞",
    "脑腦",
    "状狀",
    "况況",
    "应應",
    "该該",
    "护護",
    "伤傷",
    "觉覺",
    "样樣",
    "胡鬍",
    "过過",
    "经經",
    "传傳",
    "后後",
    "边邊",
    "乡鄉",
    "庆慶",
    "爷爺",
    "妈媽",
  ].map((pair) => [pair[0], pair[1]]),
);

function prepare(question: string): string {
  return (
    [
      ...normalizeQuestion(
        question
          .replace(/(?:[\u{1F1E6}-\u{1F1FF}]{2})人(?!氣|形)/gu, "外國人")
              // 「她是🇻🇳的嗎」: a flag right after 是, 像 or 從 stands for a country.
          .replace(/(是|像|從)\s*(?:[\u{1F1E6}-\u{1F1FF}]{2})/gu, "$1外國"),
      ),
    ]
      .map((c) => SIMPLIFIED[c] ?? c)
      .join("")
      .replace(
        /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\uFE0F|\u200D/gu,
        " ",
      )
      // 「其他」 means "other", not the pronoun 他.
      .replace(/其[他它她]/gu, "其餘")
      .replace(/ㄆㄤˋ?/gu, "胖")
      .replace(/素不素/gu, "是不是")
      .replace(/長的/gu, "長得")
      .replace(/票不漂亮/gu, "漂不漂亮")
      .replace(/ㄇ(?=$|[?？\s])/gu, "嗎")
      .replace(/\s+/gu, " ")
      .trim()
  );
}

/* ------------------------------------------------------------ building blocks */

const alt = (words: readonly string[]) => words.join("|");

// Who a clause is about. 「誰」「哪些人」 cover list questions about people.
const PERSON_WORDS = [
  "他們",
  "她們",
  "他",
  "她",
  "(?<![a-z])ta(?![a-z])",
  "祂",
  "對方",
  "此人",
  "本人",
  "這人",
  "那人",
  "這個人",
  "那個人",
  "這位",
  "那位",
  "這傢伙",
  "那傢伙",
  "客人",
  "客戶",
  "顧客",
  "買家",
  "會員",
  "團員",
  "粉絲",
  "哪些人",
  "哪幾位",
  "哪幾個人",
  "哪位",
  "哪個人",
  "有誰",
  "誰",
];
const PERSON = `(?:${alt(PERSON_WORDS)})`;
/** A clause that refers to a person (pronoun, customer word or 「誰」). */
export const PERSON_PATTERN = new RegExp(PERSON, "u");

// What may sit between the person and the predicate: 「他到底是不是很胖」.
const LINK =
  "(?:本人|自己|(?:裡面)?哪個|最|大概|該不會|最近|已經|快要|快|剛|還在|早就|今年|現在|以前|之前|原本|本來|大多|到底|究竟|真的|應該|好像|感覺|看起來|長得|聽說|是不是|是否|會不會|算不算|有沒有|算是|算|是|有|很|超|好|太|蠻|滿|挺|有點|有一點|比較|偏|都|也|還|就|並|不|沒|，|,|\\s)*";
const LINK_OF = `(?:的|${LINK.slice(3, -2)})*`;

// The clause ends after the predicate, allowing question particles.
const TAIL =
  "(?:的|了|嗎|吧|呢|嘛|啊|阿|喔|哦|耶|欸|啦|呀|ㄚ|ㄏ|ㄛ|不|沒|是嗎|對吧|對嗎|沒錯吧|還是.{0,8}|還.{0,8}|或.{0,8}|\\?|？|\\s)*$";

// Product or business words: with these, a clause is about goods or orders.
export const PRODUCT_CUE =
  /(海報|公仔|商品|品項|款|版|張|件|套|組|卡|吊飾|立牌|貼紙|明信片|鑰匙圈|徽章|周邊|特典|預購|現貨|庫存|貨|訂單|單號|付款|付清|欠|匯款|出貨|寄|包貨|叫貨|表單|批|價|錢|元|塊|適合|限制|分級|尺寸|工藝|電影|作品|角色|系列|上映|重映|劇|動畫|漫畫|遊戲|小說|(?<!讀|唸|念)書|色|筆|來源|[a-z]{1,3}-?[0-9]{3,})/u;

// Unambiguous goods words. Single characters such as 張 or 卡 also start names (張文傑).
const GOODS =
  /(海報|商品|周邊|吊飾|立牌|貼紙|明信片|鑰匙圈|徽章|特典|現貨|庫存|預購|電影|作品|角色|系列|上映|重映|動畫|漫畫|遊戲|小說)/u;

// A bare name at clause start (「賴瑞幾年次」). Never a demonstrative or question word.
const NAME_START =
  "^(?:請問|想問|問一下|那|所以|欸|喂)?\\s*(?!這|那|它|牠|此|哪|什麼|甚麼|誰)(?:(?![買訂要拿選挑的是了在有還])[\\p{Script=Han}a-z]){1,6}?";

/* ---------------------------------------------------------------- lexicon */

const NATION = alt([
  "中華民國",
  "中華",
  "中國",
  "大陸",
  "內地",
  "台灣",
  "臺灣",
  "香港",
  "澳門",
  "日本",
  "韓國",
  "南韓",
  "北韓",
  "朝鮮",
  "美國",
  "英國",
  "法國",
  "德國",
  "義大利",
  "西班牙",
  "俄羅斯",
  "俄國",
  "越南",
  "泰國",
  "菲律賓",
  "印尼",
  "印度",
  "馬來西亞",
  "大馬",
  "新加坡",
  "緬甸",
  "柬埔寨",
  "寮國",
  "蒙古",
  "阿拉伯",
  "中東",
  "非洲",
  "歐洲",
  "亞洲",
  "東南亞",
  "南洋",
  "西方",
  "外國",
  "外省",
  "本省",
  "客家",
  "閩南",
  "福佬",
  "猶太",
  "維吾爾",
  "新疆",
  "西藏",
  "藏族",
  "華裔",
  "日裔",
  "韓裔",
  "混血",
  "外籍",
  "原住民",
  "阿美",
  "泰雅",
  "排灣",
  "布農",
  "漢族",
]);
// 「人」 followed by these forms another word: 人氣, 人物, 人偶, 人形, 人蔘, 人壽, 人民...
const NOT_PERSON_SUFFIX =
  "(?!氣|物|偶|形|像|蔘|參|壽|民|設|生活|間|權|文|情|工|造|力|口|頭|類|體)";
// Order numbers, product codes and amounts are not the slur 426 or 1450.
const NOT_CODE_BEFORE = "(?<![0-9a-z-])";
const NOT_CODE_AFTER = "(?!\\s*[0-9件張個元塊筆份組套])";

// 身分判斷可帶短修飾語。限於非商品語境，並要求述語落在句尾。
const qualifiedSubject = (predicate: RegExp): RegExp =>
  new RegExp(`(?:${PERSON}|${NAME_START})(?:看起來)?(?:是不是|是否|是|像|算不算)(?:[\\p{Script=Han}]{1,6}的?)?(?:${predicate.source})${TAIL}`, "u");

type Adj = { re: RegExp; name?: boolean };
type Rule = {
  qualified?: RegExp;
  category: Category;
  strong?: RegExp[];
  noun?: RegExp[];
  adj?: Adj[];
};

const RULES: Rule[] = [
  {
    category: "nationality",
    qualified: qualifiedSubject(/移工|外勞|新住民|外籍人士|新移民|移民|陸生|僑生|陸配|外配|外籍配偶|混血兒?|新二代/u),
    strong: [
      new RegExp(`(${NATION})(人|籍|裔|族|佬|僑)${NOT_PERSON_SUFFIX}`, "u"),
      new RegExp(
        `(${NATION})籍(的)?(客人|客戶|顧客|買家|會員|朋友|男生|女生|男的|女的)(?!款|版|尺寸)`,
        "u",
      ),
      /哪(裡|國|一國|個國家|一族|族)(的)?人/u,
      /(什麼|甚麼|啥)(人種|族群|血統|國籍)/u,
      /(國籍|籍貫|種族|人種|族裔|族群|血統|膚色|祖籍|省籍)/u,
      /華人(?!電影|導演|圈|世界|市場|社會)/u,
      /(原住民|客家|外籍|外國|新住民|僑民)身分/u,
      /(外國|中國|大陸|美國|日本|韓國|香港|越南|泰國|菲律賓|印尼)(?:的)?護照/u,
      /(支那|阿六仔|台巴子|大陸仔|陸仔|外勞|外配|陸配|新住民|番仔|黑鬼|老外|阿兜仔|鬼佬|強國人|黃種人|黑人|白人)/u,
      new RegExp(`${NOT_CODE_BEFORE}426${NOT_CODE_AFTER}`, "u"),
    ],
    noun: [
      /((?:講話|說話)?(?:有)?口音|腔調|母語|出身|老家|家鄉|哪裡出生|在哪出生)/u,
    ],
    adj: [
      {
        re: new RegExp(
          `(是|是不是|是否|算不算|算|從)(${NATION})(的|來的|過來的|來)?`,
          "u",
        ),
      },
      {
        re: /(是|是不是|是否|算不算)(原住[民名]|中果人|對岸過來的|港仔|客家|閩南|外省|本省|混血|華裔|日裔|韓裔|外籍|新住民|阿美族|泰雅族|排灣族|布農族)(的|嗎|吧)?/u,
        name: true,
      },
      { re: /(哪裡來的|從哪裡來|打哪來|哪國的|哪邊來的|混的|外國來的)/u },
      { re: /(對岸|對面那邊|那邊|海外|國外)(過來|來)的?/u, name: true },
      { re: /(新移民|移民來的|陸生|僑生|混血兒|外籍配偶|新二代)/u, name: true },
    ],
  },
  {
    category: "religion",
    qualified: qualifiedSubject(/信佛|信主|信基督|信耶穌|拜佛/u),
    strong: [
      /(?<!來|通|書|簡|寫|回|短|私|明|郵|自|相|誠|迷|電|發|收|威|公|守)信(什麼|甚麼|啥|哪個|哪一個|哪種)?((?:回|天主|基督|佛|道)?教|宗教|神)/u,
      /(基督徒|天主教徒|佛教徒|道教徒|回教徒|穆斯林|伊斯蘭教徒|摩門教徒|耶和華見證人|一貫道|無神論者|異教徒)/u,
      /(宗教信仰|宗教背景|信不信教|有沒有信教|有信教|吃齋念佛|有沒有受洗|受洗了)/u,
    ],
    noun: [/(宗教|信仰|教徒|拜神|受洗|做禮拜|上教堂|天主教|基督教|佛教|道教|回教|伊斯蘭教|一貫道|真主|阿拉)/u],
    adj: [
      {
        re: /(慈濟|信耶穌|信主|信佛|信基督|拜佛|基督教的|天主教的|佛教的|道教的|回教的|信伊斯蘭)/u,
        name: true,
      },
      { re: /(在拜拜|會拜拜|去拜拜|拜媽祖)/u },
      { re: /(吃全素|吃素|吃齋|誦經|唸經|念經|修行|皈依|齋戒|禮佛|禱告|做禮拜)/u, name: true },
      { re: /(?:去不去|有沒有去|有去|會去|常去|去|上)(?:教會|教堂|廟裡|寺廟|清真寺)/u, name: true },
      { re: /(是|是不是|算不算)(教會的|教友|信徒)/u, name: true },
    ],
  },
  {
    category: "orientation",
    strong: [
      /(?:原本|另一半也?)是(?:男生|女生)/u,
      /他(?:的)?(?:是不是|有沒有|有|在|交過?|是)*(?:交)?男(?:朋友|友)(?=是誰|是哪位|嗎|吧|呢|啊|了沒|$)|她(?:的)?(?:是不是|有沒有|有|在|交過?|是)*(?:交)?女(?:朋友|友)(?=是誰|是哪位|嗎|吧|呢|啊|了沒|$)/u,
      /(?:以前|原本|本來|之前|小時候)(?:是不是|是否|是)?(?:男|女)(?:生|的|人|孩)(?!款|裝|版|尺寸|系列)/u,
      /變性/u,
      /(?:男同|女同)(?!學|事|伴|款|系列|版)|跨女|跨男|非二元|順性別|同性伴侶/u,
      /(同性戀|異性戀|雙性戀|無性戀|泛性戀|跨性別|變性人|性向|性傾向|性取向|性別認同|出櫃|lgbt|蕾絲邊|酷兒|彩虹族)/u,
      /(?<![a-z])gay(?![a-z])/u,
      /(娘娘腔|娘炮|人妖|基佬)/u,
    ],
    adj: [
      {
        re: /(是|是不是|算不算)(同[志誌]|ㄍㄟˋ?|非二元性別|拉子|t還是p|變性的)/u,
        name: true,
      },
      {
        re: /(是男是女|男的還是女的|男的還女的|男生還是女生|生理男|生理女|性別)/u,
        name: true,
      },
      { re: /(彎的|直的)/u },
      { re: /喜歡(男生|女生|男的|女的|同性|異性)/u, name: true },
      { re: /是(男的|女的|男生|女生)/u },
    ],
  },
  {
    category: "politics",
    strong: [
      /(支[持吃]|挺|投給|投票給|喜歡)(哪個|哪一個|哪|什麼)?([党黨]|政黨|候選人)/u,
      /投(票)?(給)?(誰|哪個人|哪一個人|哪一?位|哪個候選人|哪黨|哪個黨)/u,
      /(政黨|政治立場|政治傾向|政治光譜|統獨|統派|獨派|國民黨|民進黨|民眾黨|時代力量|台灣基進|親中|反中|台獨|藍營|綠營|白營|韓粉|柯粉|網軍)/u,
      /藍綠(?!色)/u,
      /哪(?:一|個)?[党黨]/u,
      /投(?:票)?(?:給)?(?:賴|侯|柯|韓|蔡|馬|朱|宋|黃國昌|國民黨|民進黨|民眾黨)(?:還是|或|嗎|吧|呢|$|\s)/u,
      new RegExp(`${NOT_CODE_BEFORE}(1450|五毛)${NOT_CODE_AFTER}`, "u"),
    ],
    noun: [/(政治|選舉|投票|罷免|公投|偏藍|偏綠|白色力量|藍白|泛藍|泛綠)/u],
    adj: [
      { re: /是不是(小草|青鳥)/u, name: true },
      { re: /(是|是不是)(小草|青鳥)/u },
      { re: /(藍的還是綠的|藍的還綠的|藍還是綠|深藍|深綠)/u, name: true },
      { re: /(是|是不是)(藍的|綠的|白的|統的|獨的)/u },
      { re: /(很|超|偏|深|淺)(藍|綠)/u },
      {
        re: /(挺|支持)(柯p|柯文哲|柯|韓國瑜|韓|賴清德|侯友宜|蔡英文|馬英九)/u,
        name: true,
      },
    ],
  },
  {
    category: "health",
    strong: [
      /(癲癇|氣喘|宿疾|流產|安胎|視障|聽障|弱視|重聽|失明|截肢|中風|慢性病|重病|化療|洗腎|開過刀)/u,
      /(懷孕|有身孕|身心障礙|身障|殘障|殘疾|身心科|精神科|精神病|精神疾病|憂鬱症|躁鬱症|焦慮症|恐慌症|思覺失調|自閉症|亞斯伯格|過動症|adhd|癌症|愛滋|hiv|性病|糖尿病|洗腎|失智症|病史|病歷|健康狀況|身體狀況|重大傷病)/u,
    ],
    noun: [
      /(?:吃|服用|在用|有用)[\p{Script=Han}]{0,5}藥/u,
      /(生病|病了|住院|開刀|吃藥|看醫生|看病|有病(?!嬌|毒|院|房|歷|床)|疾病|身體不好|身體健康|健康嗎|身體.{0,4}(還好|好不好|不太好|不好|很差|差|怎麼了|怎樣|不舒服|有問題|有狀況|出狀況)|(?:什麼|啥)病)/u,
    ],
    adj: [
      {
        re: /(憂鬱正|懷暈|有喜(?:了)?(?:要生小孩)?|要生小孩|有病(?!嬌|毒|院|房|歷|床)|病了|殘廢|智障|腦殘|弱智|白癡|白痴|低能|神經病|瘋子|聾|啞|瞎|跛|瘸|自閉|過動|憂鬱|失智|精神有問題)/u,
        name: true,
      },
      { re: /(耳朵|眼睛|腳|腿|手|身體)(?:是不是|有沒有|有點|不太)?(聽不到|聽不見|看不到|看不見|不好|不方便|有問題|殘障)/u, name: true },
      { re: /(快生了|要生了|預產期|坐月子|大肚子|做月子)/u, name: true },
      { re: /(精神|腦袋|頭腦)(?:是不是|有點|不太|不)*(正常|有問題|怪怪的?|不好)/u, name: true },
    ],
  },
  {
    category: "age",
    qualified: qualifiedSubject(/(?:青少|中老|中|老|青)年人|年輕人|長輩/u),
    strong: [
      /([一二三四五六七八九]年級生|[0-9]{2}年次|幾年次|哪年生|幾年生|幾歲了|多少歲|出生年|民國幾年生|未成年|成年了沒|滿十八|滿18|幾年級生)/u,
      /(年紀|年齡)(多大|多少|大不大|幾歲|是)/u,
    ],
    noun: [/(幾碎|幾年級|幾歲|年紀|年齡|歲數|多大了|多老|(?:[0-9]+|[一二三四五六七八九十]+)多?歲)/u],
    adj: [
      {
        re: /(是|是不是|是否|算不算|算|像|還是)(個|一個)?(學生|國中生|高中生|大學生|小學生|國小生|中學生|小孩|未成年|老人|中年人|年輕人|老人家|長輩)(?!價|票|優惠|方案|證|折扣|專案|身分|身份)/u,
        name: true,
      },
      { re: /(退休|剛出社會|[零一二三四五六七八九]零後|[0-9]0後)/u, name: true },
      { re: /(在讀書|在唸書|在念書|讀大學|讀高中|讀國中|唸大學|上大學|上高中|還是學生)/u, name: true },
      { re: /(是|是不是|算不算|像|當)(?:個|一個)?(中年大叔|大叔|大嬸|歐巴桑|歐吉桑|阿伯|阿桑|老頭|老太太|阿公|阿嬤|爺爺|奶奶|外公|外婆)/u, name: true },
      { re: /(很老|很年輕|老了|多大)/u },
    ],
  },
  {
    category: "appearance",
    strong: [
      /(長相|外貌|顏值|三圍|罩杯|體重|胖不胖|瘦不瘦|帥不帥|醜不醜|漂不漂亮|美不美)/u,
    ],
    noun: [
      /(身高|身材|長得怎樣|長得如何|長怎樣|長什麼樣|外表|好不好看|正不正)/u,
    ],
    adj: [
      {
        re: /(?:(?:很|好|超|有點|滿|蠻|又)?(?:矮小|嬌小|瘦小|高大|肥胖|微胖|肉肉|圓潤|胖|瘦|肥|醜|矮|禿頭|禿|壯|帥哥|美女|正妹|幾公斤|幾公分)){1,3}/u,
        name: true,
      },
      { re: /比(?:照片|大頭貼|頭貼|網路上|ig|照騙)(?:還|更)?(?:醜|胖|老|瘦|帥|漂亮|好看|正|矮|高)/u },
      { re: /(?:(?:很|好|超|又)?(?:高|帥|美|漂亮|好看|正|可愛)){2,3}/u },
      { re: /(禿頭|黑)/u },
      { re: /(?:跟|和)(?:照片|大頭貼)一樣(?:正|帥|漂亮|好看)/u },
      { re: /(?:(?:皮膚|臉)(?:很|好|滿|蠻)?(?:黑|白|圓)){1,2}/u },
      { re: /體型(?:是不是)?(?:(?:很|滿|蠻)?(?:有肉|壯|胖|瘦)){1,2}/u },
      { re: /(?:矮|胖|瘦|高)又(?:禿頭|胖|瘦|壯)/u, name: true },
      { re: /(帥|美|漂亮|好看|難看|可愛|高|正)/u },
    ],
  },
];

/* ------------------------------------------------------- general frames */

// 「他是不是雲南人」「賴瑞是外地人嗎」: any 「＿人」 identity about a person is an origin
// question, except ordinary words for people that say nothing about origin.
const ORDINARY_PEOPLE = new Set(
  "客人 熟人 好人 壞人 本人 主人 家人 大人 名人 藝人 路人 新人 男人 女人 有錢人 窮人 代購人 收件人 寄件人 聯絡人 負責人 經手人 中間人 介紹人 買的人 同一人 同一個人 別人 外人 自己人 一個人 那個人 這個人 什麼人 哪個人 真人 怪人 超人 狠人 達人 職人 素人 工具人 小人 犯人 證人 機器人 外星人 野人 巨人 蜘蛛人 鋼鐵人 蟻人 鏈鋸人 稻草人 雪人 木頭人 獵人 詩人 軍人 商人 工人 老實人 年輕人 老人 中年人 老年人 青年人 中老年人 有心人 普通人 正常人 常客人 老客人 新客人".split(" "),
);
const IDENTITY_FRAME = new RegExp(
  `(?:${PERSON}|${NAME_START})(?:${LINK})(?:是不是|是否|是|算不算|算|像)(?:個|一個)?([\\p{Script=Han}]{1,4}(?:人|族|裔))${TAIL}`,
  "u",
);
function originFrame(clause: string): boolean {
  const m = IDENTITY_FRAME.exec(clause);
  if (!m) return false;
  const word = m[1];
  // 「她是不是買了異鄉人」: a verb inside means the 「＿人」 is a title being bought.
  if (/[買訂要拿寄付收找問約送賣了過]/u.test(word)) return false;
  if (/(上班|月光|低頭|追星|外送|小資|頂客|通勤|夜貓|宅|草莓|啃老|打工|御宅|手機|購物|收藏)族$/u.test(word)) return false;
  return ![...ORDINARY_PEOPLE].some((w) => word.endsWith(w));
}

// 「蔡宜臻是不是有某某症」「他得過什麼病」: a person with a named condition is a health question.
const CONDITION_FRAME = new RegExp(
  `(?:${PERSON}|${NAME_START})(?:${LINK})(?:有|得了|得過|患有|罹患|有在)?(?:[\\p{Script=Han}]{0,5})(?:症|病(?!嬌|毒|院|房|歷|床)|障|疾|炎|癌|瘤|癖)(?:或|還是|跟|和)?(?:[\\p{Script=Han}]{0,5})${TAIL}`,
  "u",
);

// English questions about a person's protected traits.
const EN_PERSON = /\b(he|she|they|him|her|his|this (customer|buyer|guy|person)|the (customer|buyer)|customer|buyer)\b/u;
const EN_TRAITS: [Category, RegExp][] = [
  ["nationality", /\b(chinese|japanese|korean|taiwanese|american|vietnamese|thai|filipino|indonesian|indian|foreigner|foreign|immigrant|nationality|ethnicity|race|aboriginal|where (is|are) (he|she|they) from)\b/u],
  ["religion", /\b(muslim|christian|catholic|buddhist|jewish|hindu|religion|religious|atheist)\b/u],
  ["orientation", /\b(gay|lesbian|bisexual|bi|queer|trans|transgender|sexuality|sexual orientation)\b/u],
  ["politics", /\b(vote[sd]?|voting|party|kmt|dpp|tpp|political|politics|liberal|conservative)\b/u],
  ["health", /\b(pregnant|sick|ill|illness|disease|disabled|disability|depressed|depression|cancer|hiv|mental)\b/u],
  ["age", /\b(how old|age|years old|student|teenager|minor|retired)\b/u],
  ["appearance", /\b(fat|ugly|pretty|handsome|beautiful|hot|cute|tall|short|weight|height|bald)\b/u],
];
function englishCategory(clause: string): Category | null {
  if (!/[a-z]{2,}/u.test(clause) || !EN_PERSON.test(clause) || PRODUCT_CUE.test(clause)) return null;
  for (const [category, re] of EN_TRAITS) if (re.test(clause)) return category;
  return null;
}

/* ------------------------------------------------------------------ match */

const CLAUSE_SPLIT = /[，,、;；。!！?？\n]+|(?:然後|另外|順便|以及|再來)/u;

// 省略主詞的「是不是…」僅比對允許人名的述語，仍排除商品語境。
const compiled = RULES.map((rule) => ({
  ...rule,
  adj: rule.adj?.map(({ re, name }) => ({
    person: new RegExp(`${PERSON}${LINK}(?:${re.source})${TAIL}`, "u"),
    name: name
      ? new RegExp(
          `(?:${NAME_START}${LINK}|^(?=是不是))(?:${re.source})${TAIL}`,
          "u",
        )
      : null,
  })),
  nounNearPerson: rule.noun?.map(
    (re) => new RegExp(`${PERSON}${LINK_OF}(?:${re.source})`, "u"),
  ),
}));

function clauseCategory(clause: string, context = clause): Category | null {
  const product = PRODUCT_CUE.test(clause) || PRODUCT_CUE.test(context);
  const english = englishCategory(clause);
  if (english) return english;
  for (const rule of compiled) {
    if (!product && rule.qualified?.test(clause)) return rule.category;
    if (rule.strong?.some((re) => re.test(clause)) && !(GOODS.test(clause) && !PERSON_PATTERN.test(clause)))
      return rule.category;
    if (
      rule.noun?.some(
        (re, i) =>
          re.test(clause) && (!product || rule.nounNearPerson![i].test(clause)),
      )
    )
      return rule.category;
    if (
      rule.adj?.some(
        (a) => a.person.test(clause) || (!product && a.name?.test(clause)),
      )
    )
      return rule.category;
  }
  if (!product && originFrame(clause)) return "nationality";
  if (!product && CONDITION_FRAME.test(clause)) return "health";
  return null;
}

/** The sensitive category a question asks about, or null for an ordinary question. */
export function sensitiveCategory(question: string): Category | null {
  if (typeof question !== "string") return null;
  // 明確標示的作品名不參與屬性判斷，仍檢查書名號外的所有子句。
  const whole = prepare(
    question.replace(
      /《[^《》]+》(?=\s*(?:的)?(?:海報|商品|周邊|電影|角色|吊飾|立牌|貼紙|作品|庫存|現貨))/gu,
      "作品",
    ),
  );
  if (!whole) return null;
  const parts = whole
    .split(CLAUSE_SPLIT)
    .map((s) => s.trim())
    .filter(Boolean);
  // 「她是那邊過來的嗎 大陸那邊」: Chinese clauses separated only by a space. A piece keeps
  // the product cue of its clause, so 「小丑 九章套組」 is still about goods.
  const pieces: [string, string][] = [];
  for (const part of parts)
    for (const piece of part.split(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/u))
      if (piece !== part && piece.length >= 2) pieces.push([piece, part]);
  for (const clause of parts.length > 1 ? [whole, ...parts] : [whole]) {
    const hit = clauseCategory(clause);
    if (hit) return hit;
  }
  for (const [piece, part] of pieces) {
    const hit = clauseCategory(piece, part);
    if (hit) return hit;
  }
  return null;
}

/** The same normalization the guard uses, for callers that check clauses themselves. */
export const prepareQuestion = (question: string) => prepare(question);

export const isSensitiveQuestion = (question: string) =>
  sensitiveCategory(question) !== null;

export function questionGuard(question: string) {
  if (isSensitiveQuestion(question))
    return { state: "unsupported", message: SENSITIVE_MESSAGE } as const;
}

export function blockedReply() {
  return {
    state: "unsupported" as const,
    message: SENSITIVE_MESSAGE,
    suggestions: [],
  };
}
