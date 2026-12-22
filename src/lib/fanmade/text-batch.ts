export const FANMADE_TEXT_EXAMPLE = "蜘蛛人\n夜景｜亮銀龍、水波紋\n晨光｜霧面";
export const FANMADE_DEFAULT_CRAFT = "亮銀龍";
export const MAX_FANMADE_TEXT_ITEMS = 50;

export type FanmadeTextItem = { ip: string; title: string; craft: string };

const IP_HEADING = /^(?:IP|作品|主題|主题)\s*[:：]\s*(.+)$/i;
const SEPARATOR = /[|｜\t]/;

/**
 * Parse fanmade text like the order-management import:
 * the first line is the IP, then one poster per line as「名稱｜工藝」.
 * Several crafts can share a line (「夜景｜亮銀龍、水波紋」).
 * A later「IP：名稱」line switches the IP for the lines below it.
 */
export function parseFanmadeText(
  text: string,
  defaultCraft = FANMADE_DEFAULT_CRAFT,
): {
  items: FanmadeTextItem[];
  error?: string;
} {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const items: FanmadeTextItem[] = [];
  let ip = "";
  for (const [index, line] of lines.entries()) {
    const heading = line.match(IP_HEADING);
    if (heading) {
      ip = heading[1].split(/[，,]/)[0].trim();
      continue;
    }
    if (index === 0 && !SEPARATOR.test(line)) {
      // 「蜘蛛人，全部 A3」 keeps only the IP before the first comma.
      ip = line.split(/[，,]/)[0].trim();
      continue;
    }
    if (!ip) return { items: [], error: "第一行請填寫 IP，例如「蜘蛛人」。" };
    const [title, craftText = "", ...extra] = line
      .split(SEPARATOR)
      .map((value) => value.trim());
    if (!title || extra.length)
      return {
        items: [],
        error: `第 ${index + 1} 行請填「商品名稱｜工藝」。`,
      };
    const crafts = craftText
      .split(/[、,，/／]/)
      .map((craft) => craft.trim())
      .filter(Boolean);
    for (const craft of crafts.length
      ? crafts
      : [defaultCraft.trim() || FANMADE_DEFAULT_CRAFT])
      items.push({ ip, title, craft });
  }
  if (!items.length)
    return {
      items: [],
      error: ip
        ? "請在 IP 下方每行輸入一件商品，例如「夜景｜亮銀龍」。"
        : "請輸入商品文字，第一行為 IP。",
    };
  if (items.length > MAX_FANMADE_TEXT_ITEMS)
    return {
      items: [],
      error: `每批最多 ${MAX_FANMADE_TEXT_ITEMS} 件，目前有 ${items.length} 件，請分批上架。`,
    };
  return { items };
}

/** Row problems shown under each preview card, like the preorder import. */
export function fanmadeTextRowErrors(item: FanmadeTextItem) {
  const errors: string[] = [];
  if (!item.ip.trim()) errors.push("請填寫 IP");
  else if (item.ip.trim().length > 200) errors.push("IP 最多 200 字");
  if (!item.title.trim()) errors.push("請填寫商品名稱");
  else if (item.title.trim().length > 200) errors.push("商品名稱最多 200 字");
  if (!item.craft.trim()) errors.push("請填寫工藝");
  else if (item.craft.trim().length > 100) errors.push("工藝最多 100 字");
  if (
    [...`🎨 ${item.ip.trim()}／${item.title.trim()}｜${item.craft.trim()}`]
      .length > 300
  )
    errors.push("IP、商品名稱及工藝合計最多 300 字");
  return errors;
}

export function fanmadeTextRowKey(item: FanmadeTextItem) {
  return [item.ip, item.title, item.craft]
    .map((value) => value.trim().toLocaleLowerCase("zh-TW"))
    .join("\u0000");
}
