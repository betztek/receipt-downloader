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
- The barcode on a receipt is Code 128 and holds the field transactionBarcode.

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
