// File names and contents (docs/OUTPUT.md). Same receipt in, same bytes out: the receiving
// side recognizes a duplicate by its checksum, so nothing here may depend on the clock.

export const FOLDER = "Receipts";

/** `YYYY-MM-DD Merchant Receipt 123.45`, shared by the .json and the .pdf; ` 2`, ` 3` when that name belongs to another receipt. */
export function fileName(receipt, taken = new Set()) {
  const merchant = receipt.merchant.replace(/[^A-Za-z0-9 -]/g, "").trim();
  const kind = receipt.total < 0 ? "Refund" : "Receipt";
  const base = `${receipt.date} ${merchant} ${kind} ${Math.abs(receipt.total).toFixed(2)}`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

/** The JSON file: everything except the print rows, which hold the membership number. */
export const fileBody = ({ print, ...data }) => `${JSON.stringify(data, null, 2)}\n`;
