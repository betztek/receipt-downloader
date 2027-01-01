// Saving into a folder the user picked (File System Access API; Chrome and Edge, not Firefox).
import { fileBody, fileName } from "./output.js";
import { receiptPdf } from "./pdf.js";

export const canPick = () => "showDirectoryPicker" in globalThis;

async function existing(dir, name) {
  try {
    return await (await dir.getFileHandle(name)).getFile();
  } catch (e) {
    if (e.name === "NotFoundError") return null;
    throw e;
  }
}

async function write(dir, name, body) {
  const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
  try {
    await out.write(body);
    await out.close();
  } catch (e) {
    await out.abort().catch(() => {});
    throw new Error(`Saving ${name} failed: ${e.message}`);
  }
}

async function sameBytes(file, bytes) {
  const there = new Uint8Array(await file.arrayBuffer());
  return there.length === bytes.length && there.every((b, i) => b === bytes[i]);
}

/** Writes the receipt's .json and .pdf and returns their shared name. Never overwrites a different file; resolves once the browser has closed both files. */
export async function writeReceipt(dir, receipt, taken = new Set()) {
  const body = fileBody(receipt), print = receiptPdf(receipt);
  const used = new Set(taken);
  for (;;) {
    const name = fileName(receipt, used);
    // An empty file is what a failed write leaves behind: treat it as not there.
    const json = await existing(dir, `${name}.json`);
    const pdf = await existing(dir, `${name}.pdf`);
    const same = !!json?.size && (await json.text()) === body;
    // This receipt's own .pdf without its .json: an earlier save that failed halfway.
    const half = !json?.size && !!pdf?.size && (await sameBytes(pdf, print));
    if (!same && !half && (json?.size || pdf?.size)) {
      used.add(name);
      continue;
    }
    // PDF first: a .json then always has its .pdf beside it.
    if (!pdf?.size) await write(dir, `${name}.pdf`, print);
    if (!same) await write(dir, `${name}.json`, body);
    return name;
  }
}

// chrome.storage can't hold a folder handle; IndexedDB can.
const wait = (req) => new Promise((ok, no) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => no(req.error);
});
async function store(mode) {
  const open = indexedDB.open("folder", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("handles");
  return (await wait(open)).transaction("handles", mode).objectStore("handles");
}
export const loadFolder = async () => (await wait((await store("readonly")).get("dir"))) ?? null;
export const rememberFolder = async (dir) => wait((await store("readwrite")).put(dir, "dir"));
