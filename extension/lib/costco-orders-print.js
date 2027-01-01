// A Costco online order as its order page shows it, as rows for lib/pdf.js. What can still change after
// shipping (delivery days) is left out: the same order must always give the same file.
import { modules } from "./databar.js";

const text = (...parts) => parts.map((p) => String(p ?? "").trim()).filter(Boolean).join(" ");
const money = (n) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ",")}`;
const ymd = (s) => /^(\d{4})-(\d\d)-(\d\d)/.exec(s ?? "")?.slice(1);

const usDate = (s) => { const d = ymd(s); return d ? `${d[1]}/${d[2]}/${d[0]}` : ""; };

const wrapped = (s, x = 0, wrap = 0.48) => ({ x, text: s, wrap });
const pair = (left, right, bold = false) => ({ cells: [{ x: 0, text: left, bold }, { right: 1, text: right, bold }] });

const address = (a) => [text(a.firstName, a.lastName), text(a.line1), text(a.line2), text(a.line3), a.city ? `${text(a.city)}, ${text(a.state)}` : "", text(a.postalCode)].filter(Boolean);
const contact = (a) => [text(a.phoneNumber), text(a.emailAddress)].filter(Boolean);

/** Two lists side by side, each under its own heading. */
function columns([leftHead, left], [rightHead, right]) {
  const rows = [{ cells: [{ x: 0, text: leftHead, bold: true }, { x: 0.52, text: rightHead, bold: true }] }];
  for (let i = 0; i < Math.max(left.length, right.length); i++) rows.push({ cells: [wrapped(left[i] ?? ""), wrapped(right[i] ?? "", 0.52)] });
  return [...rows, { gap: 8 }];
}

function parcels(item) {
  return (item.shipment ?? []).flatMap((s) => [
    ...(s.shippedDate ? [{ cells: [{ x: 0.04, text: text("Shipped on", usDate(s.shippedDate), s.carrierName && `with ${text(s.carrierName)}`) }] }] : []),
    ...(text(s.trackingNumber) ? [{ cells: [{ x: 0.04, text: "Tracking" }, { x: 0.22, text: text(s.trackingNumber) }] }] : []),
  ]);
}

export function orderRows(raw, barcode) {
  const paid = (raw.orderPayment ?? []).filter((p) => text(p.paymentType) !== "Coupon");
  const extra = [["Retail Delivery Fee", raw.retailDeliveryFee], ["Grocery Surcharge", raw.grocerySurcharge], ["Frozen Surcharge", raw.frozenSurchargeFee],
    ["Non-Member Surcharge", raw.nonMemberSurchargeAmount], ["Shop Card", raw.shopCardAppliedAmount], ["Digital Shop Card", raw.walletShopCardAppliedAmount]].filter(([, v]) => v);
  const payment = paid.flatMap((p) => [text(p.paymentType), ...(/\d{4}$/.test(text(p.cardNumber)) ? [`Ending in ${text(p.cardNumber).slice(-4)}`] : [])]);
  const places = raw.shipToAddress ?? [];
  return [
    { center: "COSTCO WHOLESALE", bold: true, size: 15 },
    { center: "Order Details", bold: true },
    { gap: 6 },
    { cells: [{ x: 0, text: "Order Number" }, { x: 0.27, text: text(raw.orderNumber), bold: true }, { x: 0.58, text: "Order Date" }, { right: 1, text: usDate(raw.orderPlacedDate), bold: true }] },
    { rule: true },
    ...places.flatMap((p, i) => columns(["Shipping Address", address(p)], i ? ["", []] : ["Billing Address", address(raw)])),
    ...columns(["Contact Information", places[0] ? contact(places[0]) : contact(raw)], ["Payment Method", payment]),
    { cells: [{ x: 0, text: "Membership Number", bold: true }, { x: 0.52, text: text(raw.membershipNumber) }] },
    { rule: true },
    ...places.flatMap((p) => (p.orderLineItems ?? []).flatMap((i) => [
      { cells: [{ ...wrapped(text(i.itemDescription), 0, 0.75), bold: true }, { right: 1, text: money(i.merchandiseTotalAmount), bold: true }] },
      { cells: [{ x: 0.04, text: `Item ${text(i.itemNumber)}` }, { x: 0.36, text: `Quantity ${i.quantity}` }, { x: 0.62, text: `${money(i.price ?? 0)} each` }] },
      ...parcels(i), { gap: 6 },
    ])),
    { rule: true },
    pair("Subtotal", money(raw.merchandiseTotal)),
    ...(raw.discountAmount ? [pair("Discount on Order", money(-raw.discountAmount))] : []),
    pair("Shipping", money(raw.shippingAndHandling ?? 0)),
    ...extra.map(([name, v]) => pair(name, money(v))),
    pair("Tax", money(raw.uSTaxTotal1 ?? 0)),
    pair("Total", money(raw.orderTotal), true),
    { rule: true },
    { center: "Use this barcode for in-warehouse returns." },
    { gap: 4 }, { bars: modules(barcode.text) }, { center: barcode.text },
  ];
}
