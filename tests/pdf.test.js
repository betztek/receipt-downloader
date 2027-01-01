import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../extension/lib/costco.js";
import { modules } from "../extension/lib/itf.js";
import { receiptPdf } from "../extension/lib/pdf.js";
import { gas, rebate, refund, sale } from "./synthetic.js";

// Expected patterns come from bwip-js, the library Costco's page uses, not from this code,
// with its wide bars and spaces (2 modules) set to the 3 measured on that page.
const KNOWN = {
  "000000000000000000000001": "101010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010101110001110001010001011101110100011101",
  "021031300501012601050042": "101010100011101110100011101010001000111011100011101010100011101110100010001010001011100011101010001011101110100010001011101110100010111000100010111010001011101110100010001011100011101010101110001110001010100011101011100011101",
};
for (const [digits, bars] of Object.entries(KNOWN)) {
  test(`Interleaved 2 of 5 for ${digits}`, () => assert.equal(modules(digits), bars));
}
test("an odd number of digits or a letter is an error, not a wrong barcode", () => {
  assert.throws(() => modules("123"));
  assert.throws(() => modules("12A4"));
});

const latin1 = (bytes) => Buffer.from(bytes).toString("latin1");
/** The texts of a PDF in order, without the footer. */
const texts = (raw) => [...latin1(receiptPdf(normalize(raw))).matchAll(/\((.*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, "$1")).filter((s) => !s.startsWith("Copy made"));

// Expected lines: the order, wording and signs Costco's page uses (docs/recon/costco.md), with made-up values.
test("a warehouse receipt reads like Costco's page", () => {
  assert.deepEqual(texts(sale()), ["COSTCO WHOLESALE", "EXAMPLE TOWN #999", "1 EXAMPLE RD", "EXAMPLE TOWN, ZZ 00000", "00000000000000000000001",
    "Member 999000111222", "E", "1000001", "EXAMPLE SOAP", "9.99 Y", "2 @ 10.00", "E", "1000002", "EXAMPLE NUTS", "20.00 N",
    "E", "1000003", "/ 1000002", "5.00- N", "SUBTOTAL", "24.99", "TAX", "0.32", "****", "TOTAL", "25.31",
    "XXXXXXXXXXXXX0042", "CHIP read", "APPROVED - PURCHASE", "AMOUNT: $25.31", "01/05/2026", "23:30", "999", "12", "34", "56",
    "VISA", "25.31", "Change", "0", "(A)  A", "0.32", "TOTAL TAX", "0.32", "TOTAL NUMBER OF ITEMS SOLD = 3", "INSTANT SAVINGS", "$5.00",
    "01/05/2026", "23:30", "999", "12", "34", "56", "Thank You!", "Please Come Again", "Whse: 999   Trm: 12   Trn: 34   OPT: 56",
    "Items Sold: 3", "P7   01/05/2026   11:30"]);
});
test("a refund has its minus signs behind and its return line below", () => {
  const t = texts({ ...refund(), transactionType: "Refund" }).join("|");
  assert.match(t, /9\.99- N\|SUBTOTAL\|9\.99-/);
  assert.match(t, /APPROVED - REFUND\|AMOUNT: \$9\.99-/);
  assert.match(t, /RTC Whse Purchase\|9\.99-\|Change\|0\|/);
  assert.match(t, /ITEMS SOLD = -1.*Items Sold: 1-/);
});
test("a rebate paid in cash shows as change", () => assert.match(texts(rebate()).join("|"), /CITI Rebate\|50\.00\|Cash\|50\.00-\|Change\|50\.00-/));
test("a gas receipt has its own layout and no barcode", () => {
  assert.doesNotMatch(latin1(receiptPdf(normalize(gas()))), / re /);
  const t = texts(gas()).join("|");
  assert.match(t, /Invoice#\|7777\|Date:\|01\/05\/26\|Time:\|23:30\|Auth#\|00000Z\|VI Acct #\|\*{12}0042/);
  assert.match(t, /Pump\|Gallons\|Price\|12\|8\.5\|\$2\.999\|Product\|Amount\|Regular\|\$25\.50\|Total Sale\|\$25\.50\|Sale - Contactless\|Approved\|TranID# 800000007777/);
});
test("midnight and noon print as 12", () => {
  assert.equal(texts({ ...sale(), transactionDateTime: "2026-01-05T00:05:00" }).at(-1), "P7   01/05/2026   12:05");
  assert.equal(texts({ ...sale(), transactionDateTime: "2026-01-05T12:05:00" }).at(-1), "P7   01/05/2026   12:05");
});
const withItems = (n, description) => {
  const raw = sale();
  raw.itemArray = Array.from({ length: n }, (_, i) => ({ ...raw.itemArray[0], itemDescription01: description(i) }));
  return raw;
};
test("brackets, backslashes and odd characters can't break the PDF", () => {
  assert.ok(latin1(receiptPdf(normalize(withItems(1, () => "A (B\\ CAFÉ 日")))).includes("A \\(B\\\\ CAF\xc9 ?"));
});
test("a long receipt runs onto more pages and keeps every item", () => {
  const raw = withItems(150, (i) => `ITEM ${i}.`);
  assert.ok(latin1(receiptPdf(normalize(raw))).match(/\/Type \/Page\b/g).length >= 3);
  const t = new Set(texts(raw));
  for (let i = 0; i < 150; i++) assert.ok(t.has(`ITEM ${i}.`));
});
test("the same receipt always gives the same PDF", () => assert.deepEqual(receiptPdf(normalize(sale())), receiptPdf(normalize(sale()))));
test("only the last 4 digits of a card are printed, whatever Costco sends", () => {
  for (const raw of [sale(), gas()]) {
    raw.tenderArray[0].displayAccountNumber = "9999999999990042";
    assert.doesNotMatch(texts(raw).join("|"), /99990042/);
  }
});
test("gas with a second item and payment prints both", () => {
  const raw = gas();
  raw.itemArray.push({ ...raw.itemArray[0], fuelGradeDescription: "Premium" });
  raw.tenderArray.push({ ...raw.tenderArray[0], tenderTypeName: "Shop Card" });
  const t = texts(raw).join("|");
  assert.match(t, /Regular.*Premium/);
  assert.match(t, /VI Acct #.*Shop Card/);
});
test("a warehouse receipt whose number can't be a barcode keeps the warehouse layout", () => {
  assert.ok(texts({ ...sale(), transactionBarcode: "ABC" }).includes("TOTAL TAX"));
});
