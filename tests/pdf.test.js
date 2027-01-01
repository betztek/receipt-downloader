import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../extension/lib/costco.js";
import { modules } from "../extension/lib/itf.js";
import { receiptPdf } from "../extension/lib/pdf.js";
import { gas, sale } from "./synthetic.js";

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
test("the PDF shows the items, total, card and receipt number", () => {
  const pdf = latin1(receiptPdf(normalize(sale())));
  for (const s of ["EXAMPLE SOAP 6 CT", "25.31", "0042", "2026-01-05 23:30", sale().transactionBarcode]) assert.ok(pdf.includes(s), s);
});
test("brackets, backslashes and odd characters can't break the PDF", () => {
  const r = normalize(sale());
  r.items[0].description = "A (B\\ CAFÉ 日";
  assert.ok(latin1(receiptPdf(r)).includes("A \\(B\\\\ CAF\xc9 ?"));
});
test("a long receipt runs onto more pages and keeps every item", () => {
  const r = normalize(sale());
  r.items = Array.from({ length: 150 }, (_, i) => ({ ...r.items[0], description: `ITEM ${i}.` }));
  const pdf = latin1(receiptPdf(r));
  assert.ok(pdf.match(/\/Type \/Page\b/g).length >= 3);
  for (let i = 0; i < 150; i++) assert.ok(pdf.includes(`ITEM ${i}.`));
});
test("the same receipt always gives the same PDF", () => assert.deepEqual(receiptPdf(normalize(sale())), receiptPdf(normalize(sale()))));
test("a gas receipt prints without a barcode, like Costco's, but with its number", () => {
  const pdf = latin1(receiptPdf(normalize(gas())));
  assert.doesNotMatch(pdf, / re /);
  assert.ok(pdf.includes(gas().transactionBarcode));
  assert.ok(pdf.includes("8.5 GAL Regular"));
});
