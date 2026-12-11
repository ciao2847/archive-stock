import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import {
  buildPaidProcurementExcel,
  type ProcurementImage,
} from "../src/lib/procurement-excel.ts";

const image: ProcurementImage = {
  base64:
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8d0AAAAASUVORK5CYII=",
  width: 1,
  height: 1,
};
const total = (
  productId: string | undefined,
  sku: string,
  name: string,
  paidQuantity = 3,
) => ({
  productId,
  sku,
  name,
  paidQuantity,
  quantity: paidQuantity + 2,
  customerCount: 2,
});

test("procurement Excel embeds matching product images and exports only paid quantities as numbers", async () => {
  const calls: string[] = [];
  const { buffer } = await buildPaidProcurementExcel(
    [
      total("one", "A000001", "=完整商品名稱"),
      total("two", "A000002", "未付款商品", 0),
      total(undefined, "A000003", "同圖款式", 2),
    ],
    [
      { dbId: "one", id: "A000001", thumbnail: "shared-thumb", image: "full" },
      { dbId: "two", id: "A000002", thumbnail: "unpaid-thumb" },
      { dbId: "three", id: "A000003", thumbnail: "shared-thumb" },
    ],
    async (url) => {
      calls.push(url);
      return image;
    },
  );
  assert.deepEqual(calls, ["shared-thumb"]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("採購統計")!;
  assert.equal(sheet.rowCount, 3);
  assert.equal(sheet.getCell("B2").value, "A000001");
  assert.equal(sheet.getCell("C2").value, "=完整商品名稱");
  assert.equal(sheet.getCell("C2").type, ExcelJS.ValueType.String);
  assert.equal(sheet.getCell("D2").value, 3);
  assert.equal(sheet.getCell("D3").value, 2);
  const drawings = sheet.getImages();
  assert.equal(drawings.length, 2);
  assert.equal(drawings[0].range.tl.nativeRow, 1);
  assert.equal(drawings[1].range.tl.nativeRow, 2);
  assert.equal(drawings[0].imageId, drawings[1].imageId);
  assert.ok(
    workbook.getImage(Number(drawings[0].imageId)).buffer!.byteLength > 0,
  );
});

test("image failures fall back to originals and never omit paid rows or mismatch reused SKUs", async () => {
  const calls: string[] = [];
  const { buffer, failedImageCount } = await buildPaidProcurementExcel(
    [
      total("one", "SKU1", "原圖替代"),
      total("missing-id", "SKU2", "商品已刪除"),
      total("three", "SKU3", "圖片失敗"),
    ],
    [
      {
        dbId: "one",
        id: "SKU1",
        thumbnail: "bad-thumbnail",
        image: "original",
      },
      { dbId: "other-id", id: "SKU2", image: "wrong-product" },
      { dbId: "three", id: "SKU3", image: "bad-original" },
    ],
    async (url) => {
      calls.push(url);
      if (url === "original") return image;
      throw new Error("unavailable");
    },
  );
  assert.ok(calls.includes("original"));
  assert.ok(!calls.includes("wrong-product"));
  assert.equal(failedImageCount, 1);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  assert.equal(sheet.rowCount, 4);
  assert.equal(sheet.getImages().length, 1);
  assert.equal(sheet.getCell("A3").value, "未提供圖片");
  assert.equal(sheet.getCell("A4").value, "圖片載入失敗");
  assert.equal(sheet.getCell("D3").value, 3);
  assert.equal(sheet.getCell("D4").value, 3);
});

test("image downloads are limited to four concurrent requests and empty exports remain valid", async () => {
  let active = 0,
    maximum = 0;
  const totals = Array.from({ length: 12 }, (_, index) =>
    total(String(index), String(index), "商品"),
  );
  await buildPaidProcurementExcel(
    totals,
    totals.map((row) => ({ dbId: row.productId, id: row.sku, image: row.sku })),
    async () => {
      maximum = Math.max(maximum, ++active);
      await new Promise((done) => setTimeout(done, 1));
      active--;
      return image;
    },
  );
  assert.equal(maximum, 4);
  const { buffer } = await buildPaidProcurementExcel([], [], async () => {
    throw new Error("should not load");
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  assert.equal(workbook.worksheets[0].rowCount, 1);
});
