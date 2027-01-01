// Costco (US) online orders: requests, and conversion to the common receipt format (docs/recon/costco.md).
import { amount, answerOf, request } from "./costco.js";
import { orderRows } from "./costco-orders-print.js";
import { returnCode } from "./databar.js";

const LIST_QUERY = `query getOnlineOrders($startDate: String!, $endDate: String!, $pageNumber: Int, $pageSize: Int, $warehouseNumber: String!) {
  getOnlineOrders(startDate: $startDate, endDate: $endDate, pageNumber: $pageNumber, pageSize: $pageSize, warehouseNumber: $warehouseNumber) {
    pageNumber pageSize totalNumberOfRecords
    bcOrders { orderPlacedDate: orderedDate orderNumber: sourceOrderNumber orderTotal status orderLineItems { status } }
  }
}`;
const DETAILS_QUERY = `query getOrderDetails($orderNumbers: [String]) {
  getOrderDetails(orderNumbers: $orderNumbers) {
    orderNumber: sourceOrderNumber orderPlacedDate: orderedDate status
    merchandiseTotal discountAmount shippingAndHandling retailDeliveryFee grocerySurcharge frozenSurchargeFee nonMemberSurchargeAmount uSTaxTotal1 orderTotal
    shopCardAppliedAmount walletShopCardAppliedAmount giftOfMembershipAppliedAmount
    firstName lastName line1 line2 line3 city state postalCode emailAddress phoneNumber membershipNumber
    orderPayment { paymentType totalCharged cardNumber }
    shipToAddress: orderShipTos {
      firstName lastName line1 line2 line3 city state postalCode emailAddress phoneNumber: contactPhone
      orderLineItems {
        itemNumber itemDescription: sourceItemDescription price: unitPrice quantity: orderedTotalQuantity merchandiseTotalAmount orderedShipMethodDescription
        shipment { trackingNumber carrierName shippedDate }
      }
    }
  }
}`;
const ONLINE = "847"; // the warehouse number Costco's page sends for costco.com

/** Costco's page sends YYYY-M-DD here. */
const apiDate = (day) => day.replace(/-0(\d)-/, "-$1-");

export const ordersRequest = (from, to, page) => request(LIST_QUERY, { startDate: apiDate(from), endDate: apiDate(to), pageNumber: page, pageSize: 10, warehouseNumber: ONLINE });
export const detailsRequest = (number) => request(DETAILS_QUERY, { orderNumbers: [number] });

const text = (...parts) => parts.map((p) => String(p ?? "").trim()).filter(Boolean).join(" ");

/** One page of the order list; throws when the answer isn't the expected shape. */
export function ordersFrom(json) {
  const answer = answerOf(json, "getOnlineOrders");
  const page = Array.isArray(answer) ? answer[0] : answer;
  if (page?.totalNumberOfRecords === 0 && page.bcOrders == null) return { orders: [], total: 0 };
  if (!Array.isArray(page?.bcOrders) || !Number.isInteger(page.totalNumberOfRecords)) throw new Error("Costco's answer has changed: no order list in it");
  return { orders: page.bcOrders, total: page.totalNumberOfRecords };
}

export function detailsFrom(json, number) {
  const answer = answerOf(json, "getOrderDetails");
  const order = Array.isArray(answer) ? answer[0] : answer;
  if (!order) throw new Error("Costco sent no details for this order");
  if (text(order.orderNumber) !== number) throw new Error("Costco sent the details of another order");
  return order;
}

function identity(raw) {
  const id = text(raw.orderNumber);
  if (!/^\d+$/.test(id)) throw new Error("Costco order without a number");
  const date = String(raw.orderPlacedDate ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Costco order without a readable date");
  return { id, date, total: amount(raw.orderTotal, "order total") };
}

const FINAL = /^(shipped|delivered)$/i;
/** An order in the list. `waiting` = the status that keeps it from being final: until everything has shipped, it can still change. */
export function listed(raw) {
  const waiting = [raw.status, ...(raw.orderLineItems ?? []).map((i) => i.status)].find((s) => !FINAL.test(text(s)));
  return { ...identity(raw), location: "Online", items_check: "na", online: true, waiting: waiting === undefined ? "" : text(waiting) || "Unknown status" };
}

/** Every order of a period, in Costco's pages of 10. An unreadable one becomes a message, never a silent gap. */
export async function allOrders(getPage) {
  const seen = new Set(), found = [], unreadable = [];
  for (let page = 1; ; page++) {
    const { orders, total } = ordersFrom(await getPage(page));
    const before = seen.size;
    orders.forEach((raw, i) => {
      const key = text(raw?.orderNumber) || `page ${page} row ${i}`;
      if (seen.has(key)) return;
      seen.add(key);
      try {
        found.push(listed(raw));
      } catch (e) {
        unreadable.push(`${String(raw?.orderPlacedDate ?? "unknown date").slice(0, 10)}: order ${text(raw?.orderNumber) || "without number"}: ${e.message}`);
      }
    });
    if (seen.size >= total) return { found, unreadable };
    if (seen.size === before) throw new Error(`Costco lists ${total} online orders in this period but sent ${seen.size}. Check again.`);
  }
}

const isWarehouse = (to) => /^warehouse\s*#/i.test(text(to.firstName));

const isCoupon = (p) => /coupon/i.test(text(p.paymentType));

/** Discount lines. A coupon's code ends in the number of the item it is for; when that fits no item, or several, it counts for the whole order. */
function discounts(raw, lines) {
  const total = amount(raw.discountAmount ?? 0, "discount");
  if (!total) return [];
  const coupons = (raw.orderPayment ?? []).filter((p) => isCoupon(p));
  const known = coupons.reduce((s, c) => s + Math.round(amount(c.totalCharged, "coupon") * 100), 0);
  const row = (value, sku) => ({ sku: "", description: sku ? "Discount" : "Discount on order", quantity: 1, amount: -value, tax_flag: "", ...(sku && { discount_for: sku }) });
  if (known !== Math.round(total * 100)) return [row(total)];
  return coupons.map((c) => {
    const fits = new Set(lines.map((i) => text(i.itemNumber)).filter((n) => n.length >= 4 && text(c.cardNumber).endsWith(n)));
    return row(amount(c.totalCharged, "coupon"), fits.size === 1 ? [...fits][0] : undefined);
  });
}

const SHOP_CARDS = [["shopCardAppliedAmount", "Shop Card"], ["walletShopCardAppliedAmount", "Digital Shop Card"], ["giftOfMembershipAppliedAmount", "Gift of Membership"]];
function payments(raw, total) {
  const out = (raw.orderPayment ?? []).filter((p) => !isCoupon(p)).map((p) => ({
    method: text(p.paymentType), amount: amount(p.totalCharged, "payment amount"), card_last4: /(\d{4})$/.exec(text(p.cardNumber))?.[1] ?? null,
  }));
  // Not seen on a real order yet: whether store credit is also in the payment list. Add it only when that makes the sum right.
  const credit = SHOP_CARDS.filter(([field]) => raw[field]).map(([field, method]) => ({ method, amount: amount(raw[field], field), card_last4: null }));
  const cents = (list) => list.reduce((s, p) => s + Math.round(p.amount * 100), 0);
  return credit.length && cents(out) + cents(credit) === Math.round(total * 100) ? [...out, ...credit] : out;
}

/** `getOrderDetails` -> common format. Throws on a missing number, date, amount or item list. */
export function normalizeOrder(raw) {
  const { id, date, total } = identity(raw);
  const places = raw.shipToAddress ?? [];
  const lines = places.flatMap((p) => p.orderLineItems ?? []);
  if (!lines.length) throw new Error("Costco sent this order without its items");
  const tax = amount(raw.uSTaxTotal1 ?? 0, "tax");
  const extra = [["shippingAndHandling", "Shipping and handling"], ["retailDeliveryFee", "Retail delivery fee"], ["grocerySurcharge", "Grocery surcharge"],
    ["frozenSurchargeFee", "Frozen surcharge"], ["nonMemberSurchargeAmount", "Non-member surcharge"]]
    .map(([field, description]) => ({ sku: "", description, quantity: 1, amount: amount(raw[field] ?? 0, field), tax_flag: "" })).filter((i) => i.amount);
  const items = [
    ...lines.map((i) => ({
      sku: text(i.itemNumber), description: text(i.itemDescription), quantity: i.quantity ?? null,
      amount: amount(i.merchandiseTotalAmount, "item amount"), tax_flag: "", ...(i.price != null && { unit_price: i.price }),
    })),
    ...discounts(raw, lines), ...extra,
  ];
  const cents = items.reduce((s, i) => s + Math.round(i.amount * 100), 0);
  const digital = lines.every((i) => /^electronic delivery$/i.test(text(i.orderedShipMethodDescription)));
  const warehouse = places.find(isWarehouse);
  const barcode = { type: "gs1-databar-expanded", text: returnCode(id) };
  return {
    schema: "receipt-downloader/1", store: "costco", id, date,
    time: null, // the order time's zone is unknown
    merchant: "Costco",
    fulfilment: digital ? "digital" : places.every(isWarehouse) ? "pickup" : "shipped",
    location: warehouse ? `Warehouse ${text(warehouse.lastName)}` : "Online",
    address: "",
    ship_to: digital ? [] : places.map((p) => ({
      name: isWarehouse(p) ? "" : text(p.firstName, p.lastName),
      address: [p.line1, p.line2, ...(isWarehouse(p) ? [] : [p.line3]), p.city, text(p.state, p.postalCode)].map((s) => text(s)).filter(Boolean).join(", "),
    })),
    store_reference: id,
    barcode,
    store_type: "OnlineOrder",
    subtotal: Math.round((total - tax) * 100) / 100,
    tax, total,
    items_sold: null,
    instant_savings: null,
    items_check: cents + Math.round(tax * 100) === Math.round(total * 100) ? "ok" : "mismatch",
    items,
    payments: payments(raw, total),
    print: orderRows(raw, barcode, isCoupon),
  };
}
