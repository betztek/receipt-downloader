import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../extension/lib/costco.js";
import { downloadReceipt } from "../extension/lib/downloads.js";
import { sale } from "./synthetic.js";

const BASE = "2026-01-05 Costco Receipt 25.31";
const receipt = normalize(sale());
/** The calls of chrome.downloads that we use; renames like the browser when a name is in use. */
const fakeBrowser = (disk, fail = () => false) => {
  const items = [];
  return {
    async download({ filename }) {
      let name = filename;
      for (let n = 1; disk.has(name); n++) name = filename.replace(/(\.\w+)$/, ` (${n})$1`);
      const bad = fail(name);
      if (!bad) disk.add(name);
      items.push({ name, filename: `C:\\Users\\x\\Downloads\\${name.replace("/", "\\")}`, state: bad ? "interrupted" : "complete", error: bad ? "FILE_NO_SPACE" : undefined });
      return items.length - 1;
    },
    search: async ({ id }) => [items[id]],
    removeFile: async (id) => { disk.delete(items[id].name); },
  };
};

test("saves both files under one name", async () => {
  const disk = new Set();
  assert.equal(await downloadReceipt(fakeBrowser(disk), receipt), BASE);
  assert.deepEqual([...disk].sort(), [`Receipts/${BASE}.json`, `Receipts/${BASE}.pdf`]);
});
for (const ext of ["pdf", "json"]) {
  test(`another receipt's .${ext} with that name: both files move to the next name`, async () => {
    const disk = new Set([`Receipts/${BASE}.${ext}`]);
    assert.equal(await downloadReceipt(fakeBrowser(disk), receipt), `${BASE} 2`);
    assert.deepEqual([...disk].sort(), [`Receipts/${BASE} 2.json`, `Receipts/${BASE} 2.pdf`, `Receipts/${BASE}.${ext}`].sort());
  });
}
test("something that renames every download is an error, not an endless retry", async () => {
  const disk = new Set(), browser = fakeBrowser(disk);
  const search = browser.search;
  browser.search = async (q) => (await search(q)).map((i) => ({ ...i, filename: "other.bin" }));
  await assert.rejects(downloadReceipt(browser, receipt), /another name/);
  assert.equal(disk.size, 0);
});
test("when the .json fails, its .pdf doesn't stay behind and it's an error", async () => {
  const disk = new Set();
  await assert.rejects(downloadReceipt(fakeBrowser(disk, (n) => n.endsWith(".json")), receipt), /FILE_NO_SPACE/);
  assert.equal(disk.size, 0);
});
