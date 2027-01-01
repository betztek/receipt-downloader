// Where the next check starts, so that no receipt falls between two checks.
// State: { last: day of the last check without a gap before it, open: { [key]: date } still to be handled }.

const DAY = 864e5;
const back = (day, n) => new Date(Date.parse(day) - n * DAY).toISOString().slice(0, 10);
const earliest = (days) => days.reduce((a, b) => (b < a ? b : a));

/** 30 days before the last check, for receipts the store posts late; earlier if something older is still open. */
export function startDate({ last, open }, today) {
  const usual = last ? back(earliest([last, today]), 30) : back(today, 90);
  return earliest([usual, ...Object.values(open)]);
}

/** State after a complete check of `from` to `today` that left `open` to be handled. */
export function afterCheck(state, { from, today, open }) {
  const older = Object.entries(state.open).filter(([, date]) => date < from);
  const gap = state.last && from > startDate({ last: state.last, open: {} }, today);
  return { last: gap ? state.last : today, open: { ...Object.fromEntries(older), ...open } };
}

/** State for when checks start to cover a new kind of receipt: 90 days back, or from where the next check would have started if that is earlier. */
export function restart({ last, open }, today) {
  const from = earliest([back(today, 90), startDate({ last, open: {} }, today)]);
  return { last: back(from, -30), open };
}
