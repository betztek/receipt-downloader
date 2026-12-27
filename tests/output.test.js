import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../extension/lib/costco.js";
import { fileBody, fileName } from "../extension/lib/output.js";
import { refund, sale } from "./synthetic.js";

test("file names", () => {
  assert.equal(fileName(normalize(sale())), "2026-01-05 Costco Receipt 25.31.json");
  assert.equal(fileName(normalize(refund())), "2026-01-05 Costco Refund 9.99.json");
});
test("same day and total gets a number", () => {
  const taken = new Set(["2026-01-05 Costco Receipt 25.31.json", "2026-01-05 Costco Receipt 25.31 2.json"]);
  assert.equal(fileName(normalize(sale()), taken), "2026-01-05 Costco Receipt 25.31 3.json");
});
test("only characters that are safe everywhere", () => {
  assert.match(fileName({ ...normalize(sale()), merchant: "O'Neil & Co: 1/2" }), /^[A-Za-z0-9 .-]+$/);
});
test("the same receipt always gives the same bytes", () => assert.equal(fileBody(normalize(sale())), fileBody(normalize(sale()))));
