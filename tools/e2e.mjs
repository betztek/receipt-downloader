// Runs the real extension in Chromium against a fake Costco (synthetic receipts, no network).
// Needs Playwright; not part of CI. Usage: npm run e2e [-- SCREENSHOT.png]
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { answer, order, orderAnswer, orderPage, refund, sale } from "../tests/synthetic.js";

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
  const orderRequests = [], detailRequests = [];
  let placed = []; // online orders; the fake sends one per page
  let pending = null; // receipts for the next request only
  await ctx.route("https://*.costco.com/**", async (r) => {
    if (r.request().url().includes("slow")) await new Promise((ok) => setTimeout(ok, 1500));
    // Like the real page, loading it renews an expired sign-in token.
    return r.fulfill({ contentType: "text/html", body: '<title>Fake Costco</title><script>if (localStorage.idToken?.includes(".")) localStorage.idToken = "renewed-token"</script>' });
  });
  await ctx.route("https://ecom-api.costco.com/**", (r) => {
    const cors = { "access-control-allow-origin": "https://www.costco.com", "access-control-allow-headers": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const { query, variables } = r.request().postDataJSON();
    if (query.includes("getOnlineOrders")) {
      orderRequests.push(variables);
      return r.fulfill({ headers: cors, json: orderPage(placed.slice(variables.pageNumber - 1, variables.pageNumber), { page: variables.pageNumber, total: placed.length }) });
    }
    if (query.includes("getOrderDetails")) {
      detailRequests.push(variables.orderNumbers);
      return r.fulfill({ headers: cors, json: orderAnswer(placed.find((o) => o.orderNumber === variables.orderNumbers[0])) });
    }
    requests.push(r.request());
    const list = pending ?? (requests.length === 1 ? [sale(), refund()] : []);
    pending = pending && [];
    return r.fulfill({ headers: cors, json: answer(...list) });
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  const app = await ctx.newPage();
  const downloads = path.join(profile, "out");
  const cdp = await ctx.browser()?.newBrowserCDPSession() ?? await ctx.newCDPSession(app);
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  // The polite pauses between requests run ten times faster here.
  await app.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...rest) => real(f, ms >= 500 ? ms / 10 : ms, ...rest); });
  // Playwright renames downloads on disk: note the names the extension asks for, and report those back to it.
  await app.addInitScript(() => {
    if (!globalThis.chrome?.downloads) return;
    const real = chrome.downloads.download.bind(chrome.downloads);
    window.asked = [];
    chrome.downloads.download = async (o) => { window.asked.push(o.filename); const id = await real(o); window.names = { ...window.names, [id]: o.filename }; return id; };
    const search = chrome.downloads.search.bind(chrome.downloads);
    chrome.downloads.search = async (q) => (await search(q)).map((i) => ({ ...i, filename: window.names[i.id] }));
  });
  await app.goto(`chrome-extension://${new URL(worker.url()).host}/app.html`);
  const status = app.locator("#status");
  const check = async (expected, list = null) => {
    pending = list;
    await app.click("text=Check for receipts");
    await app.waitForFunction((t) => document.getElementById("status").textContent.includes(t), expected);
  };

  await check("No Costco tab is open");
  const store = await ctx.newPage();
  await store.goto("https://www.costco.com/myaccount/");
  await app.bringToFront(); // Chromium slows timers in background tabs
  await check("signed out");
  assert.equal(requests.length, 0);
  await store.evaluate(() => { localStorage.setItem("idToken", "fake-token"); localStorage.setItem("clientID", "fake-client"); });
  await check("2 receipts, 2 new");
  assert.equal(requests[0].headers()["costco-x-authorization"], "Bearer fake-token");
  assert.doesNotMatch(await app.content(), /fake-token/);

  assert.equal(await app.inputValue("#from"), "2026-01-05"); // held back by the unsaved receipts

  await app.click("text=Save selected");
  await app.waitForFunction(() => /^Saved|failed/.test(document.getElementById("status").textContent));
  assert.equal(await status.textContent(), "Saved 2 to Downloads/Receipts.");
  const monthAgo = await app.evaluate(() => new Date(Date.parse(new Date().toLocaleDateString("en-CA")) - 30 * 864e5).toISOString().slice(0, 10));
  assert.equal(await app.inputValue("#from"), monthAgo); // all saved
  const names = await app.evaluate(() => window.asked);
  assert.deepEqual(names.sort(), ["Receipt 25.31", "Refund 9.99"].flatMap((n) => [`Receipts/2026-01-05 Costco ${n}.json`, `Receipts/2026-01-05 Costco ${n}.pdf`]));
  if (process.argv[2]) await app.screenshot({ path: process.argv[2] });
  const saved = readdirSync(downloads, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  assert.equal(saved.length, 4);
  const all = saved.map((f) => readFileSync(path.join(f.parentPath, f.name), "latin1"));
  assert.equal(all.filter((b) => b.startsWith("%PDF-") && b.endsWith("%%EOF\n")).length, 2);
  const bodies = all.filter((b) => b.startsWith("{")).map((b) => JSON.parse(b));
  assert.deepEqual(bodies.map((b) => b.total).sort(), [-9.99, 25.31]);

  await app.reload(); // what was saved is remembered
  await app.waitForFunction((d) => document.getElementById("from").value === d, monthAgo);
  requests.length = 0;
  await check("2 receipts, 0 new");

  // Costco's token lives 15 minutes. The tab is reloaded to renew it, and an expired one is never sent.
  await store.evaluate(() => { localStorage.idToken = `x.${btoa(JSON.stringify({ exp: 1000 }))}.x`; });
  const sent = requests.length;
  await check("2 receipts, 0 new", [sale(), refund()]);
  assert.ok(requests.slice(sent).every((q) => q.headers()["costco-x-authorization"] === "Bearer renewed-token"));

  // Chrome refuses a tab that is still on its way back from the sign-in site, and one it put to sleep.
  await store.goto("https://signin.costco.com/");
  await check("No Costco tab is open");
  const arriving = store.goto("https://www.costco.com/slow");
  await app.waitForFunction(async () => (await chrome.tabs.query({ url: "https://www.costco.com/*" })).length === 1);
  await check("2 receipts, 0 new", [sale(), refund()]);
  await arriving;
  await app.bringToFront();
  await app.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://www.costco.com/*" });
    await chrome.tabs.discard(tab.id);
  });
  await app.waitForFunction(async () => (await chrome.tabs.query({ url: "https://www.costco.com/*", discarded: true })).length === 1);
  await check("1 receipts, 0 new", [sale()]);

  // An unreadable receipt stays on screen after saving the rest, until the user goes on without it.
  const say = (t) => app.waitForFunction((x) => document.getElementById("status").textContent.includes(x), t);
  const good = { ...sale(), transactionBarcode: "00000000000000000000009", total: 24.99, taxes: 0 };
  await check("1 could not be read", [good, { ...sale(), transactionBarcode: "00000000000000000000008", itemArray: [] }]);
  await app.click("text=Save selected");
  await say("Saved 1 to Downloads/Receipts. 1 could not be read");
  await app.click("text=Go on without");
  await say("Went on without 1");
  assert.ok(!(await app.isVisible("#skip")));

  // Online orders: every page is read, one that hasn't shipped isn't ticked, details are fetched only for what is saved.
  placed = [order(), { ...order(), orderNumber: "9000000002", status: "Processing" }, { ...order(), orderNumber: "9000000003", shipToAddress: [] },
    { ...order(), orderNumber: "9000000004", orderTotal: 65 }, { ...order(), orderNumber: "9000000005", orderTotal: null }];
  await check("4 receipts, 3 new. 1 not final yet", []);
  assert.match(await status.textContent(), /1 could not be read.*order 9000000005/);
  assert.deepEqual([...new Set(orderRequests.slice(-5).map((v) => v.pageNumber))], [1, 2, 3, 4, 5]);
  assert.equal(detailRequests.length, 0);
  await app.click("text=Save selected");
  await say("Saved 2 to Downloads/Receipts. 1 not saved: order 9000000003");
  assert.match(await status.textContent(), /don't add up to the total: order 9000000004/);
  assert.deepEqual(detailRequests.flat().sort(), ["9000000001", "9000000003", "9000000004"]);
  if (process.argv[2]) await app.screenshot({ path: process.argv[2].replace(".png", "-orders.png") });
  assert.equal(await app.inputValue("#from"), "2026-01-05"); // held back by the two that aren't saved
  await app.check("#all");
  assert.equal(await app.isChecked('#rows input[value="9000000002"]'), false); // not final: only on its own
  await app.check('#rows input[value="9000000002"]');
  await app.click("text=I already have these");
  placed = [];

  // A second tab of the extension waits for the first.
  const second = await ctx.newPage();
  await second.goto(app.url());
  await second.waitForFunction(() => document.getElementById("status").textContent.includes("already open"));
  assert.ok(await second.isDisabled("#save") && await second.isDisabled("#older"));
  await second.close();
  await app.bringToFront();

  // A chosen folder: the browser's private file system stands in for the picker, which a script can't click.
  await app.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Chosen", { create: true }); });
  await app.click("text=Choose folder");
  await app.waitForFunction(() => document.getElementById("where").textContent === "Chosen");
  await app.reload();
  await app.waitForFunction(() => document.getElementById("where").textContent === "Chosen"); // remembered

  // Older receipts: the same year comes back until everything in it is handled, then the year before.
  const old = { ...sale(), transactionBarcode: "00000000000000000000003" };
  const older = async (list) => {
    const before = requests.length;
    pending = list;
    await app.click("text=Get older receipts");
    await app.waitForFunction(() => !document.getElementById("older").disabled);
    const dates = requests.slice(before).map((q) => q.postDataJSON().variables);
    assert.equal(dates.length, 4);
    return dates[0].endDate;
  };
  const first = await older([old]);
  assert.equal(await older([old]), first);
  if (process.argv[2]) await app.screenshot({ path: process.argv[2] });
  await app.click("text=Save selected");
  await app.waitForFunction(() => document.getElementById("status").textContent === "Saved 1 to Chosen.");
  const inFolder = await app.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Chosen");
    const out = {};
    for await (const [name, h] of dir.entries()) out[name] = name.endsWith(".json") ? JSON.parse(await (await h.getFile()).text()).id : "pdf";
    return out;
  });
  assert.deepEqual(inFolder, { "2026-01-05 Costco Receipt 25.31 2.json": old.transactionBarcode, "2026-01-05 Costco Receipt 25.31 2.pdf": "pdf" });
  assert.notEqual(await older([]), first);
  assert.match(await status.textContent(), /as far back as Costco goes/);
  console.log("e2e ok:", names.join(" | "));
} finally {
  await ctx.close();
}
