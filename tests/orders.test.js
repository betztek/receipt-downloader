import assert from "node:assert/strict";
import { test } from "node:test";
import { allOrders, detailsFrom, listed, normalizeOrder, ordersFrom, ordersRequest } from "../extension/lib/costco-orders.js";
import { modules, returnCode } from "../extension/lib/databar.js";
import { fileBody } from "../extension/lib/output.js";
import { receiptPdf } from "../extension/lib/pdf.js";
import { order, orderAnswer, orderPage } from "./synthetic.js";

// Expected patterns come from bwip-js, the library Costco's page uses, not from this code.
const KNOWN = {
  "000000000000000001": "01000111101010000010111111110000101010000010000011011101001100011110101111110000111001101111110111010010100110001111100011111100001010000110011100010101111110111100101011111111001110011101111110110101",
  "000000009876543210": "01001100001000110110111111110000101010000010000011011101001100011110101111110000111001101111110111010010100111000111100011111100001010011101111100110100001011011000001011111111001110011101100000110101",
  "123456789012345678": "01000101110110000010111111110000101010000010000011011101000011011110101111110000111000001111001101010110111000100011100011111100001010111110100011000111000111010000101011111111001110100001011000111101",
};
for (const [number, bars] of Object.entries(KNOWN)) test(`return barcode for ${number}`, () => assert.equal(modules(`(98)21${number}`), bars));
test("the return code is the order number padded to 18 digits", () => {
  assert.equal(returnCode("9000000001"), "(98)21000000009000000001");
  for (const bad of ["", "12A", "1234567890123456789"]) assert.throws(() => returnCode(bad));
});

const sum = (r) => Math.round((r.items.reduce((s, i) => s + i.amount, 0) + r.tax) * 100) / 100;
test("an order's lines and tax add up to its total, with discounts and shipping as lines", () => {
  const r = normalizeOrder(order());
  assert.deepEqual([r.id, r.date, r.total, r.tax, r.subtotal, r.fulfilment, r.items_check], ["9000000001", "2026-01-05", 64, 4, 60, "shipped", "ok"]);
  assert.deepEqual(r.items.map((i) => [i.sku, i.description, i.quantity, i.amount, i.discount_for]), [
    ["2001", "Example Lamp", 2, 30, undefined], ["2002", "Example Chair", 1, 40, undefined],
    ["", "Discount", 1, -10, "2002"], ["", "Discount on order", 1, -5, undefined], ["", "Shipping and handling", 1, 5, undefined],
  ]);
  assert.equal(sum(r), 64);
});
test("a coupon is not a payment, and its code is never kept", () => {
  const r = normalizeOrder(order());
  assert.deepEqual(r.payments, [{ method: "Visa", amount: 64, card_last4: "0042" }]);
  assert.doesNotMatch(JSON.stringify(r), /55022002|77777/);
});
test("coupons that don't explain the discount become one line for the order", () => {
  const r = normalizeOrder({ ...order(), discountAmount: 20, orderTotal: 59 });
  assert.deepEqual(r.items.filter((i) => i.amount < 0).map((i) => [i.amount, i.discount_for]), [[-20, undefined]]);
  assert.equal(r.items_check, "ok");
});
test("a coupon code that fits two items is not guessed", () => {
  const o = order();
  o.shipToAddress[0].orderLineItems[0].itemNumber = "22002"; // the code 55022002 ends in both
  assert.equal(normalizeOrder(o).items.find((i) => i.amount === -10).discount_for, undefined);
});
test("the address is where it goes, not the billing address", () => {
  const r = normalizeOrder(order());
  assert.deepEqual(r.ship_to, [{ name: "Ship Receiver", address: "2 SHIPPING ST, APT 3, OTHERVILLE, ZZ 00000-0002" }]);
  assert.doesNotMatch(fileBody(r), /BILLING|example\.com|999000111222|5550/);
});
test("an order sent to a warehouse is a pickup there", () => {
  const o = order();
  Object.assign(o.shipToAddress[0], { firstName: "Warehouse #:", lastName: "999", line2: " ", line3: "x" });
  const r = normalizeOrder(o);
  assert.equal(r.fulfilment, "pickup");
  assert.deepEqual(r.ship_to, [{ name: "", address: "2 SHIPPING ST, OTHERVILLE, ZZ 00000-0002" }]);
  assert.equal(r.location, "Warehouse 999");
});
test("only electronic delivery is digital, with no address", () => {
  const o = order();
  for (const i of o.shipToAddress[0].orderLineItems) i.orderedShipMethodDescription = "Electronic Delivery";
  assert.deepEqual([normalizeOrder(o).fulfilment, normalizeOrder(o).ship_to], ["digital", []]);
  o.shipToAddress[0].orderLineItems[0].orderedShipMethodDescription = "Standard";
  assert.equal(normalizeOrder(o).fulfilment, "shipped");
});
test("delivery news doesn't change the file", () => {
  const later = order();
  later.status = "Shipped";
  later.shipToAddress[0].orderLineItems[0].shipment[0].deliveredDate = "2026-01-09T10:00:00";
  assert.equal(fileBody(normalizeOrder(later)), fileBody(normalizeOrder(order())));
  assert.deepEqual(receiptPdf(normalizeOrder(later)), receiptPdf(normalizeOrder(order())));
});
test("a shop card that Costco leaves out of the payments is added from its own field", () => {
  const o = { ...order(), shopCardAppliedAmount: 14 };
  o.orderPayment[0].totalCharged = 50;
  assert.deepEqual(normalizeOrder(o).payments.map((p) => [p.method, p.amount]), [["Visa", 50], ["Shop Card", 14]]);
  o.orderPayment[0].totalCharged = 64; // adds up without it: nothing to add
  assert.equal(normalizeOrder(o).payments.length, 1);
});
test("an order without number, date, total or items is an error", () => {
  for (const change of [{ orderNumber: "" }, { orderPlacedDate: null }, { orderTotal: null }, { shipToAddress: [] }, { shipToAddress: null }]) {
    assert.throws(() => normalizeOrder({ ...order(), ...change }), undefined, JSON.stringify(change));
  }
});

test("the list gives number, date and total, and says when an order isn't final yet", () => {
  const { orders, total } = ordersFrom(orderPage([order(), { ...order(), orderNumber: "9000000002", status: "Processing" }]));
  assert.equal(total, 2);
  const [a, b] = orders.map(listed);
  assert.deepEqual([a.id, a.date, a.total, a.location, a.waiting], ["9000000001", "2026-01-05", 64, "Online", ""]);
  assert.equal(b.waiting, "Processing");
});
test("one line that hasn't shipped makes the order wait", () => {
  const [raw] = ordersFrom(orderPage([order()])).orders;
  raw.orderLineItems.push({ status: "Backordered" });
  assert.equal(listed(raw).waiting, "Backordered");
});
test("an answer of another shape is an error, not an empty list", () => {
  for (const bad of [{}, { data: {} }, { data: { getOnlineOrders: [] } }, { data: { getOnlineOrders: [{}] } }, { data: { getOnlineOrders: [{ bcOrders: null, totalNumberOfRecords: 3 }] } }, { errors: [{ message: "no" }] }]) assert.throws(() => ordersFrom(bad));
  assert.throws(() => detailsFrom(orderAnswer(null), "9000000001"));
  assert.throws(() => detailsFrom(orderAnswer(order()), "9000000002"), /another order/);
  assert.equal(detailsFrom(orderAnswer([order()]), "9000000001").orderNumber, "9000000001");
});
test("dates go out the way Costco's page sends them", () => {
  const { variables } = JSON.parse(ordersRequest("2026-08-01", "2027-01-31", 2).body);
  assert.deepEqual([variables.startDate, variables.endDate, variables.pageNumber], ["2026-8-01", "2027-1-31", 2]);
});

const numbered = (n) => Array.from({ length: n }, (_, i) => ({ ...order(), orderNumber: String(9000000001 + i) }));
/** A store that sends pages of 10 from `list`. */
const pages = (list) => async (page) => orderPage(list.slice((page - 1) * 10, page * 10), { page, total: list.length });
test("every page is read", async () => {
  const { found, unreadable } = await allOrders(pages(numbered(23)));
  assert.equal(new Set(found.map((o) => o.id)).size, 23);
  assert.deepEqual(unreadable, []);
});
test("a page that brings nothing new before the end is an error, not a shorter list", async () => {
  const first = numbered(14);
  let calls = 0;
  await assert.rejects(allOrders(async () => { calls++; return orderPage(first.slice(0, 10), { total: 14 }); }), /14 online orders/);
  assert.equal(calls, 2);
});
test("an unreadable order is named and doesn't hide the others", async () => {
  const list = numbered(12);
  list[3].orderTotal = null;
  const { found, unreadable } = await allOrders(pages(list));
  assert.equal(found.length, 11);
  assert.deepEqual(unreadable, ["2026-01-05: order 9000000004: Costco receipt: order total is not a number"]);
});
test("a period without orders is empty", async () => {
  for (const bcOrders of [[], null]) {
    const json = { data: { getOnlineOrders: [{ bcOrders, totalNumberOfRecords: 0 }] } };
    assert.deepEqual(await allOrders(async () => json), { found: [], unreadable: [] });
  }
});
test("a coupon is a coupon in any spelling", () => {
  const o = order();
  for (const p of o.orderPayment.slice(1)) p.paymentType = "COUPON";
  assert.deepEqual(normalizeOrder(o).payments.map((p) => p.method), ["Visa"]);
});

const latin1 = (b) => Buffer.from(b).toString("latin1");
test("the PDF has what Costco's order page has", () => {
  const pdf = latin1(receiptPdf(normalizeOrder(order())));
  const t = [...pdf.matchAll(/\((.*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
  for (const s of ["9000000001", "01/05/2026", "Ship Receiver", "2 SHIPPING ST", "OTHERVILLE, ZZ", "Bill Payer", "1 BILLING RD", "receiver@example.com", "999000111222",
    "Visa", "Ending in 0042", "$70.00", "-$15.00", "$5.00", "$4.00", "$64.00", "Example Lamp", "Item 2001", "Quantity 2", "$30.00", "TRACK0001", "(98)21000000009000000001"]) assert.ok(t.includes(s), s);
  assert.match(pdf, / re /);
});
