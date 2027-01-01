// Costco: requests and conversion to the common receipt format (docs/OUTPUT.md).
// Which parts of Costco's API are verified and which are assumed: docs/recon/costco.md.

import { printRows } from "./costco-print.js";

export const SITE = "https://www.costco.com/*";
export const ORDERS_PAGE = "https://www.costco.com/myaccount/#/app/4900eb1f-0c10-4bd9-99c3-c59e6c1ecebf/ordersandpurchases";

const API = "https://ecom-api.costco.com/ebusiness/order/v1/orders/graphql";
// Costco's own web app id, the same for every visitor.
const CLIENT_IDENTIFIER = "481b1aec-aa3b-454b-b81b-48187e28f205";

// Ask only for fields that end up in a file. The membership number is printed on the PDF, never put in the JSON.
const RECEIPTS_QUERY = `query receiptsWithCounts($startDate: String!, $endDate: String!, $documentType: String!, $documentSubType: String!) {
  receiptsWithCounts(startDate: $startDate, endDate: $endDate, documentType: $documentType, documentSubType: $documentSubType) {
    receipts {
      warehouseName warehouseNumber registerNumber transactionNumber operatorNumber
      warehouseAddress1 warehouseCity warehouseState warehousePostalCode
      documentType transactionType transactionDateTime transactionBarcode
      total subTotal taxes totalItemCount instantSavings membershipNumber invoiceNumber
      itemArray { itemNumber itemDescription01 itemDescription02 itemIdentifier unit amount taxFlag itemUnitPriceAmount fuelUnitQuantity fuelUomCode fuelGradeDescription }
      tenderArray { tenderTypeName tenderDescription amountTender displayAccountNumber tenderAuthorizationCode tenderAcctTxnNumber tenderEntryMethodDescription }
      subTaxes { aTaxLegend aTaxAmount bTaxLegend bTaxAmount cTaxLegend cTaxAmount dTaxLegend dTaxAmount }
    }
  }
}`;

const pad = (n) => String(n).padStart(2, "0");
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);

/**
 * Split [from, to] (YYYY-MM-DD, inclusive) into windows of at most 90 days, newest first. They share their edge day:
 * whether Costco counts the end date itself is unknown, and a receipt that comes twice is recognized by its number.
 */
export function windows(from, to) {
  const out = [];
  let end = utc(to);
  const floor = utc(from);
  if (!(floor <= end)) throw new Error("The From date is after today");
  for (;;) {
    const start = new Date(Math.max(floor.getTime(), end.getTime() - 89 * 864e5));
    out.push([iso(start), iso(end)]);
    if (start <= floor) return out;
    end = start;
  }
}

/** Costco wants M/DD/YYYY here. */
export function apiDate(day) {
  const d = utc(day);
  return `${d.getUTCMonth() + 1}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}`;
}

/** What `requestInPage` needs for a query. */
export const request = (query, variables) => ({ url: API, clientIdentifier: CLIENT_IDENTIFIER, body: JSON.stringify({ query: query.replace(/\s+/g, " "), variables }) });

export const receiptsRequest = (from, to) =>
  request(RECEIPTS_QUERY, { startDate: apiDate(from), endDate: apiDate(to), documentType: "all", documentSubType: "all" });

/**
 * Runs inside the Costco tab (chrome.scripting), so it can't use anything outside itself.
 * The sign-in token is read and used here and never returned to the extension.
 */
export async function requestInPage({ url, clientIdentifier, body }) {
  const token = localStorage.getItem("idToken");
  if (!token) return { error: "signed-out" };
  try {
    const { exp } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (exp * 1000 < Date.now() + 10000) return { error: "signed-out" };
  } catch {
    // no readable expiry time: let Costco decide
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      credentials: "omit",
      redirect: "error", // the sign-in goes to Costco's own address and nowhere else
      headers: {
        "content-type": "application/json-patch+json",
        "client-identifier": clientIdentifier,
        "costco-x-authorization": `Bearer ${token}`,
        "costco-x-wcs-clientid": localStorage.getItem("clientID") || "",
        "costco.env": "ecom",
        "costco.service": "restOrders",
      },
      body,
    });
    if (res.status === 401 || res.status === 403) return { error: "refused" };
    if (!res.ok) return { error: `Costco answered HTTP ${res.status}` };
    return { json: await res.json() };
  } catch {
    // Not the browser's own message: it could quote a header.
    return { error: "The request to Costco failed. Check the connection, reload the Costco tab and try again." };
  }
}

/** One query's part of an API answer. */
export function answerOf(json, name) {
  if (json?.errors?.length) throw new Error(`Costco refused the request: ${json.errors.map((e) => e.message).join("; ")}`);
  return json?.data?.[name];
}

/** Receipts in an API answer; throws when the answer isn't the expected shape (never "no receipts" by accident). */
export function receiptsFrom(json) {
  const list = answerOf(json, "receiptsWithCounts")?.receipts;
  if (!Array.isArray(list)) throw new Error("Costco's answer has changed: no receipt list in it");
  return list;
}

export function amount(value, field) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) throw new Error(`Costco receipt: ${field} is not a number`);
  return Math.round(n * 100) / 100;
}
const text = (...parts) => parts.map((p) => String(p ?? "").trim()).filter(Boolean).join(" ");
const cents = (n) => Math.round(n * 100);

/** "/1234567" or "/ 1234567" on a negative line: the item the discount belongs to. Deposits have a slash too, but are positive. */
const discountFor = (i) => (i.amount < 0 ? /^\/\s*(\d+)$/.exec(text(i.itemDescription01))?.[1] : undefined);

/** One Costco warehouse receipt -> common format. Throws on a missing id, date or amount. */
export function normalize(raw) {
  const id = text(raw.transactionBarcode);
  if (!id) throw new Error("Costco receipt without a barcode number");
  const date = String(raw.transactionDateTime ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Costco receipt without a readable date");
  const total = amount(raw.total, "total");
  const tax = amount(raw.taxes ?? 0, "taxes");
  const isGas = /fuel/i.test(raw.documentType);
  const items = (raw.itemArray ?? []).map((i) => {
    const item = {
      sku: text(i.itemNumber),
      description: text(i.itemDescription01, i.itemDescription02),
      quantity: i.unit ?? null,
      amount: amount(i.amount, "item amount"),
      tax_flag: text(i.taxFlag),
    };
    if (i.itemUnitPriceAmount != null) item.unit_price = i.itemUnitPriceAmount;
    const reference = discountFor(i);
    if (reference) item.discount_for = reference;
    // Costco sends fuelUnitQuantity 10 on ordinary items, so only trust it on a gas receipt.
    if (isGas && i.fuelUnitQuantity) item.fuel = { quantity: i.fuelUnitQuantity, unit: text(i.fuelUomCode), grade: text(i.fuelGradeDescription) };
    return item;
  });
  if (!items.length && (total || raw.totalItemCount)) throw new Error("Costco sent this receipt without its items");
  const sum = items.reduce((s, i) => s + cents(i.amount), 0);
  // Costco's page shows no barcode on gas receipts.
  const barcode = isGas || !/^\d+$/.test(id) ? null : { type: "interleaved2of5", text: id.length % 2 ? `0${id}` : id };
  return {
    schema: "receipt-downloader/1",
    store: "costco",
    id,
    date,
    time: /T(\d{2}:\d{2})/.exec(raw.transactionDateTime)?.[1] ?? null,
    merchant: "Costco",
    fulfilment: "in-store",
    location: text(raw.warehouseName),
    address: [raw.warehouseAddress1, raw.warehouseCity, text(raw.warehouseState, raw.warehousePostalCode)].map((s) => text(s)).filter(Boolean).join(", "),
    // Printed on the receipt: warehouse, register, transaction, operator.
    store_reference: text(raw.warehouseNumber, raw.registerNumber, raw.transactionNumber, raw.operatorNumber),
    barcode,
    store_type: text(raw.documentType, raw.transactionType),
    subtotal: raw.subTotal == null ? null : amount(raw.subTotal, "subTotal"),
    tax,
    total,
    items_sold: raw.totalItemCount ?? null,
    instant_savings: raw.instantSavings == null ? null : amount(raw.instantSavings, "instantSavings"),
    items_check: !items.length ? "na" : sum + cents(tax) === cents(total) ? "ok" : "mismatch",
    items,
    payments: (raw.tenderArray ?? []).map((t) => ({
      method: text(t.tenderDescription) || text(t.tenderTypeName),
      amount: amount(t.amountTender, "payment amount"),
      card_last4: /(\d{4})\s*$/.exec(text(t.displayAccountNumber))?.[1] ?? null,
    })),
    print: printRows(raw, barcode, isGas), // for the PDF only
  };
}

/** Convert a list; a receipt that can't be read becomes a message with its date, never a silent gap. */
export function normalizeAll(list) {
  const receipts = [], unreadable = [];
  for (const raw of list) {
    try {
      receipts.push(normalize(raw));
    } catch (e) {
      unreadable.push(`${String(raw?.transactionDateTime ?? "unknown date").slice(0, 10)}: ${e.message}`);
    }
  }
  return { receipts, unreadable };
}
