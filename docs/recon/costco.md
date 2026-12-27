# Costco: what we know about the site

**Assumed** = seen in other public tools, not yet confirmed on the live site.

| Fact | State |
|---|---|
| `POST https://ecom-api.costco.com/ebusiness/order/v1/orders/graphql`, header names, `idToken` and `clientID` in localStorage | Assumed ([receipt-search-for-costco](https://github.com/chodizzle/receipt-search-for-costco), 2026-10-20; no license, so facts only, no code copied) |
| `receiptsWithCounts` with M/DD/YYYY dates, `documentType: all` includes gas | Assumed (same) |
| `tenderArray` fields | Assumed (a search result quoting a [public gist](https://gist.github.com/dlh3/7e18fec42cc7c43d51e93a6d2bcac6fb)) |
| Discounts are negative lines with a `/item number` description | Assumed (same extension) |
| `transactionDateTime` is local store time; refunds have negative amounts | Assumed |
| The receipt barcode is Code 128 and holds `transactionBarcode` | Assumed |
| `warehouseAddress1`, `taxFlag` | Assumed (the gist; the extension) |
| Online orders: `getOnlineOrders`, `getOrderDetails` exist | Assumed; ship-to, shipment and payment fields unknown |
| How far back receipts go | Unknown |

## Prompt for Claude in Chrome

Sign in at costco.com first, then paste this. The answer has field names only, so it's safe to put in this public repo.

```
Look at how the Costco "Orders & Purchases" page loads my orders. I'm signed in. Read only: don't buy, cancel, return or change anything.

Privacy, for everything you report: field names, types and formats only. No values from my account: no names, addresses, item names, amounts, dates, order numbers, barcodes, card or membership numbers. Never show or copy tokens, cookies or request headers' values. Describe a format like "M/DD/YYYY" or "16 characters, last 4 visible".

1. Open Orders & Purchases. In the page, wrap window.fetch and XMLHttpRequest so that for each call to ecom-api.costco.com you keep the request body's GraphQL query text, the variable names and formats, and the answer's structure (keys and types, values dropped).
2. Without reloading, use the page: the Online tab, change the date range, open one online order's details (one that shipped, if there is one), then the Warehouse tab, change the range, open one warehouse receipt, one gas receipt and one refund, if I have them.
3. Report for each different query:
   - operation name and full query text
   - variables with formats
   - answer structure as nested keys with types; say which fields were null
4. Then answer:
   a. Online order: which fields hold the ship-to name and address, the shipments, tax, shipping cost, discounts, and the payment method with the card's last digits?
   b. Is a charge split per shipment visible anywhere?
   c. Warehouse receipt: what does tenderArray contain? Is a discount a line of its own with a negative amount? Are refund totals negative? What are the documentType and transactionType values (these category words are fine to show)?
   d. On one receipt, do the item amounts plus tax equal the total? Yes or no only. The same for one gas receipt.
   e. What is the earliest period the page offers for each tab?
   f. Is there a print or PDF button on a receipt and on an online order? Does it fetch a file or only open the print dialog?
   g. The barcode on an opened warehouse receipt: how is it drawn (image, SVG, canvas, which library), which type (for example Code 128), and does it hold exactly the transactionBarcode field, or something else?
   h. Top to bottom, which kinds of lines does the on-screen receipt show that a printed copy would need (for example address, member number, register, cashier, items sold, approval code), and which field does each come from?
5. If a step isn't possible, say so and go on. Don't guess.
```
