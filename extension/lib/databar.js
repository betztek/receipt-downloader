// GS1 DataBar Expanded (ISO/IEC 24724), only for Costco's return code: (98)21 + an 18-digit order number.
// That is always 22 digits: 8 characters of 17 modules around 4 finder patterns, 200 modules in all.

const FINDERS = { A: [1, 8, 4, 1, 1], C: [3, 4, 6, 1, 1], B: [3, 6, 4, 1, 1], D: [3, 2, 8, 1, 1] };
const SEQUENCE = ["A", "C", "B", "D"]; // for 4 finder patterns; every second one is mirrored
const VALUE = { A: 0, B: 1, C: 2, D: 3 };
// [first value, modules in odd elements, widest odd, widest even, number of even patterns]
const GROUPS = [[0, 12, 7, 2, 4], [348, 10, 5, 4, 20], [1388, 8, 4, 5, 52], [2948, 6, 3, 6, 104], [3988, 4, 1, 8, 204]];

/** Number of ways to divide `n` modules over `elements` elements, each 1 to `widest` wide. */
function ways(n, elements, widest) {
  if (elements === 0) return n === 0 ? 1 : 0;
  let sum = 0;
  for (let w = 1; w <= Math.min(widest, n); w++) sum += ways(n - w, elements - 1, widest);
  return sum;
}

/** The `value`-th division of `n` modules over 4 elements; `narrow` = at least one element must be 1 wide. */
function widths(value, n, widest, narrow) {
  const out = [];
  let hasNarrow = !narrow;
  for (let left = 3; left > 0; left--) {
    for (let w = 1; ; w++) {
      const rest = n - w, ok = hasNarrow || w === 1;
      let count = ways(rest, left, widest);
      if (!ok) count -= ways(rest - left, left, widest - 1); // those without a 1
      if (value < count) {
        out.push(w);
        n = rest;
        hasNarrow = ok;
        break;
      }
      value -= count;
    }
  }
  return [...out, n];
}

/** A 12-bit value as 8 element widths. */
function character(value) {
  const [first, oddModules, widestOdd, widestEven, evens] = GROUPS.findLast((g) => value >= g[0]);
  const odd = widths(Math.floor((value - first) / evens), oddModules, widestOdd, true);
  const even = widths((value - first) % evens, 17 - oddModules, widestEven, false);
  return odd.flatMap((w, i) => [w, even[i]]);
}

/** "(98)21…" -> "1" = bar, "0" = space, one character per module, starting with the one-module space. */
export function modules(text) {
  const digits = /^\(98\)(21\d{18})$/.exec(text)?.[1];
  if (!digits) throw new Error("Can't make a return barcode of this order number");
  // No linked symbol (0), general data (00), length (even number of characters 0, up to 14 characters 0), then digit pairs of 7 bits, padding.
  const pairs = `98${digits}`.match(/../g).map(([a, b]) => (11 * a + +b + 8).toString(2).padStart(7, "0"));
  const bits = `00000${pairs.join("")}`.padEnd(84, "00100");
  const data = bits.match(/.{12}/g).map((b) => character(parseInt(b, 2)));

  let sum = 0;
  data.forEach((widthsOf, i) => {
    const position = i + 1; // the check character comes first
    const finder = position >> 1, right = position % 2;
    const row = 4 * VALUE[SEQUENCE[finder]] + (finder % 2 ? 2 : 0) + right - 1;
    let weight = 1;
    for (let k = 0; k < 8 * row; k++) weight = (weight * 3) % 211;
    for (const w of widthsOf) {
      sum += w * weight;
      weight = (weight * 3) % 211;
    }
  });
  const all = [character(211 * (data.length + 1 - 4) + (sum % 211)), ...data];

  const elements = [1, 1];
  SEQUENCE.forEach((name, i) => {
    const finder = FINDERS[name];
    elements.push(...all[2 * i], ...(i % 2 ? [...finder].reverse() : finder), ...[...all[2 * i + 1]].reverse());
  });
  elements.push(1, 1);
  return elements.map((w, i) => String(i % 2).repeat(w)).join("");
}

export function returnCode(orderNumber) {
  if (!/^\d{1,18}$/.test(orderNumber)) throw new Error("Can't make a return barcode of this order number");
  return `(98)21${orderNumber.padStart(18, "0")}`;
}
