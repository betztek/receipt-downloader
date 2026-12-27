// Made-up receipts. Never paste a real one here: this repo is public.
export const sale = () => ({
  warehouseName: "EXAMPLE TOWN", documentType: "WarehouseReceiptDetail", transactionType: "Sales",
  transactionDateTime: "2026-01-05T23:30:00", transactionBarcode: "00000000000000000001",
  total: 25.31, subTotal: 24.99, taxes: 0.32,
  itemArray: [
    { itemNumber: "1000001", itemDescription01: "EXAMPLE SOAP", itemDescription02: "6 CT ", unit: 1, amount: 9.99 },
    { itemNumber: "1000002", itemDescription01: "EXAMPLE NUTS", itemDescription02: null, unit: 2, amount: 20 },
    { itemNumber: "1000003", itemDescription01: "/1000002", itemDescription02: null, unit: -1, amount: -5 },
  ],
  tenderArray: [{ tenderDescription: "VISA", amountTender: 25.31, displayAccountNumber: "XXXXXXXXXXXX0042" }],
});
export const refund = () => ({
  ...sale(), transactionType: "Refund", transactionBarcode: "00000000000000000002",
  total: -9.99, subTotal: -9.99, taxes: 0,
  itemArray: [{ itemNumber: "1000001", itemDescription01: "EXAMPLE SOAP", unit: -1, amount: -9.99 }],
  tenderArray: [{ tenderDescription: "VISA", amountTender: -9.99, displayAccountNumber: "0042" }],
});
export const answer = (...receipts) => ({ data: { receiptsWithCounts: { receipts } } });
