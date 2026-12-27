# receipt-downloader

A browser extension that saves your own store receipts as files on your computer, and remembers which ones you already have. Costco (US) warehouse receipts first. Chrome now; Firefox is planned.

**Status: early.** Tested against a fake Costco only, not yet against the real site.

Unofficial, not affiliated with Costco. It uses the same undocumented requests as Costco's Orders & Purchases page, so it can break any day. Store terms may restrict automated tools: read them and decide for yourself. It runs only when you click, one request at a time.

## Privacy

- Talks only to the store, from the tab where you're signed in. No server, no analytics.
- Your sign-in token is used inside that tab and never leaves it.
- The membership number is never requested. Card numbers are cut to the last 4 digits.

## Install (Chrome, Windows or Linux)

1. Download this repo (Code → Download ZIP) and unpack it.
2. `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the `extension` folder.

## Use

1. Sign in at costco.com and open Orders & Purchases.
2. Click the extension's button, pick a start date, **Check for receipts**.
3. **Save selected**. Files go to `Downloads/Receipts`, one JSON file per receipt ([format](docs/OUTPUT.md)).

First time: select receipts you already have elsewhere and click **I already have these**.

## Develop

`npm test` runs the tests. `npm run e2e` runs the real extension in Chromium against a fake store (needs Playwright). No build step, no dependencies.

MIT license.
