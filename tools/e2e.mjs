// Runs the real extension in Chromium against a fake Costco (synthetic receipts, no network).
// Needs Playwright; not part of CI. Usage: npm run e2e [-- SCREENSHOT.png]
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { answer, refund, sale } from "../tests/synthetic.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const ext = path.resolve(import.meta.dirname, "../extension");
const profile = mkdtempSync(path.join(tmpdir(), "rd-e2e-"));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chromium", headless: true, deviceScaleFactor: 2, viewport: { width: 800, height: 560 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`,
    "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND"] // anything the fake misses fails instead of reaching the real site
 ,
});
try {
  const requests = [];
  await ctx.route("https://www.costco.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>Fake Costco</title>" }));
  await ctx.route("https://ecom-api.costco.com/**", (r) => {
    const cors = { "access-control-allow-origin": "https://www.costco.com", "access-control-allow-headers": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    requests.push(r.request());
    return r.fulfill({ headers: cors, json: requests.length === 1 ? answer(sale(), refund()) : answer() });
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  const app = await ctx.newPage();
  const downloads = path.join(profile, "out");
  const cdp = await ctx.browser()?.newBrowserCDPSession() ?? await ctx.newCDPSession(app);
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await app.goto(`chrome-extension://${new URL(worker.url()).host}/app.html`);
  const status = app.locator("#status");
  const check = async (expected) => {
    await app.click("text=Check for receipts");
    await app.waitForFunction((t) => document.getElementById("status").textContent.includes(t), expected);
  };

  await check("No Costco tab is open");
  const store = await ctx.newPage();
  await store.goto("https://www.costco.com/myaccount/");
  await check("signed out");
  assert.equal(requests.length, 0);
  await store.evaluate(() => { localStorage.setItem("idToken", "fake-token"); localStorage.setItem("clientID", "fake-client"); });
  await check("2 receipts, 2 new");
  assert.equal(requests[0].headers()["costco-x-authorization"], "Bearer fake-token");
  assert.doesNotMatch(await app.content(), /fake-token/);

  // Playwright renames downloads on disk, so check the names the extension asks the browser for.
  await app.evaluate(() => {
    const real = chrome.downloads.download.bind(chrome.downloads);
    window.asked = [];
    chrome.downloads.download = (o) => { window.asked.push(o.filename); return real(o); };
  });
  await app.click("text=Save selected");
  await app.waitForFunction(() => /^Saved|failed/.test(document.getElementById("status").textContent));
  assert.equal(await status.textContent(), "Saved 2 to Downloads/Receipts.");
  const names = await app.evaluate(() => window.asked);
  assert.deepEqual(names.sort(), ["Receipts/2026-01-05 Costco Receipt 25.31.json", "Receipts/2026-01-05 Costco Refund 9.99.json"]);
  if (process.argv[2]) await app.screenshot({ path: process.argv[2] });
  const saved = readdirSync(downloads, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  assert.equal(saved.length, 2);
  const bodies = saved.map((f) => JSON.parse(readFileSync(path.join(f.parentPath, f.name))));
  assert.deepEqual(bodies.map((b) => b.total).sort(), [-9.99, 25.31]);

  await app.reload(); // what was saved is remembered
  requests.length = 0;
  await check("2 receipts, 0 new");
  console.log("e2e ok:", names.join(" | "));
} finally {
  await ctx.close();
}
