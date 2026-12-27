import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../extension/lib/costco.js";
import { writeReceipt } from "../extension/lib/folder.js";
import { fileBody } from "../extension/lib/output.js";
import { sale } from "./synthetic.js";

const NAME = "2026-01-05 Costco Receipt 25.31.json";
/** The few calls of a FileSystemDirectoryHandle that we use, over a Map. */
const fakeDir = (files, failWrite = false) => ({
  async getFileHandle(name, { create = false } = {}) {
    if (!files.has(name)) {
      if (!create) throw new DOMException("none", "NotFoundError");
      files.set(name, "");
    }
    return {
      getFile: async () => ({ text: async () => files.get(name) }),
      createWritable: async () => {
        let body = "";
        return {
          write: async (s) => { if (failWrite) throw new Error("disk full"); body += s; },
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
  assert.equal(await writeReceipt(fakeDir(files), receipt), NAME);
  assert.equal(files.get(NAME), fileBody(receipt));
});
test("the same receipt already there is left alone", async () => {
  const files = new Map([[NAME, fileBody(receipt)]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), NAME);
  assert.equal(files.size, 1);
});
test("a different file with that name is never overwritten", async () => {
  const files = new Map([[NAME, "something else"]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), "2026-01-05 Costco Receipt 25.31 2.json");
  assert.equal(files.get(NAME), "something else");
});
test("a failed write is an error", async () => {
  await assert.rejects(writeReceipt(fakeDir(new Map(), true), receipt), /disk full/);
});
test("after a failed write left an empty file, a retry uses the same name", async () => {
  const files = new Map([[NAME, ""]]);
  assert.equal(await writeReceipt(fakeDir(files), receipt), NAME);
  assert.equal(files.get(NAME), fileBody(receipt));
});
