# Costco: what we know about the site

**Verified** = seen on the live site by Claude in Chrome, 2027-01-01, and checked against the recorded answers. **Assumed** = not confirmed yet.

## Warehouse and gas receipts

| Fact | State |
|---|---|
| `POST https://ecom-api.costco.com/ebusiness/order/v1/orders/graphql` | Verified |
| Header names and values (`lib/costco.js`) | Verified: they work (live run 2027-01-01; names from [receipt-search-for-costco](https://github.com/chodizzle/receipt-search-for-costco), no license: facts only, no code copied) |
| `receiptsWithCounts` by date: M/DD/YYYY, type `all` includes gas, no paging | Verified |
| The date query also returns full items and payments when asked, so one request per 90 days is enough. Costco's page asks for a summary, then each receipt by `barcode` | Verified (live run 2027-01-01) |
| Whether `endDate` itself is included | Unknown: windows share their edge day |
| Items + tax = total = payments, to the cent, on every receipt opened | Verified |
| `transactionBarcode`: 23 digits, unique. Barcode: Interleaved 2 of 5 of `0` + that number, wide = 3 × narrow. None shown on gas | Verified bar for bar |
| `transactionType` says `Sales` on some refunds: use the sign of `total` | Verified |
| Discount: negative amount and `/1234567`, sometimes with spaces after the slash. A positive line with a slash is a bottle deposit | Verified |
| `instantSavings` is already in the item lines | Verified |
| `fuelUnitQuantity` is 10 on ordinary items; only real on `FuelReceipts` | Verified |
| `tenderDescription` is null on gas; `tenderTypeName` is filled | Verified |
| A receipt can have total 0 and no items (rebate paid out as cash) | Verified |
| Unit × price can differ from `amount` (pharmacy): use `amount` | Verified |
| The page offers ranges back to 2024-11-01. What the API returns before that | Unknown |
| Car wash receipts | Not seen |

## Printed receipt

`lib/costco-print.js` follows the page line by line; compared word for word with 7 recorded pages (sale, refund, return, rebate, split payment, gas).

- Fixed text on the page whatever the payment: `CHIP read`, `P7`. The time at the bottom is a 12-hour clock without AM/PM.
- `REFUND` shows only when `transactionType` is `Refund`; refunds labeled `Sales` say `PURCHASE`.
- `RTC…` payments are listed only on a `Refund`, below the line. A negative cash payment is repeated as `Change`.
- `2 @ 29.99` comes before its item, only for a quantity above 1. Only `itemDescription01` is shown.
- Assumed: tax lines B, C and D look like A; receipts with a quantity above 1 and a negative amount.

## Sign-in

- `idToken` in localStorage lasts 15 minutes; the page renews it silently on the next click (verified). That loading the orders page renews it is assumed.
- `azure_token` can be long expired: don't use it.

## Online orders (verified unless marked; the plugin's own requests are not live-tested yet)

- `getOnlineOrders`: dates `YYYY-M-DD`, `warehouseNumber` `847`, paged by the server (`pageNumber`, `pageSize`, `totalNumberOfRecords`; page 2 not tested); the answer is a list. `getOrderDetails(orderNumbers)`.
- Ship-to is `shipToAddress[]`; the name and address at the top level are billing. Ship to warehouse: first name `Warehouse #:`, last name the number, while `isShipToWarehouse` is false.
- Parcels: `shipToAddress[].orderLineItems[].shipment[]`, keyed by `trackingNumber` (two can share a `packageNumber`).
- `merchandiseTotal` − `discountAmount` + `shippingAndHandling` + `uSTaxTotal1` = `orderTotal`.
- `orderPayment[]` also holds coupons, with the coupon code in `cardNumber`: never save that as a card number, and don't count it as money paid. No charge per parcel. Discount per item only on the Print Invoice page (`/OrderDetailPrintView?orderId=`).
- Fees are lines with `isFeeItem`. `Shipped` can be the final status (gift cards, tires).
- A coupon's code usually ends in the item number it is for (4 of 7 seen; the other 3 fit no item). Assumed from that pattern; a code that fits no item or several counts for the whole order.
- Statuses seen: `Delivered` and `Shipped` only, on 29 orders and all their lines. What an unshipped, cancelled or returned one says: unknown, so anything else is "not final yet".
- Electronic delivery: seen as `shippingType` in the list. That the details say the same in `orderedShipMethodDescription` is assumed.
- Assumed: store credit (`shopCardAppliedAmount` and such) is missing from `orderPayment`, or in it; both are handled. Surcharges are part of `orderTotal`.
- The details answer is one object for one order number.
- Return barcode: GS1 DataBar Expanded, `(98)21` + the order number padded to 18 digits. Verified bar for bar on 3 orders.
- Online orders returned in a warehouse show up as warehouse receipts, payment `RTC Ecom Purchase`.

## Prompt for Claude in Chrome

Sign in at costco.com, open Orders & Purchases, then paste this. **The answer and the file hold real purchases: they go into the private chat only, never into this repo, its PRs or issues.** What we learn comes back here as facts without values.

````
You're helping me build a browser extension that saves my own Costco receipts. Here is the background, so you can use your judgement when something is different from what I describe.

WHAT IT DOES
The extension (open source, github.com/betztek/receipt-downloader) runs in my browser while I'm signed in. For each receipt it saves a JSON file for my bookkeeping and a printable PDF with the receipt's barcode, for returns and claims. It makes the same requests as the Orders & Purchases page, one at a time, only when I click. Warehouse receipts are built from what other public tools do but never checked on the real site. Online orders aren't built yet.

WHAT I NEED FROM YOU
Find out how the page really gets and shows this data. Another Claude, which writes the code and can't open costco.com, will read your answer. Anything surprising is useful: tell it, even if I didn't ask.

WHAT WE BELIEVE NOW (check it, don't assume it)
- Requests are GraphQL POSTs to ecom-api.costco.com/ebusiness/order/v1/orders/graphql.
- Warehouse receipts: query receiptsWithCounts, dates as M/DD/YYYY, documentType "all" includes gas.
- Online orders: getOnlineOrders for the list, getOrderDetails for one order.
- Discounts are separate lines with a negative amount and a description like "/1234567". Refund totals are negative.
- The barcode on a receipt is Interleaved 2 of 5 and holds "0" plus the field transactionBarcode.

RULES
- This is my own account and I want the real data: items, amounts, dates, order numbers and addresses are fine in your answer and in the file. It stays private.
- Never show, copy or save sign-in tokens, cookies, passwords or request headers. Full card numbers neither; last 4 is fine.
- Read only: don't buy, reorder, cancel, return, or change any setting. If a step would do that, skip it.
- Go at a normal pace, like a person clicking through. If Costco shows a warning, a captcha or signs me out, stop and tell me.

STEPS
1. On the Orders & Purchases page, run this script. It records the requests and answers to ecom-api.costco.com, without headers. Don't reload the page afterwards: that clears it. If the page doesn't allow the script, look at the network requests with your own tools instead.

```js
(() => {
  if (window.rd) return;
  const calls = [], pages = {};
  const clean = (s) => String(s ?? "").replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token removed]");
  const keep = (url, request, status, answer) => {
    if (String(url).includes("ecom-api.costco.com")) calls.push({ url: clean(url), request: clean(request), status, answer: clean(answer) });
  };
  const realFetch = window.fetch;
  window.fetch = async function (input, init) {
    const body = init?.body ?? (input instanceof Request ? await input.clone().text().catch(() => "") : "");
    const res = await realFetch.apply(this, arguments);
    res.clone().text().then((t) => keep(input?.url ?? input, body, res.status, t)).catch(() => {});
    return res;
  };
  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (method, url) { this.rdUrl = url; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    this.addEventListener("load", () => keep(this.rdUrl, body, this.status,
      this.responseType === "json" ? JSON.stringify(this.response) : this.responseType === "" || this.responseType === "text" ? this.responseText : "[" + this.responseType + "]"));
    return send.apply(this, arguments);
  };
  window.rd = {
    count: () => calls.length,
    // keeps the visible part of the page as HTML, without scripts or form values
    page: (name) => {
      const copy = document.body.cloneNode(true);
      copy.querySelectorAll("script, style, input, iframe").forEach((e) => e.remove());
      pages[name] = clean(copy.outerHTML);
    },
    save: () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ calls, pages }, null, 1)], { type: "application/json" }));
      a.download = "costco-capture.json";
      a.click();
    },
  };
})();
```

2. Use the page while it records. After each item, check that rd.count() went up, and run rd.page("a short name") for what is on screen.
   - Warehouse tab: the list, then change the date range to the earliest one offered.
   - Open one normal warehouse receipt with a discount on it, one gas receipt, and one refund, if I have them. Take a screenshot of the normal one.
   - Online tab: the list, the earliest date range, then the details of one order that shipped. If there is one that shipped in several parcels, that one too.
3. Run rd.save(). It downloads costco-capture.json. If the download doesn't work, tell me.
4. Answer in chat, and say for each whether you saw it or are guessing:
   a. Which of our beliefs above are wrong or incomplete?
   b. For each different request: its name, what triggers it, its variables with their formats, and any paging.
   c. The barcode on a warehouse receipt: how it is drawn (image, SVG, canvas; which library), which type, and whether it holds exactly transactionBarcode.
   d. Every line on the on-screen receipt from top to bottom, and the field each comes from.
   e. On the receipts you opened, do the item amounts plus tax equal the total? If not, what makes up the difference? Look at the gas receipt separately.
   f. Online order: where are the ship-to name and address, parcels, tax, shipping, discounts, and the payment method with its last 4 digits? Can you see what was charged per parcel?
   g. How far back does each tab go? What happens past that: an error or an empty list?
   h. Is there a print or PDF button on a receipt and on an online order? Does it fetch a file or open the print dialog?
   i. Where does the page keep the sign-in state (names of the localStorage or sessionStorage keys only, no values), and is there a sign it expires quickly?
   j. Anything else that could break the extension or make it miss a receipt.
5. If a step isn't possible, say what you saw instead and go on.
````

Then attach `costco-capture.json` and the screenshot to the private chat with the answer.
