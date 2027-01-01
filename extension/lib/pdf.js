// A printable copy of a receipt: Letter pages, one column, barcode at the end. Written by hand
// (PDF 1.4, built-in Courier) so the extension needs no library and the same receipt gives the same bytes.
import { modules } from "./itf.js";

const PAGE = [612, 792], COLS = 48, SIZE = 10, LINE = 13; // points; Courier is 0.6 of its size wide
const LEFT = (PAGE[0] - COLS * SIZE * 0.6) / 2, TOP = 730, BOTTOM = 60, BARCODE_SPACE = 110;

const money = (n) => (n < 0 ? "-" : "") + Math.abs(n).toFixed(2);
const center = (s) => " ".repeat(Math.max(0, Math.floor((COLS - s.length) / 2))) + s;
const row = (left, right) => `${left.slice(0, COLS - right.length - 1).padEnd(COLS - right.length)}${right}`;
/** PDF string: Latin-1 only, brackets and backslashes escaped. */
const str = (s) => `(${s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, "\\$&")})`;

function wrap(s, width) {
  const out = [""];
  for (const word of s.split(" ").flatMap((w) => w.match(new RegExp(`.{1,${width}}`, "g")) ?? [])) {
    const longer = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (longer.length <= width) out[out.length - 1] = longer;
    else out.push(word);
  }
  return out;
}

function lines(r) {
  const rule = "-".repeat(COLS);
  const out = [center(r.merchant.toUpperCase()), ...[r.location, r.address].filter(Boolean).flatMap((s) => wrap(s, COLS)).map(center),
    center([`${r.date} ${r.time ?? ""}`.trim(), r.store_reference].filter(Boolean).join("   ")), ...(r.total < 0 ? [center("REFUND")] : []), rule];
  for (const i of r.items) {
    const amount = `${money(i.amount)} ${i.tax_flag || " "}`;
    const [first, ...rest] = wrap(`${i.sku} ${i.discount_for ? `DISCOUNT ${i.description}` : i.description}`.trim(), COLS - 12);
    out.push(row(first, amount), ...rest.map((s) => `  ${s}`));
    if (i.fuel) out.push(`  ${i.fuel.quantity} ${i.fuel.unit} ${i.fuel.grade} @ ${i.unit_price}`);
    else if (Math.abs(i.quantity ?? 1) !== 1) out.push(`  quantity ${i.quantity}`);
  }
  out.push(rule);
  if (r.subtotal != null) out.push(row("SUBTOTAL", `${money(r.subtotal)}  `));
  out.push(row("TAX", `${money(r.tax)}  `), row("TOTAL", `${money(r.total)}  `), rule);
  for (const p of r.payments) out.push(row([p.method, p.card_last4 && `card ending ${p.card_last4}`].filter(Boolean).join(" "), `${money(p.amount)}  `));
  if (r.items_sold != null) out.push(rule, row("ITEMS SOLD", `${r.items_sold}  `));
  if (r.instant_savings) out.push(row("INSTANT SAVINGS", `${money(r.instant_savings)}  `));
  return out;
}

/** Barcode with the receipt number under it, or only the number where the store shows no barcode. */
function ending(r, y) {
  if (!r.barcode) return put(center(r.id), y);
  const bars = modules(r.barcode.text);
  const unit = Math.min(1.5, (PAGE[0] - 72) / (bars.length + 20)); // 10 modules of white on each side
  const x = (PAGE[0] - bars.length * unit) / 2;
  const f = (n) => +n.toFixed(3);
  const rects = [...bars.matchAll(/1+/g)].map((m) => `${f(x + m.index * unit)} ${y} ${f(m[0].length * unit)} 54 re`);
  return `${rects.join(" ")} f\n${put(center(r.id), y - 15)}`;
}
const put = (s, y) => `BT /F1 ${SIZE} Tf ${LEFT} ${y} Td ${str(s)} Tj ET`;
const note = (s, y) => `BT /F1 7 Tf ${LEFT} ${y} Td ${str(s)} Tj ET`;

/** PDF bytes for a receipt in the common format. */
export function receiptPdf(r) {
  const pages = [[]];
  let y = TOP;
  const need = (h) => {
    if (y - h >= BOTTOM) return;
    pages.push([]);
    y = TOP;
  };
  for (const s of lines(r)) {
    need(LINE);
    pages.at(-1).push(put(s, y));
    y -= LINE;
  }
  need(BARCODE_SPACE);
  pages.at(-1).push(ending(r, y - 70));
  pages.forEach((p, i) => p.push(note(`Made by Receipt Downloader from the store's online receipt data. Page ${i + 1} of ${pages.length}`, 36)));

  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
    ...pages.flatMap((p, i) => {
      const body = p.join("\n");
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.join(" ")}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
        `<< /Length ${body.length} >>\nstream\n${body}\nendstream`];
    }),
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0)); // every character is Latin-1, so one byte each
}
