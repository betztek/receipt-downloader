# receipt-downloader

A browser extension that saves your own store receipts as files on your computer, and remembers which ones you already have. Costco (US) first: warehouse and gas receipts, and online orders. Chrome now; Firefox is planned.

**Status: early.** Warehouse receipts work on the real site. Online orders are tested against recorded answers and a fake Costco, not live yet.

Unofficial, not affiliated with Costco. It uses the same undocumented requests as Costco's Orders & Purchases page, so it can break any day. Store terms may restrict automated tools: read them and decide for yourself. It runs only when you click, one request at a time.

## Privacy

- Talks only to the store, from the tab where you're signed in. No server, no analytics.
- Your sign-in token is used inside that tab and never leaves it.
- The membership number is printed on the PDF, as on Costco's receipt, so share those with care. An online order's PDF also has the billing address, phone and email from Costco's order page; its JSON has only where it was shipped. The membership number is never in the JSON file or the plugin's own memory. Card numbers are cut to the last 4 digits.

## Install (Chrome, Windows or Linux)

1. Download this repo (Code → Download ZIP) and unpack it.
2. `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the `extension` folder.

## Use

1. Sign in at costco.com and open Orders & Purchases.
2. Click the extension's button, then **Check for receipts**.
3. **Save selected**. Each receipt becomes two files: a PDF to print and a JSON file for processing ([format](docs/OUTPUT.md)).

**The PDF** is drawn by the extension from Costco's receipt data, with the same barcode as on Costco's page (none on gas receipts, like there). It has the same lines in the same order as Costco's page, with the name as text instead of the logo and a footer saying it's a copy. It is not Costco's own document. Online orders have Costco's barcode for in-warehouse returns. Not yet tried at a returns desk.

**Where files go:** `Downloads/Receipts`, or any folder you pick with **Choose folder** (Chrome and Edge), such as one your cloud drive syncs. Chrome may ask for permission again after a restart. An existing file is never overwritten. Firefox can't do this yet and always uses Downloads.

**Older receipts:** each click on **Get older receipts** fetches almost a year, in eight or more requests a few seconds apart. The next click goes a year further back once every receipt on screen is saved or marked as already had.

The **From** date sets itself: 90 days back the first time, then 30 days before the last check, or earlier if a receipt from then is still unsaved. Change it for one check if you like.

**Updating:** unpack the new version into the same folder and click the reload arrow in `chrome://extensions`. From another folder, Chrome treats it as a new extension that remembers nothing.

**Online orders** count as new once everything in them has shipped; until then Costco can still change them. Each one you save takes one extra request, for its details.

First time: select receipts you already have elsewhere and click **I already have these**.

## Develop

`npm test` runs the tests. `npm run e2e` runs the real extension in Chromium against a fake store (needs Playwright). No build step, no dependencies.

MIT license.
