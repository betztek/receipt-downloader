import * as costco from "./lib/costco.js";
import { FOLDER, fileBody, fileName } from "./lib/output.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// { [receipt id]: { file } }; file is null for "I already have this"
let done = {};
let found = [];

const say = (msg, error = false) => {
  $("status").textContent = msg;
  $("status").classList.toggle("error", error);
};

async function costcoTab() {
  // Firefox lets the user withhold site access; asking again is a no-op once it's granted.
  if (!(await chrome.permissions.request({ origins: [costco.SITE] }))) throw new Error("No permission to read costco.com");
  const [tab] = await chrome.tabs.query({ url: costco.SITE });
  if (!tab) throw new Error("No Costco tab is open. Open the orders page, sign in, then check again.");
  return tab.id;
}

async function check(from, to) {
  const tabId = await costcoTab();
  const byId = new Map();
  for (const [start, end] of costco.windows(from, to)) {
    say(`Checking ${start} to ${end}…`);
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, func: costco.requestInPage, args: [costco.receiptsRequest(start, end)],
    });
    if (result?.error === "signed-out") throw new Error("Costco says you're signed out. Open the orders page, sign in, then check again.");
    if (!result?.json) throw new Error(result?.error ?? "The Costco tab gave no answer. Reload it and try again.");
    for (const r of costco.receiptsFrom(result.json).map(costco.normalize)) byId.set(r.id, r);
    await sleep(500); // one request at a time, unhurried
  }
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function render() {
  $("results").hidden = !found.length;
  $("rows").replaceChildren(...found.map((r) => {
    const tr = document.createElement("tr");
    const box = Object.assign(document.createElement("input"), { type: "checkbox", value: r.id, checked: !done[r.id] });
    box.setAttribute("aria-label", `Select ${r.date} ${r.total.toFixed(2)}`);
    const state = !done[r.id] ? "New" : done[r.id].file ? "Saved" : "Already have";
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
const remember = () => chrome.storage.local.set({ costco: done });

/** Resolves when the file is on disk, so a cancelled or failed save never counts as saved. */
async function save(name, body) {
  const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
  try {
    const id = await chrome.downloads.download({ url, filename: `${FOLDER}/${name}`, conflictAction: "uniquify", saveAs: false });
    for (;;) {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === "complete") return;
      if (!item || item.state === "interrupted") throw new Error(`Saving ${name} failed${item?.error ? `: ${item.error}` : ""}`);
      await sleep(100);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
    found = await check(from, new Date().toLocaleDateString("en-CA"));
    await chrome.storage.local.set({ from });
    say(`${found.length} receipts, ${found.filter((r) => !done[r.id]).length} new.`);
  });
});
$("open").addEventListener("click", () => chrome.tabs.create({ url: costco.ORDERS_PAGE }));
$("all").addEventListener("change", (e) => $("rows").querySelectorAll("input").forEach((b) => (b.checked = e.target.checked)));
$("save").addEventListener("click", () => run(async () => {
  const picked = selected();
  for (const r of picked) {
    const others = Object.entries(done).filter(([id]) => id !== r.id).map(([, d]) => d.file);
    const file = fileName(r, new Set(others));
    await save(file, fileBody(r));
    done[r.id] = { file };
    await remember();
  }
  say(`Saved ${picked.length} to Downloads/${FOLDER}.`);
}));
$("have").addEventListener("click", () => run(async () => {
  for (const r of selected()) done[r.id] ??= { file: null };
  await remember();
}));
$("forget").addEventListener("click", () => run(async () => {
  for (const r of selected()) delete done[r.id];
  await remember();
}));

const stored = await chrome.storage.local.get(["costco", "from"]);
done = stored.costco ?? {};
$("from").value = stored.from ?? new Date(Date.now() - 90 * 864e5).toLocaleDateString("en-CA");
