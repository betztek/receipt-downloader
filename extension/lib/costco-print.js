// The lines of a Costco receipt as its own page shows them (docs/recon/costco.md), as rows for lib/pdf.js.
// A few lines are fixed text there ("CHIP read", "P7") and refunds can say PURCHASE: copied as shown.

import { modules } from "./itf.js";

const text = (v) => String(v ?? "").trim();
/** Costco puts the minus sign behind: 2.50- */
const money = (n) => `${Math.abs(n).toFixed(2)}${n < 0 ? "-" : ""}`;
const last4 = (t) => text(t?.displayAccountNumber).slice(-4);
const count = (n) => `${Math.abs(n)}${n < 0 ? "-" : ""}`;

function header(raw) {
  return [
    { center: "COSTCO WHOLESALE", bold: true, size: 15 }, // the page has the logo here
    { center: `${text(raw.warehouseName)} #${text(raw.warehouseNumber)}`, bold: true },
    { center: text(raw.warehouseAddress1) },
    { center: `${text(raw.warehouseCity)}, ${text(raw.warehouseState)} ${text(raw.warehousePostalCode)}` },
  ];
}

function gas(raw, barcodeNumber) {
  const items = raw.itemArray, tenders = raw.tenderArray, [paid] = tenders;
  const [y, m, d] = raw.transactionDateTime.slice(0, 10).split("-");
  const pair = (left, right) => ({ cells: [{ x: 0, text: left }, { right: 1, text: right }] });
  return [
    ...header(raw), { gap: 8 },
    pair("Member", text(raw.membershipNumber)),
    pair("Invoice#", text(raw.invoiceNumber)),
    pair("Date:", `${m}/${d}/${y.slice(2)}`),
    pair("Time:", raw.transactionDateTime.slice(11, 16)),
    pair("Auth#", text(paid?.tenderAuthorizationCode)),
    { gap: 8 },
    ...tenders.map((t) => pair(text(t.tenderTypeName), `************${last4(t)}`)),
    { gap: 8 },
    { cells: [{ x: 0, text: "Pump", bold: true }, { middle: 0.5, text: "Gallons", bold: true }, { right: 1, text: "Price", bold: true }] },
    ...items.map((i) => ({ cells: [{ x: 0, text: text(raw.registerNumber) }, { middle: 0.5, text: text(i.fuelUnitQuantity) }, { right: 1, text: `$${text(i.itemUnitPriceAmount)}` }] })),
    { gap: 8 },
    { cells: [{ x: 0, text: "Product", bold: true }, { right: 1, text: "Amount", bold: true }] },
    ...items.map((i) => pair(text(i.fuelGradeDescription), `$${money(i.amount)}`)),
    { cells: [{ x: 0, text: "Total Sale", bold: true }, { right: 1, text: `$${money(raw.total)}`, bold: true }] },
    { gap: 8 },
    { center: `Sale - ${text(paid?.tenderEntryMethodDescription)}` },
    { center: "Approved" },
    { center: `TranID# ${text(paid?.tenderAcctTxnNumber)}` },
    { gap: 8 },
    { center: "Thank you for your purchase of Kirkland Signature Fuel." },
    { center: "Visit Costco.com" },
    { center: "Search: Fuel" },
    { gap: 8 },
    { center: barcodeNumber, size: 7 }, // not on Costco's page; kept so the receipt can be found again
  ];
}

function warehouse(raw, barcode) {
  const [y, m, d] = raw.transactionDateTime.slice(0, 10).split("-");
  const time = raw.transactionDateTime.slice(11, 16);
  const day = `${m}/${d}/${y}`;
  const where = [raw.warehouseNumber, raw.registerNumber, raw.transactionNumber, raw.operatorNumber].map(text);
  const stamp = { cells: [day, time, ...where].map((s, i) => ({ x: [0, 0.24, 0.42, 0.56, 0.7, 0.86][i], text: s })) };
  const line = (left, right, more = {}) => ({ cells: [{ x: 0.3, text: left, ...more }, { right: 1, text: right, ...more }] });
  const wide = (left, right) => ({ cells: [{ x: 0, text: left }, { right: 1, text: right }] });

  const items = (raw.itemArray ?? []).flatMap((i) => [
    ...(i.unit > 1 ? [{ cells: [{ x: 0.04, text: `${i.unit} @ ${Number(i.itemUnitPriceAmount).toFixed(2)}` }] }] : []),
    { cells: [{ x: 0, text: text(i.itemIdentifier) }, { right: 0.26, text: text(i.itemNumber) },
      { x: 0.3, text: text(i.itemDescription01), wrap: 0.5 }, { right: 1, text: `${money(i.amount)} ${text(i.taxFlag)}`.trim() }] },
  ]);

  const tenders = raw.tenderArray ?? [];
  const returned = (t) => /^RTC/.test(text(t.tenderDescription)); // "return to card"
  const paid = tenders.map((t) => [t, [text(t.tenderDescription) || text(t.tenderTypeName), money(t.amountTender)]]);
  const change = tenders.filter((t) => /^cash$/i.test(text(t.tenderDescription)) && t.amountTender < 0).reduce((s, t) => s + t.amountTender, 0);
  const changeLine = ["Change", change ? money(change) : "0"];
  const isRefund = raw.transactionType === "Refund";
  const payments = isRefund
    ? [{ rule: true }, ...paid.map(([, p]) => line(...p)), line(...changeLine)]
    : [...paid.filter(([t]) => !returned(t)).map(([, p]) => wide(...p)), wide(...changeLine), { rule: true }];

  const taxes = ["a", "b", "c", "d"].filter((k) => raw.subTaxes?.[`${k}TaxLegend`])
    .map((k) => line(`(${k.toUpperCase()})  ${raw.subTaxes[`${k}TaxLegend`]}`, money(raw.subTaxes[`${k}TaxAmount`] ?? 0)));
  const hour = Number(time.slice(0, 2)) % 12 || 12;

  return [
    ...header(raw), { gap: 4 }, ...(barcode ? [{ bars: modules(barcode.text) }] : []), { center: text(raw.transactionBarcode) }, { gap: 8 },
    { cells: [{ x: 0, text: `Member ${text(raw.membershipNumber)}` }] },
    ...items,
    line("SUBTOTAL", money(raw.subTotal)),
    line("TAX", money(raw.taxes ?? 0)),
    { cells: [{ right: 0.26, text: "****", bold: true }, { x: 0.3, text: "TOTAL", bold: true }, { right: 1, text: money(raw.total), bold: true }] },
    { rule: true },
    { cells: [{ x: 0, text: `XXXXXXXXXXXXX${last4(tenders[0])}` }, { right: 1, text: "CHIP read" }] },
    { cells: [{ x: 0, text: `APPROVED - ${isRefund ? "REFUND" : "PURCHASE"}` }] },
    { cells: [{ x: 0, text: `AMOUNT: $${money(raw.total)}` }] },
    stamp,
    ...payments,
    ...taxes,
    line("TOTAL TAX", money(raw.taxes ?? 0)),
    { cells: [{ x: 0, text: `TOTAL NUMBER OF ITEMS SOLD = ${raw.totalItemCount}` }] },
    ...(raw.instantSavings ? [wide("INSTANT SAVINGS", `$${money(raw.instantSavings)}`)] : []),
    stamp,
    { rule: true },
    { center: "Thank You!", bold: true },
    { center: "Please Come Again", bold: true },
    { center: ["Whse", "Trm", "Trn", "OPT"].map((k, i) => `${k}: ${where[i]}`).join("   ") },
    { center: `Items Sold: ${count(raw.totalItemCount)}` },
    { center: `P7   ${day}   ${String(hour).padStart(2, "0")}${time.slice(2)}` },
  ];
}

export const printRows = (raw, barcode, isGas) => (isGas ? gas(raw, text(raw.transactionBarcode)) : warehouse(raw, barcode));
