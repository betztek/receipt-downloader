import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../extension/lib/costco.js";
import { writeReceipt } from "../extension/lib/folder.js";
import { fileBody } from "../extension/lib/output.js";
import { receiptPdf } from "../extension/lib/pdf.js";
import { sale } from "./synthetic.js";

const BASE = "2026-01-05 Costco Receipt 25.31";
const NAME = `${BASE}.json`, PDF = `${BASE}.pdf`;
/** The few calls of a FileSystemDirectoryHandle that we use, over a Map. */
const fakeDir = (files, failWrite = false) => ({
  async getFileHandle(name, { create = false } = {}) {
    if (!files.has(name)) {
      if (!create) throw new DOMException("none", "NotFoundError");
      files.set(name, "");
    }
    return {
      getFile: async () => ({ size: files.get(name).length, text: async () => files.get(name), arrayBuffer: async () => Uint8Array.from(files.get(name)).buffer }),
      createWritable: async () => {
        let body = "";
        return {
          write: async (s) => { if (failWrite) throw new Error("disk full"); body = s; },
          close: async () => { files.set(name, body); },
          abort: async () => {},
        };
      },
    };
  },
});
const receipt = normalize(sale());

test("writes the file and returns its name", async () => {
  const files = new Map();
  assert.equal(await writeReceipt(fakeDir(files), receipt), BASE);
  assert.equal(files.get(NAME), fileBody(receipt));
  assert.deepEqual(files.get(PDF), receiptPdf(receipt));
});
test("someone else's PDF is never overwritten either", async () => {
  const files = new Map([[PDF, "mine"]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), `${BASE} 2`);
  assert.equal(files.get(PDF), "mine");
});
test("the same receipt already there is left alone", async () => {
  const files = new Map([[NAME, fileBody(receipt)], [PDF, "from an earlier version"]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), BASE);
  assert.equal(files.size, 2);
  assert.equal(files.get(PDF), "from an earlier version");
});
test("a different file with that name is never overwritten", async () => {
  const files = new Map([[NAME, "something else"]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), `${BASE} 2`);
  assert.equal(files.get(NAME), "something else");
  assert.ok(files.has(`${BASE} 2.pdf`));
});
test("when only the .json failed, a retry completes the pair instead of making a second one", async () => {
  const files = new Map([[PDF, receiptPdf(receipt)], [NAME, ""]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), BASE);
  assert.deepEqual([...files.keys()].sort(), [NAME, PDF]);
});
test("a failed write is an error", async () => {
  await assert.rejects(writeReceipt(fakeDir(new Map(), true), receipt), /disk full/);
});
test("after a failed write left an empty file, a retry uses the same name", async () => {
  const files = new Map([[NAME, ""]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), BASE);
  assert.equal(files.get(NAME), fileBody(receipt));
});
