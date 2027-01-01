import assert from "node:assert/strict";
import { test } from "node:test";
import { batch, next } from "../extension/lib/backfill.js";
import { windows } from "../extension/lib/costco.js";

const TODAY = "2026-12-27";
test("the first batch ends today and takes four requests", () => {
  const b = batch(null, TODAY);
  assert.equal(b.to, TODAY);
  assert.equal(windows(b.from, b.to).length, 4);
});
test("batches join on a shared day", () => {
  const a = batch(null, TODAY);
  const b = batch(next(a), TODAY);
  assert.equal(b.to, a.from);
  assert.equal(windows(b.from, b.to).length, 4);
});
