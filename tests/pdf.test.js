import assert from "node:assert/strict";
import { test } from "node:test";
import { modules } from "../extension/lib/code128.js";
import { normalize } from "../extension/lib/costco.js";
import { receiptPdf } from "../extension/lib/pdf.js";
import { sale } from "./synthetic.js";

// Expected patterns come from the python-barcode library, not from this code.
const KNOWN = {
  "00000000000000000001": "1101001110011011001100110110011001101100110011011001100110110011001101100110011011001100110110011001101100110011001101100101100111001100011101011",
  "211234567890123456789": "11010011100110111001001011001110010001011000111000101101100001010011011110110101100111001000101100011100010110110000101001011110111011100101100100111001101100011101011",
};
for (const [digits, bars] of Object.entries(KNOWN)) {
  test(`Code 128 for ${digits.length} digits`, () => assert.equal(modules(digits), bars));
}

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
