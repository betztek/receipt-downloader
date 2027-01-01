// Made-up receipts in the shape of Costco's answers. Never paste a real one here: this repo is public.
const item = (itemNumber, itemDescription01, unit, amount, more = {}) => ({
  itemNumber, itemDescription01, itemDescription02: null, itemIdentifier: "E", unit, amount, taxFlag: "N",
  itemUnitPriceAmount: Math.abs(amount / unit), fuelUnitQuantity: 10, fuelUomCode: null, fuelGradeDescription: null, ...more,
});
export const sale = () => ({
  warehouseName: "EXAMPLE TOWN", warehouseNumber: 999, registerNumber: 12, transactionNumber: 34, operatorNumber: 56,
  warehouseAddress1: "1 EXAMPLE RD", warehouseCity: "EXAMPLE TOWN", warehouseState: "ZZ", warehousePostalCode: "00000",
  documentType: "WarehouseReceiptDetail", transactionType: "Sales",
  transactionDateTime: "2026-01-05T23:30:00", transactionBarcode: "00000000000000000000001",
  total: 25.31, subTotal: 24.99, taxes: 0.32, totalItemCount: 3, instantSavings: 5, membershipNumber: "999000111222", invoiceNumber: null,
  subTaxes: { aTaxLegend: "A", aTaxAmount: 0.32 },
  itemArray: [
    item("1000001", "EXAMPLE SOAP", 1, 9.99, { itemDescription02: "6 CT ", taxFlag: "Y" }),
    item("1000002", "EXAMPLE NUTS", 2, 20),
    item("1000003", "/ 1000002", -1, -5),
  ],
  tenderArray: [{ tenderTypeName: "VISA", tenderDescription: "VISA", amountTender: 25.31, displayAccountNumber: "0042" }],
});
/** Costco labels some refunds "Sales". */
export const refund = () => ({
  ...sale(), transactionBarcode: "00000000000000000000002",
  total: -9.99, subTotal: -9.99, taxes: 0, totalItemCount: -1, instantSavings: 0,
  itemArray: [item("1000001", "EXAMPLE SOAP", -1, -9.99)],
  tenderArray: [{ tenderTypeName: "RTC Whse Pur", tenderDescription: "RTC Whse Purchase", amountTender: -9.99, displayAccountNumber: "0042" }],
});
export const gas = () => ({
  ...sale(), documentType: "FuelReceipts", transactionBarcode: "00000000000000000000004",
  total: 25.5, subTotal: 25.5, taxes: 0, totalItemCount: 1, instantSavings: 0, invoiceNumber: 7777, subTaxes: null,
  itemArray: [item("800001", "REGULAR", 1, 25.5, { itemIdentifier: null, taxFlag: null, itemUnitPriceAmount: 2.999, fuelUnitQuantity: 8.5, fuelUomCode: "GAL", fuelGradeDescription: "Regular" })],
  tenderArray: [{ tenderTypeName: "VI Acct #", tenderDescription: null, amountTender: 25.5, displayAccountNumber: "0042", tenderAuthorizationCode: "00000Z", tenderAcctTxnNumber: "800000007777", tenderEntryMethodDescription: "Contactless" }],
});
/** A rebate paid out as cash: no items, total 0. */
export const rebate = () => ({
  ...sale(), transactionBarcode: "00000000000000000000005", total: 0, subTotal: 0, taxes: 0, totalItemCount: 0, instantSavings: 0, itemArray: [],
  tenderArray: [{ tenderTypeName: "CITI Rebate", tenderDescription: "CITI Rebate", amountTender: 50, displayAccountNumber: "0042" },
    { tenderTypeName: "Cash", tenderDescription: "Cash", amountTender: -50, displayAccountNumber: "" }],
});
export const answer = (...receipts) => ({ data: { receiptsWithCounts: { receipts } } });

const line = (itemNumber, itemDescription, quantity, price, more = {}) => ({
  itemNumber, itemDescription, quantity, price, merchandiseTotalAmount: quantity * price, lineNumber: 1, parentLineNumber: 1, isFeeItem: false,
  orderedShipMethodDescription: "Standard", shipment: [{ trackingNumber: "TRACK0001", carrierName: "Example Carrier", shippedDate: "2026-01-06T00:00:00", deliveredDate: null }], ...more,
});
/** An online order as `getOrderDetails` gives it: two items, a coupon on the second, one on the whole order, shipping and tax. */
export const order = () => ({
  orderNumber: "9000000001", orderPlacedDate: "2026-01-05T09:08:07.123", status: "Delivered",
  merchandiseTotal: 70, discountAmount: 15, shippingAndHandling: 5, uSTaxTotal1: 4, orderTotal: 64,
  retailDeliveryFee: 0, grocerySurcharge: 0, frozenSurchargeFee: 0, nonMemberSurchargeAmount: 0,
  shopCardAppliedAmount: 0, walletShopCardAppliedAmount: 0, giftOfMembershipAppliedAmount: 0,
  firstName: "Bill", lastName: "Payer", line1: "1 BILLING RD", line2: "", line3: "", city: "EXAMPLE TOWN", state: "ZZ", postalCode: "00000-0001",
  emailAddress: "payer@example.com", phoneNumber: "5550100", membershipNumber: "999000111222",
  orderPayment: [
    { paymentType: "Visa", totalCharged: 64, cardNumber: "0042" },
    { paymentType: "Coupon", totalCharged: 10, cardNumber: "55022002" },
    { paymentType: "Coupon", totalCharged: 5, cardNumber: "77777" },
  ],
  shipToAddress: [{
    firstName: "Ship", lastName: "Receiver", line1: "2 SHIPPING ST", line2: "APT 3", line3: " ", city: "OTHERVILLE", state: "ZZ", postalCode: "00000-0002",
    emailAddress: "receiver@example.com", phoneNumber: "5550101",
    orderLineItems: [line("2001", "Example Lamp", 2, 15), line("2002", "Example Chair", 1, 40, { lineNumber: 2, parentLineNumber: 2 })],
  }],
});
export const orderAnswer = (o) => ({ data: { getOrderDetails: o } });
/** One page of the order list. */
export const orderPage = (orders, { page = 1, total = orders.length } = {}) => ({ data: { getOnlineOrders: [{
  pageNumber: page, pageSize: 10, totalNumberOfRecords: total,
  bcOrders: orders.map((o) => ({ orderNumber: o.orderNumber, orderPlacedDate: o.orderPlacedDate, orderTotal: o.orderTotal, status: o.status, orderLineItems: [{ status: o.status }] })),
}] } });
