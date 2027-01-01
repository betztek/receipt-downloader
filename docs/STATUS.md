# Status

Updated: 2027-01-01

## Now

Version 0.1: Costco warehouse receipts to PDF and JSON files in `Downloads/Receipts` or a chosen folder, with memory of what's saved, and older receipts a year at a time. Works in Chromium against a fake Costco (`npm run e2e`). Not yet run on the real site.

## Next session

1. Waiting on the owner's live run and the recon answer (Owner). Start from those: check the parser against the real answers, privately, before any new feature.
2. Then online orders. If the phone turns out to be the owner's main device, Android goes first (asked 2026-12-29, not answered).
3. Open questions: keep gas receipts? A second Costco login in the household?

## Next

- [ ] Fix what the first live run shows; replace "assumed" with "verified" in `docs/recon/costco.md`.
- [ ] Online orders, once the recon answers are in.
- [ ] Firefox: the manifest is prepared, nothing tested. A permanent install needs signing by Mozilla.
- [ ] Firefox for Android (owner asked, 2026-12-29), after the desktop version works on the real site. The `downloads` API is gone there (MDN compatibility data 8.1.14: removed in 79) and there is no folder picker, so saving needs another way: a download link with one zip per batch, or an upload to the user's cloud drive. Firefox 153+ has a [Default download location](https://support.mozilla.org/en-US/kb/downloads-firefox-android) setting for all downloads; the owner has an app that syncs a folder to a cloud drive, so the zip is the likely choice. Test on the phone: does the setting apply to downloads started from an extension page? A link gives no sign that the save finished, so the user would have to confirm it. Needs a build signed by Mozilla and a phone to test on.
- [ ] PDF: add what a printed receipt still lacks (city, member number, register), once recon says which fields hold it.
- [ ] Icons.

## Owner

- [ ] First live run on Windows: first try (2027-01-01) stopped at "Cannot access contents of the page", reproduced with a sleeping or still-arriving Costco tab and fixed; retry pending. README → Install and Use. Report the status line and the State column, no receipt details in this repo.
- [ ] Scan the barcode of a printed PDF and of the same receipt on Costco's page with a phone scanner app: same number? (Do this before relying on the PDF for a return.)
- [ ] Recon: run the prompt in `docs/recon/costco.md` with Claude in Chrome; paste the answer and attach `costco-capture.json` in the private chat (real data is fine there, never here; owner, 2026-12-27).

## Decided

- Old receipts as far back as the store goes, in small batches to avoid account trouble (owner, 2026-12-27).
- The user picks the save location (owner, 2026-12-27). Firefox lacks the picker ([bug 1909237](https://bugzilla.mozilla.org/show_bug.cgi?id=1909237)): Downloads there.
- Each receipt also as a printable PDF with its barcode, for returns and claims; JSON stays for processing (owner, 2026-12-27).
- The From date sets itself (owner, 2026-12-29); rule in `extension/lib/checks.js`.

## Dead ends

- HAR export for recon: Costco's token sits in a custom header that Chrome's sanitized export may keep. The capture script in `docs/recon/costco.md` replaces it.
- `launchWebAuthFlow` for a cloud-drive sign-in on Android: not available there (MDN compatibility data 8.1.14).

## Done (recent)

- 2027-01-01 Wakes or waits for a Costco tab Chrome would refuse.
- 2026-12-29 Automatic From date.
- 2026-12-27 First version, tests, CI; chosen folder, older receipts, PDF with barcode.
