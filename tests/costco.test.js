import assert from "node:assert/strict";
import { test } from "node:test";
import { apiDate, normalize, normalizeAll, receiptsFrom, receiptsRequest, windows } from "../extension/lib/costco.js";
import { answer, refund, sale } from "./synthetic.js";

test("windows cover every day once, across a daylight-saving change and a leap day", () => {
  const w = windows("2027-11-01", "2028-03-20");
  assert.equal(w[0][1], "2028-03-20");
  assert.equal(w.at(-1)[0], "2027-11-01");
  const days = w.reduce((n, [a, b]) => n + (Date.parse(b) - Date.parse(a)) / 864e5 + 1, 0);
  assert.equal(days, 141); // Nov 30 + Dec 31 + Jan 31 + Feb 29 + 20
  for (let i = 1; i < w.length; i++) assert.equal(Date.parse(w[i - 1][0]) - Date.parse(w[i][1]), 864e5);
});
test("a one-day range is one window", () => assert.deepEqual(windows("2026-01-05", "2026-01-05"), [["2026-01-05", "2026-01-05"]]));
test("dates go out as M/DD/YYYY", () => assert.equal(apiDate("2026-01-05"), "1/05/2026"));
test("the request never asks for the membership number", () => assert.doesNotMatch(receiptsRequest("2026-01-01", "2026-01-31").body, /member/i));

test("a sale keeps its local date, discount line, card and total", () => {
  const r = normalize(sale());
  assert.equal(r.date, "2026-01-05");
  assert.equal(r.total, 25.31);
  assert.equal(r.items[0].description, "EXAMPLE SOAP 6 CT");
  assert.equal(r.items[2].amount, -5);
  assert.deepEqual(r.payments, [{ method: "VISA", amount: 25.31, card_last4: "0042" }]);
  assert.equal(r.items_check, "ok");
});
test("a refund balances too", () => assert.equal(normalize(refund()).items_check, "ok"));
test("items that don't add up are flagged, not corrected", () => {
  const r = normalize({ ...sale(), total: 25.32 });
  assert.equal(r.items_check, "mismatch");
  assert.equal(r.total, 25.32);
});
test("fields we didn't ask for don't reach the file", () => assert.doesNotMatch(JSON.stringify(normalize({ ...sale(), membershipNumber: "999000111" })), /999000111/));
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
