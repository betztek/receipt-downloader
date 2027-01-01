import { batch, next } from "./lib/backfill.js";
import { afterCheck, restart, startDate } from "./lib/checks.js";
import * as costco from "./lib/costco.js";
import * as orders from "./lib/costco-orders.js";
import { downloadReceipt } from "./lib/downloads.js";
import { canPick, loadFolder, rememberFolder, writeReceipt } from "./lib/folder.js";
import { FOLDER } from "./lib/output.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// { [receipt id]: { file } }; file is null for "I already have this"
let done = {};
let found = [];
let unreadable = [];
let checks = { last: null, open: {} }; // decides the From date (lib/checks.js)
let folder = null; // null = Downloads/Receipts
let olderTo = null; // last day of the next batch of older receipts
let openBatch = null; // the batch on screen; done once each of its receipts is saved or marked

const today = () => new Date().toLocaleDateString("en-CA");

const say = (msg, error = false) => {
  $("status").textContent = msg;
  $("status").classList.toggle("error", error);
};

async function allowCostco() {
  // Firefox lets the user withhold site access; asking again is a no-op once it's granted.
  if (!(await chrome.permissions.request({ origins: [costco.SITE] }))) throw new Error("No permission to read costco.com");
}

/** Costco's sign-in lasts 15 minutes; loading the orders page renews it. */
async function renewSignIn(tabId) {
  say("Renewing the Costco sign-in…");
  const { url } = await chrome.tabs.get(tabId);
  if (/ordersandpurchases/i.test(url)) await chrome.tabs.reload(tabId);
  else await chrome.tabs.update(tabId, { url: costco.ORDERS_PAGE });
  await sleep(2000);
}

async function ask(request) {
  let refused = false;
  for (let attempt = 0; ; attempt++) {
    const tabId = await costcoTab(); // each time: the page may have moved on since the last request
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: costco.requestInPage, args: [request] });
    if (result?.error === "refused") { // once more with a fresh sign-in, then stop: repeating could look like abuse
      if (refused) throw new Error("Costco refuses the request. Open the orders page, check that your orders show, then try again later.");
      refused = true;
    } else if (result?.error !== "signed-out") {
      if (!result?.json) throw new Error(result?.error ?? "The Costco tab gave no answer. Reload it and try again.");
      return result.json;
    }
    if (attempt === 5) throw new Error("Costco says you're signed out. Open the orders page, sign in, then check again.");
    if (attempt === 0) await renewSignIn(tabId);
    else await sleep(2000);
  }
}

/** A Costco tab that can take a request. Chrome refuses one that is asleep or still arriving, so wake it and wait. */
async function costcoTab() {
  let woken = false;
  for (let waited = 0; waited < 30000; waited += 250) {
    const tabs = await chrome.tabs.query({ url: costco.SITE });
    if (!tabs.length) {
      throw new Error(waited ? "Costco went to its sign-in page. Sign in there, then check again."
        : "No Costco tab is open. Open the orders page, sign in, then check again.");
    }
    tabs.sort((a, b) => a.discarded - b.discarded || (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0)); // awake, then most recent
    const orders = tabs.find((t) => !t.discarded && /ordersandpurchases/i.test(t.url ?? "")); // renewing reloads the tab, so spare the others
    const tab = orders ?? tabs[0];
    // A page that never finishes loading will do after 10 seconds, once it has arrived (then its address is known).
    if (!tab.discarded && tab.url && (tab.status === "complete" || (waited >= 10000 && !woken))) return tab.id;
    if (tab.discarded && !woken) {
      woken = true;
      await chrome.tabs.reload(tab.id);
    }
    say("Waiting for the Costco tab to load…");
    await sleep(250);
  }
  throw new Error("The Costco tab doesn't finish loading. Click that tab, reload it, then check again.");
}

async function check(from, to, pause = 500) {
  await allowCostco();
  const byId = new Map();
  const problems = [];
  for (const [start, end] of costco.windows(from, to)) {
    say(`Checking ${start} to ${end}…`);
    const answer = costco.normalizeAll(costco.receiptsFrom(await ask(costco.receiptsRequest(start, end))));
    for (const r of answer.receipts) byId.set(r.id, r);
    problems.push(...answer.unreadable);
    await sleep(pause); // one request at a time, unhurried
    say(`Checking ${start} to ${end}, online orders…`);
    const online = await orders.allOrders(async (page) => {
      if (page > 1) await sleep(pause);
      return ask(orders.ordersRequest(start, end, page));
    });
    for (const r of online.found) byId.set(r.id, r);
    problems.push(...online.unreadable);
    await sleep(pause);
  }
  found = [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
  unreadable = [...new Set(problems)]; // periods share a day
}

function render() {
  $("skip").hidden = !unreadable.length;
  $("results").hidden = !found.length;
  $("rows").replaceChildren(...found.map((r) => {
    const tr = document.createElement("tr");
    const box = Object.assign(document.createElement("input"), { type: "checkbox", value: r.id, checked: !done[r.id] && !r.waiting });
    box.setAttribute("aria-label", `Select ${r.date} ${r.total.toFixed(2)}`);
    const state = !done[r.id] ? (r.waiting ? `Not final yet: ${r.waiting}` : "New") : done[r.id].file ? "Saved" : "Already have";
    const cells = [box, r.date, r.location, r.total.toFixed(2), r.items_check === "mismatch" ? `${state}, items don't add up` : state];
    tr.append(...cells.map((c, i) => {
      const td = document.createElement("td");
      td.append(c);
      if (i === 3) td.className = "n";
      return td;
    }));
    return tr;
  }));
}

const selected = () => {
  const ids = new Set([...$("rows").querySelectorAll("input:checked")].map((b) => b.value));
  return found.filter((r) => ids.has(r.id));
};
const showFrom = () => ($("from").value = startDate(checks, today()));
async function remember() {
  for (const id of Object.keys(done)) delete checks.open[id];
  await chrome.storage.local.set({ costco: done, checks });
  showFrom();
}

/** Move on to the next older year only when nothing in this one is left to save. */
async function closeBatch() {
  if (!openBatch || unreadable.length || found.some((r) => !done[r.id])) return;
  olderTo = next(openBatch);
  openBatch = null;
  await chrome.storage.local.set({ olderTo });
}

const notSaved = () => `${unreadable.length} could not be read and won't be saved: ${unreadable.join("; ")}`;
function report(prefix = "") {
  const open = found.filter((r) => !done[r.id]), waiting = open.filter((r) => r.waiting).length;
  const count = `${prefix}${found.length} receipts, ${open.length - waiting} new.${waiting ? ` ${waiting} not final yet: Costco can still change those.` : ""}`;
  if (unreadable.length) say(`${count} ${notSaved()}`, true);
  else say(count);
}

const showFolder = () => ($("where").textContent = folder ? folder.name : `Downloads/${FOLDER}`);

/** Run one action at a time and show its error. */
async function run(action) {
  const buttons = document.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  try {
    await action();
  } catch (e) {
    say(e.message, true);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
    render();
  }
}

$("check").addEventListener("submit", (e) => {
  e.preventDefault();
  run(async () => {
    const from = $("from").value;
    openBatch = null;
    const to = today();
    await check(from, to);
    const open = Object.fromEntries(found.filter((r) => !done[r.id]).map((r) => [r.id, r.date]));
    // An unreadable receipt holds the date back too; without a readable date, the whole period does.
    unreadable.forEach((u, i) => (open[`unreadable ${from} ${i}`] = /^\d{4}-\d{2}-\d{2}/.exec(u)?.[0] ?? from));
    checks = afterCheck(checks, { from, today: to, open });
    await remember();
    report();
  });
});
$("older").addEventListener("click", () => run(async () => {
  const b = batch(olderTo, today());
  openBatch = null;
  await check(b.from, b.to, 3000);
  openBatch = b;
  report(`${b.from} to ${b.to}: `);
  if (!found.length && !unreadable.length) say(`No receipts from ${b.from} to ${b.to}. This may be as far back as Costco goes; click again to look a year further.`);
  await closeBatch();
}));
$("pick").addEventListener("click", () => run(async () => {
  try {
    folder = await showDirectoryPicker({ id: "receipts", mode: "readwrite" });
  } catch (e) {
    if (e.name === "AbortError") return; // closed without choosing
    throw e;
  }
  await rememberFolder(folder);
  showFolder();
}));
$("open").addEventListener("click", () => chrome.tabs.create({ url: costco.ORDERS_PAGE }));
$("all").addEventListener("change", (e) => $("rows").querySelectorAll("input").forEach((b) => {
  // An order that can still change is only saved when ticked on its own.
  b.checked = e.target.checked && !found.find((r) => r.id === b.value)?.waiting;
}));
$("save").addEventListener("click", () => run(async () => {
  const picked = selected();
  // Chrome may ask again after a restart. It must come first, while the click still counts.
  if (folder && (await folder.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error(`No permission to write to ${folder.name}. Nothing was saved.`);
  const failed = [], odd = [];
  let saved = 0;
  const result = () => `Saved ${saved} to ${$("where").textContent}.${failed.length ? ` ${failed.length} not saved: ${failed.join("; ")}.` : ""}${odd.length ? ` Items don't add up to the total: ${odd.join("; ")}.` : ""}`;
  for (const row of picked) {
    let r = row;
    if (row.online) {
      say(`Getting order ${row.id}…`);
      const json = await ask(orders.detailsRequest(row.id)).catch((e) => {
        throw new Error(`${result()} Stopped at order ${row.id}: ${e.message}`);
      });
      await sleep(500);
      try {
        r = orders.normalizeOrder(orders.detailsFrom(json, row.id));
        if (r.total !== row.total) throw new Error("its total differs from Costco's list");
      } catch (e) {
        failed.push(`order ${row.id} of ${row.date}: ${e.message}`); // stays New, and keeps the From date back
        continue;
      }
      row.items_check = r.items_check;
      if (r.items_check === "mismatch") odd.push(`order ${row.id} of ${row.date}`);
    }
    const others = new Set(Object.entries(done).filter(([id]) => id !== r.id).map(([, d]) => d.file));
    const file = folder ? await writeReceipt(folder, r, others) : await downloadReceipt(chrome.downloads, r, others);
    done[r.id] = { file };
    saved++;
    await remember();
  }
  await closeBatch();
  say(unreadable.length ? `${result()} ${notSaved()}` : result(), failed.length + odd.length + unreadable.length > 0);
}));
$("have").addEventListener("click", () => run(async () => {
  for (const r of selected()) done[r.id] ??= { file: null };
  await remember();
  await closeBatch();
}));
// The only way past a receipt that never becomes readable; it was on screen until this click.
$("skip").addEventListener("click", () => run(async () => {
  const skipped = unreadable.length;
  unreadable = [];
  for (const key of Object.keys(checks.open)) if (key.startsWith("unreadable ")) delete checks.open[key];
  await remember();
  await closeBatch();
  say(`Went on without ${skipped} unreadable. Save those on Costco's page yourself.`);
}));
$("forget").addEventListener("click", () => run(async () => {
  for (const r of selected()) {
    delete done[r.id];
    checks.open[r.id] = r.date;
  }
  await remember();
}));

// Two of these tabs would send requests at the same time and overwrite each other's memory: the second one waits.
const buttons = [...document.querySelectorAll("button")];
buttons.forEach((b) => (b.disabled = true));
const start = $("status").textContent;
await new Promise((ok) => {
  let first = false;
  navigator.locks.request("app", () => {
    first = true;
    ok();
    return new Promise(() => {}); // held until this tab closes
  });
  setTimeout(() => first || say("Receipt Downloader is already open in another tab. Use that one, or close it.", true), 300);
});
say(start);

const stored = await chrome.storage.local.get(["costco", "checks", "olderTo", "version"]);
if (stored.version !== 2) {
  // Checks made before online orders existed didn't cover them: look at those periods again. Saved receipts stay known.
  Object.assign(stored, { version: 2, checks: restart(stored.checks ?? checks, today()), olderTo: null });
  await chrome.storage.local.set({ version: 2, checks: stored.checks, olderTo: null });
}
done = stored.costco ?? {};
checks = stored.checks ?? checks;
showFrom();
olderTo = stored.olderTo ?? null;
if (canPick()) {
  $("pick").hidden = false;
  folder = await loadFolder();
}
showFolder();
buttons.forEach((b) => (b.disabled = false));
