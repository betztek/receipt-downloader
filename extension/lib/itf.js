// Interleaved 2 of 5 barcodes (ISO/IEC 16390): digits in pairs, the first in the bars, the second in the spaces.
const WIDE = ["00110", "10001", "01001", "11000", "00101", "10100", "01100", "00011", "10010", "01010"]; // 1 = wide

/** "1" = bar, "0" = space, one character per module; wide is three times narrow, as on Costco's page. */
export function modules(digits) {
  if (!/^(\d\d)+$/.test(digits)) throw new Error("Can't make a barcode of this receipt number");
  const pairs = digits.match(/\d\d/g).map(([a, b]) =>
    [0, 1, 2, 3, 4].map((i) => (WIDE[a][i] === "1" ? "111" : "1") + (WIDE[b][i] === "1" ? "000" : "0")).join(""));
  return `1010${pairs.join("")}11101`;
}
