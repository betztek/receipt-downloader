// Turns print rows into a PDF: Letter pages, one receipt-wide column. Written by hand (PDF 1.4, built-in
// Helvetica) so the extension needs no library and the same receipt gives the same bytes.
//
// Rows: { cells: [{ x | right | middle, text, bold, wrap }] } with positions as a part of the column width,
// { center, bold, size }, { rule }, { gap }, { barcode }.
import { textWidth } from "./helvetica.js";
import { modules } from "./itf.js";

const PAGE = [612, 792], WIDTH = 288, LEFT = (PAGE[0] - WIDTH) / 2, TOP = 744, BOTTOM = 54;
const SIZE = 10, BARS = 46;

const f = (n) => +n.toFixed(2);
/** PDF string: Latin-1 only, brackets and backslashes escaped. */
const str = (s) => `(${s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, "\\$&")})`;
const put = (s, x, y, size = SIZE, bold = false) => `BT /${bold ? "F2" : "F1"} ${size} Tf ${f(x)} ${f(y)} Td ${str(s)} Tj ET`;

function wrap(s, width) {
  const out = [""];
  for (const word of s.split(/\s+/)) {
    const longer = `${out.at(-1)} ${word}`.trim();
    if (out.at(-1) && textWidth(longer, SIZE) > width) out.push(word);
    else out[out.length - 1] = longer;
  }
  return out;
}

/** { height, draw(y) } for a row; y is its top. */
function layout(row) {
  if (row.gap) return { height: row.gap, draw: () => [] };
  if (row.rule) return { height: 13, draw: (y) => [`0.6 G 0.5 w ${LEFT} ${f(y - 6)} m ${LEFT + WIDTH} ${f(y - 6)} l S`] };
  if (row.barcode) {
    const bars = modules(row.barcode);
    const unit = 1.2, x = (PAGE[0] - bars.length * unit) / 2;
    const rects = [...bars.matchAll(/1+/g)].map((m) => `${f(x + m.index * unit)} ${f(0)} ${f(m[0].length * unit)} ${BARS} re`);
    return { height: BARS + 4, draw: (y) => [`q 1 0 0 1 0 ${f(y - BARS)} cm ${rects.join(" ")} f Q`] };
  }
  if (row.center != null) {
    const size = row.size ?? SIZE;
    return { height: size * 1.4, draw: (y) => [put(row.center, (PAGE[0] - textWidth(row.center, size, row.bold)) / 2, y - size, size, row.bold)] };
  }
  const cells = row.cells.flatMap((c) => (c.wrap ? wrap(c.text, c.wrap * WIDTH) : [c.text]).map((text, line) => ({ ...c, text, line })));
  const lines = Math.max(...cells.map((c) => c.line)) + 1;
  return {
    height: lines * 14,
    draw: (y) => cells.filter((c) => c.text).map((c) => {
      const w = textWidth(c.text, SIZE, c.bold);
      const x = c.right != null ? c.right * WIDTH - w : c.middle != null ? c.middle * WIDTH - w / 2 : c.x * WIDTH;
      return put(c.text, LEFT + x, y - SIZE - c.line * 14, SIZE, c.bold);
    }),
  };
}

/** PDF bytes for a receipt's print rows. */
export function receiptPdf({ print }) {
  const pages = [[]];
  let y = TOP;
  for (const { height, draw } of print.map(layout)) {
    if (y - height < BOTTOM) {
      pages.push([]);
      y = TOP;
    }
    pages.at(-1).push(...draw(y));
    y -= height;
  }
  pages.forEach((p, i) => p.push(put(`Copy made by Receipt Downloader from the store's online receipt data. Page ${i + 1} of ${pages.length}`, LEFT, 34, 6.5)));

  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  const font = (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    font("Helvetica"), font("Helvetica-Bold"),
    ...pages.flatMap((p, i) => {
      const body = p.join("\n");
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.join(" ")}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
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
