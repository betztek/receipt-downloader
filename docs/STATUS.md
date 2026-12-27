# Status

Updated: 2026-12-27

## Now

Version 0.1: Costco warehouse receipts to JSON files in `Downloads/Receipts` or a chosen folder, with memory of what's saved, and older receipts a year at a time. Works in Chromium against a fake Costco (`npm run e2e`). Not yet run on the real site.

## Next

- [ ] Fix what the first live run shows; replace "assumed" with "verified" in `docs/recon/costco.md`.
- [ ] Online orders, once the recon answers are in.
- [ ] Firefox: the manifest is prepared, nothing tested. A permanent install needs signing by Mozilla.
- [ ] Icons.

## Owner

- [ ] First live run on Windows: README → Install and Use. Report the status line and the State column, no receipt details in this repo.
- [ ] Recon: run the prompt in `docs/recon/costco.md` with Claude in Chrome and paste the answer in chat.

## Decided

- Old receipts as far back as the store goes, in small batches to avoid account trouble (owner, 2026-12-27).
- The user picks the save location (owner, 2026-12-27). Firefox lacks the picker ([bug 1909237](https://bugzilla.mozilla.org/show_bug.cgi?id=1909237)): Downloads there.

## Done (recent)

- 2026-12-27 First version, tests, CI.
