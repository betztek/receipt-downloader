import assert from "node:assert/strict";
import { test } from "node:test";
import { apiDate, normalize, normalizeAll, receiptsFrom, receiptsRequest, windows } from "../extension/lib/costco.js";
import { fileBody } from "../extension/lib/output.js";
import { answer, gas, rebate, refund, sale } from "./synthetic.js";

test("windows join on a shared day, never longer than 90 days, across a leap day", () => {
  const w = windows("2027-11-01", "2028-03-20");
  assert.equal(w[0][1], "2028-03-20");
  assert.equal(w.at(-1)[0], "2027-11-01");
  for (const [a, b] of w) assert.ok((Date.parse(b) - Date.parse(a)) / 864e5 + 1 <= 90);
  for (let i = 1; i < w.length; i++) assert.equal(w[i][1], w[i - 1][0]);
});
test("a From date after today is an error, not a check that found nothing", () => {
  assert.throws(() => windows("2026-01-06", "2026-01-05"), /after today/);
  assert.throws(() => windows("", "2026-01-05"));
});
test("a one-day range is one window", () => assert.deepEqual(windows("2026-01-05", "2026-01-05"), [["2026-01-05", "2026-01-05"]]));
test("dates go out as M/DD/YYYY", () => assert.equal(apiDate("2026-01-05"), "1/05/2026"));

test("a sale keeps its local date, discount line, card and total", () => {
  const r = normalize(sale());
  assert.equal(r.date, "2026-01-05");
  assert.equal(r.total, 25.31);
  assert.equal(r.items[0].description, "EXAMPLE SOAP 6 CT");
  assert.equal(r.items[2].amount, -5);
  assert.deepEqual(r.payments, [{ method: "VISA", amount: 25.31, card_last4: "0042" }]);
  assert.equal(r.items_check, "ok");
});
test("only gas has fuel: Costco sends a quantity of 10 on everything else", () => {
  assert.equal(normalize(sale()).items[0].fuel, undefined);
  assert.deepEqual(normalize(gas()).items[0].fuel, { quantity: 8.5, unit: "GAL", grade: "Regular" });
  assert.equal(normalize(gas()).payments[0].method, "VI Acct #");
});
test("a discount names the item it belongs to; a deposit with the same slash is not a discount", () => {
  const raw = sale();
  raw.itemArray.push({ ...raw.itemArray[0], itemDescription01: "BOTTLE DEPST EE/1000002", itemDescription02: null, amount: 3 });
  const { items } = normalize(raw);
  assert.deepEqual(items.map((i) => i.discount_for), [undefined, undefined, "1000002", undefined]);
});
test("the barcode is the number with a 0 in front; none on gas", () => {
  assert.deepEqual(normalize(sale()).barcode, { type: "interleaved2of5", text: "000000000000000000000001" });
  assert.equal(normalize(gas()).barcode, null);
});
test("a receipt without items or total is still a receipt", () => {
  const r = normalize(rebate());
  assert.equal(r.total, 0);
  assert.equal(r.items_check, "na");
});
test("a total without any items is an error, not an empty receipt", () => {
  assert.throws(() => normalize({ ...sale(), itemArray: [] }), /items/);
  assert.throws(() => normalize({ ...sale(), itemArray: null }), /items/);
});
test("a refund balances too", () => assert.equal(normalize(refund()).items_check, "ok"));
test("items that don't add up are flagged, not corrected", () => {
  const r = normalize({ ...sale(), total: 25.32 });
  assert.equal(r.items_check, "mismatch");
  assert.equal(r.total, 25.32);
});
test("the membership number is on the PDF but never in the JSON file", () => {
  const r = normalize(sale());
  assert.doesNotMatch(fileBody(r), /999000111222/);
  assert.match(JSON.stringify(r.print), /Member 999000111222/);
});
for (const [name, change] of [["id", { transactionBarcode: null }], ["date", { transactionDateTime: "" }], ["total", { total: null }]]) {
  test(`a receipt without ${name} is an error`, () => assert.throws(() => normalize({ ...sale(), ...change })));
}
test("an unexpected answer is an error, not an empty list", () => {
  assert.throws(() => receiptsFrom({ data: {} }), /changed/);
  assert.throws(() => receiptsFrom({ errors: [{ message: "nope" }], data: null }), /nope/);
  assert.deepEqual(receiptsFrom(answer()), []);
});
test("one unreadable receipt is reported with its date and doesn't hide the others", () => {
  const r = normalizeAll([sale(), { ...refund(), total: null }]);
  assert.equal(r.receipts.length, 1);
  assert.equal(r.unreadable.length, 1);
  assert.match(r.unreadable[0], /2026-01-05.*total/);
});
