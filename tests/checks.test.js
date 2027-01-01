import assert from "node:assert/strict";
import { test } from "node:test";
import { afterCheck, restart, startDate } from "../extension/lib/checks.js";

const none = { last: null, open: {} };
test("the first check starts 90 days back", () => assert.equal(startDate(none, "2026-12-29"), "2026-09-30"));
test("later checks start 30 days before the last one", () => {
  const s = afterCheck(none, { from: "2026-09-30", today: "2026-12-29", open: {} });
  assert.equal(startDate(s, "2027-01-20"), "2026-11-29");
});
test("an unsaved receipt holds the date back until it's handled", () => {
  const s = afterCheck(none, { from: "2026-09-30", today: "2026-12-29", open: { a: "2026-10-05", b: "2026-12-20" } });
  assert.equal(startDate(s, "2027-01-20"), "2026-10-05");
  delete s.open.a;
  assert.equal(startDate(s, "2027-01-20"), "2026-11-29");
});
test("a check replaces what it covered and keeps what's older", () => {
  const s = { last: "2026-12-01", open: { old: "2026-08-01", covered: "2026-11-15" } };
  assert.deepEqual(afterCheck(s, { from: "2026-11-01", today: "2026-12-29", open: { n: "2026-12-28" } }).open, { old: "2026-08-01", n: "2026-12-28" });
});
test("checking from a later date by hand doesn't skip the days before it", () => {
  const s = { last: "2026-10-01", open: {} };
  const after = afterCheck(s, { from: "2026-12-20", today: "2026-12-29", open: {} });
  assert.equal(startDate(after, "2026-12-29"), "2026-09-01");
});
test("a start date chosen by hand on the first check is respected", () => {
  const after = afterCheck(none, { from: "2026-12-20", today: "2026-12-29", open: {} });
  assert.equal(startDate(after, "2026-12-29"), "2026-11-29");
});
test("a computer clock that was ahead doesn't push the start into the future", () => {
  assert.equal(startDate({ last: "2030-01-01", open: {} }, "2026-12-29"), "2026-11-29");
});
test("starting over for a new kind of receipt looks back 90 days, or further if the last check was longer ago", () => {
  assert.equal(startDate(restart({ last: "2026-12-29", open: {} }, "2026-12-29"), "2026-12-29"), "2026-09-30");
  assert.equal(startDate(restart({ last: "2026-06-30", open: {} }, "2026-12-29"), "2026-12-29"), "2026-05-31");
  assert.equal(startDate(restart({ last: "2026-12-29", open: { a: "2026-01-01" } }, "2026-12-29"), "2026-12-29"), "2026-01-01");
  assert.equal(startDate(restart({ last: null, open: {} }, "2026-12-29"), "2026-12-29"), "2026-09-30");
});
