# receipt-downloader: notes for Claude

Browser extension that saves the user's own store receipts as files.
This repo is public. Mistakes here leak private purchases or sign-in tokens, or skip a receipt without anyone noticing.

Conventions: betztek/dev-conventions `CONVENTIONS.md` @ `ff97ef7`. This file wins where they differ.

## Session start

1. `git pull`. Read `docs/STATUS.md`.
2. Run the checks in Commands (the fast suite if the full one is slow) and report the
   result. Skip if the repo has none.
3. List open PRs: `gh api 'repos/betztek/receipt-downloader/pulls?state=open' --jq '.[]|[.number,.title]|@tsv'`.
   Report each, with its `ci-ok` state on the current head once CI exists, before
   other work.
   Never merge one without the owner's ask.
4. Repo hygiene: `gh api repos/betztek/receipt-downloader --jq
   '[.delete_branch_on_merge,.allow_squash_merge,.allow_rebase_merge]|@tsv'` must be
   `true false false`. List branches with commits not on `main` and no open PR.
   Before calling one stranded, check for a merged PR from it: `gh api
   'repos/betztek/receipt-downloader/pulls?state=closed&head=betztek:<branch>' --jq
   '.[]|select(.merged_at)|.head.sha'`. That SHA equal to the branch tip means it was
   squash-merged: clutter, not stranded. Report stranded work and clutter in "Needs
   you"; don't touch other sessions' branches.
5. Propose the next step from STATUS.

## Commands

```
npm test                    # unit tests (node, no install needed) and the git hook's tests
npm run e2e [-- SHOT.png]   # the real extension in Chromium against a fake store; needs Playwright, not in CI
```

Checks pass before a PR is marked ready. A work-in-progress commit pushed with
failing checks says so in its message.

## Hard rules

- Nothing personal in this repo, its PRs or issues: no real receipts, amounts, addresses, order, card or membership numbers, no tokens, no names of the owner's private repos or folders. Fixtures are synthetic (`tests/synthetic.js`). Real samples stay outside the repo.
- The store's sign-in token is used only inside the store's tab and never returned, stored, logged or saved.
- Read-only at the store: no request that changes an order or account. Requests only after a click, one at a time.
- A receipt that can't be read is an error on screen, never skipped. It counts as saved only when the browser reports the download complete.
- `docs/OUTPUT.md` is a contract with outside readers: a breaking change bumps `schema`. Output stays byte-for-byte the same for the same receipt.
- Copy code from other projects only if their license allows it, with credit. Facts about a store's API go in `docs/recon/<store>.md`, marked verified or assumed.

## Working rules

- The owner works from a phone. Claude runs every command and does all git work.
  Replies open with a numbered "Needs you" list when the owner must act. Ask for
  approvals as short yes/no lists; letter sets of proposals (A, B, C).
- Before starting a task, state its "done when" and how it will be verified (a
  command where possible). Report the command and its output as evidence.
- Where there is something to run, also use it the way a user would (`python -c`,
  `curl`, a screenshot) and put what you saw in the PR. Anything that turns up gets
  a red/green test.
- Anything only the owner can do goes in `docs/STATUS.md` → Owner, with steps.
- Use red/green TDD for logic with a checkable answer. Where it doesn't fit, use
  your judgement and say why in the commit.
- Expected test values come from sources (standards, manuals, measured results),
  never from the code's own output.
- Never guess a requirement or external behavior. Cite the source or mark it assumed.
- Owner answers that matter later go into a file, marked `(owner, YYYY-MM-DD)`.
- Blocked network request: report the domain and reason; ask the owner to allowlist
  it. No mirrors or vendored copies.

## Git

- Default branch: `main`. Protected branches: `main`. Never push to it
  (`.claude/hooks/git_guard.py` refuses).
- One branch per session; PR into `main`.
- After the first pushed commit, open a draft PR: `gh api repos/betztek/receipt-downloader/pulls
  -f title=<intent> -f head=<branch> -f base=main -f body=<done when + proof command>
  -F draft=true`. A one-commit change gets a normal PR instead.
- PR body, for a phone: one or two sentences on what changes and why, then "Needs
  you" if any, then the proof. Put the rest in `<details><summary>Claude's
  notes</summary> … </details>`.
- Complex or risky PR (hard to follow from the diff): publish a private claude.ai
  HTML artifact explaining it (what and why, annotated key diff parts, diagrams if
  useful, phone-readable) and link it from the PR body.
- Risky diff: get a review from a subagent with no conversation context, against
  the spec, style skipped. Use a different model from your own if one suited to the
  review is available (a different family is best; in cloud sessions, another
  Claude model at least as capable). Have it separate real defects from
  hypothetical concerns; fix defects, list hypotheticals for the owner.
- Done and checks pass: mark it ready (`gh api -X POST
  repos/betztek/receipt-downloader/pulls/<n>/ccr/ready_for_review`) and ask the owner to approve.
  Abandoned: `gh api -X PATCH repos/betztek/receipt-downloader/pulls/<n> -f state=closed`, with
  a one-line reason as a comment.
- Claude merges after the owner approves, with a merge commit, never squash.
- Once `.github/workflows/` defines a `ci-ok` job, merge only with `ci-ok` green on
  the PR's **current head** (pending is not green). The owner overrides only by
  naming the failure; record the reason in the merge commit. Until then, the
  owner's approval is the only gate.
- Keep the `Claude-Session:` commit trailer.
- Merge through the PR (`gh api repos/betztek/receipt-downloader/pulls/<n>/merge`), never locally.
  Afterwards confirm GitHub deleted the head branch; report it if not.
- Cloud sessions can't delete remote branches or push tags.

## Status

`docs/STATUS.md` is the only task list. Any commit that finishes or advances an
item updates it in the same commit. No status in this file. Keep it under about 100
lines: results and history go in the PR body, the commit, or the doc they belong to
(design, ledger), not in STATUS.

## Environment quirks

- `gh pr …` and other GraphQL `gh` commands are refused in cloud sessions. Use `gh api repos/betztek/receipt-downloader/…` (REST).
- costco.com is not reachable from cloud sessions, and it needs the owner's sign-in anyway. Live checks are the owner's, or Claude in Chrome's (`docs/recon/`).
- Chrome itself (137 and later) ignores `--load-extension`; Playwright's Chromium still accepts it, so `e2e` uses that.
- Hooks in `.claude/` don't run in a session that has several repos attached.
