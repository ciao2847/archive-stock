import ExcelJS from "exceljs";
import type { ClaimProductTotal } from "./claims";
import type { Product } from "./types";

export type ProcurementImage = {
  base64: string;
  width: number;
  height: number;
};
export type ProcurementCatalogProduct = Pick<
  Product,
  "dbId" | "id" | "image" | "thumbnail"
>;

// Excel does not support WebP drawings. Convert catalog images to small PNGs and
// embed the bytes so the exported pictures remain visible without a connection.
export async function loadProcurementImage(
  url: string,
): Promise<ProcurementImage> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("商品圖片讀取失敗");
  const objectUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight)
      throw new Error("商品圖片無法解碼");
    const scale = Math.min(
      1,
      240 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("無法準備商品圖片");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return {
      base64: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function buildPaidProcurementExcel(
  totals: ClaimProductTotal[],
  catalog: ProcurementCatalogProduct[],
  loadImage: (url: string) => Promise<ProcurementImage> = loadProcurementImage,
) {
  const products = totals.filter((product) => product.paidQuantity > 0);
  const byId = new Map(
    catalog
      .filter((product) => product.dbId)
      .map((product) => [product.dbId, product]),
  );
  const bySku = new Map(catalog.map((product) => [product.id, product]));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Archive Stock";
  const sheet = workbook.addWorksheet("採購統計", {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  sheet.columns = [
    { header: "商品圖片", key: "image", width: 17 },
    { header: "商品 ID", key: "sku", width: 18 },
    { header: "商品名稱", key: "name", width: 55 },
    { header: "已付款數量", key: "quantity", width: 16 },
    { header: "圖片連結", key: "imageLink", width: 18 },
  ];
  const header = sheet.getRow(1);
  header.height = 28;
  header.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF5285AE" },
    };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 12 };
    cell.alignment = { vertical: "middle" };
  });
  sheet.autoFilter = { from: "A1", to: `E${products.length + 1}` };
  sheet.pageSetup.printTitlesRow = "1:1";

  // Bound downloads and share requests for products using the same picture.
  const cache = new Map<string, Promise<ProcurementImage | null>>();
  const images: Array<{
    image: ProcurementImage | null;
    url?: string;
    missing: boolean;
  }> = new Array(products.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < products.length) {
      const index = nextIndex++;
      const product = products[index];
      const source = product.productId
        ? byId.get(product.productId)
        : bySku.get(product.sku);
      const urls = [
        ...new Set(
          [source?.thumbnail, source?.image].filter((url): url is string =>
            Boolean(url),
          ),
        ),
      ];
      let image: ProcurementImage | null = null;
      for (const url of urls) {
        if (!cache.has(url))
          cache.set(
            url,
            Promise.resolve()
              .then(() => loadImage(url))
              .catch(() => null),
          );
        image = await cache.get(url)!;
        if (image) break;
      }
      images[index] = {
        image,
        url: source?.image || source?.thumbnail,
        missing: urls.length === 0,
      };
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(4, products.length) }, worker),
  );
  const embedded = new Map<string, number>();
  let failedImageCount = 0;
  for (const [index, product] of products.entries()) {
    const { image, url, missing } = images[index];
    const row = sheet.addRow({
      image: image ? "" : missing ? "未提供圖片" : "圖片載入失敗",
      sku: product.sku,
      name: product.name,
      quantity: product.paidQuantity,
      imageLink: url ? { text: "查看原圖", hyperlink: url } : "",
    });
    row.height = Math.max(88, Math.ceil(product.name.length / 24) * 16);
    row.eachCell((cell) => {
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.font = { size: 11 };
    });
    row.getCell("quantity").numFmt = "0";
    if (url)
      row.getCell("imageLink").font = {
        color: { argb: "FF5285AE" },
        underline: true,
      };
    if (!image) {
      if (!missing) failedImageCount++;
      continue;
    }
    if (!embedded.has(image.base64))
      embedded.set(
        image.base64,
        workbook.addImage({ base64: image.base64, extension: "png" }),
      );
    const scale = Math.min(96 / image.width, 100 / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    sheet.addImage(embedded.get(image.base64)!, {
      tl: { col: 0.1, row: row.number - 1 + 0.06 },
      ext: { width, height },
      editAs: "oneCell",
    });
  }
  return {
    buffer: new Uint8Array(await workbook.xlsx.writeBuffer()).buffer,
    failedImageCount,
  };
}
