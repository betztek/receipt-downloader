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
