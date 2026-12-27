// Older receipts, one batch (about a year, four requests) per click, newest first.

const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** The batch ending on `to`, or on `today` when nothing has been fetched yet. */
export function batch(to, today) {
  const end = to ?? today;
  return { from: iso(Date.parse(end) - 359 * DAY), to: end };
}

/** Where the batch after this one ends. */
export const next = (b) => iso(Date.parse(b.from) - DAY);
