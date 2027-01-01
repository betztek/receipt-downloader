// Saving through the browser's downloads, into Downloads/Receipts.
import { FOLDER, fileBody, fileName } from "./output.js";
import { receiptPdf } from "./pdf.js";

/** Resolves with { id, renamed } once the file is on disk, so a cancelled or failed save never counts as saved. */
async function save(downloads, name, body, type) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  try {
    const id = await downloads.download({ url, filename: `${FOLDER}/${name}`, conflictAction: "uniquify", saveAs: false });
    for (;;) {
      const [item] = await downloads.search({ id });
      if (item?.state === "complete") return { id, renamed: item.filename.split(/[\\/]/).at(-1) !== name };
      if (!item || item.state === "interrupted") throw new Error(`Saving ${name} failed${item?.error ? `: ${item.error}` : ""}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Saves the receipt's .pdf and .json and returns their shared name. The browser renames a file when its name is in
 * use; then this takes back what it just saved and tries the next name, so a .json never sits beside another receipt's .pdf.
 */
export async function downloadReceipt(downloads, receipt, taken = new Set()) {
  const used = new Set(taken);
  for (let tries = 0; tries < 20; tries++) {
    const name = fileName(receipt, used);
    const mine = [];
    const undo = () => Promise.all(mine.map((id) => downloads.removeFile(id).catch(() => {})));
    try {
      const pdf = await save(downloads, `${name}.pdf`, receiptPdf(receipt), "application/pdf");
      mine.push(pdf.id);
      if (!pdf.renamed) {
        const json = await save(downloads, `${name}.json`, fileBody(receipt), "application/json");
        mine.push(json.id);
        if (!json.renamed) return name;
      }
    } catch (e) {
      await undo();
      throw e;
    }
    await undo();
    used.add(name);
  }
  throw new Error(`The browser keeps saving ${fileName(receipt, taken)} under another name. Choose a folder instead, or turn off other download tools.`);
}
