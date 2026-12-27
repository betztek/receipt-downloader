// Saving into a folder the user picked (File System Access API; Chrome and Edge, not Firefox).
import { fileBody, fileName } from "./output.js";

export const canPick = () => "showDirectoryPicker" in globalThis;

async function contents(dir, name) {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch (e) {
    if (e.name === "NotFoundError") return null;
    throw e;
  }
}

/** Writes the receipt and returns its file name. Never overwrites a different file; resolves once the browser has closed the file. */
export async function writeReceipt(dir, receipt, taken = new Set()) {
  const body = fileBody(receipt);
  const used = new Set(taken);
  for (;;) {
    const name = fileName(receipt, used);
    const there = await contents(dir, name);
    if (there === body) return name;
    if (there) { // an empty file is what a failed write leaves behind: reuse it
      used.add(name);
      continue;
    }
    const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    try {
      await out.write(body);
      await out.close();
    } catch (e) {
      await out.abort().catch(() => {});
      throw new Error(`Saving ${name} failed: ${e.message}`);
    }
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
