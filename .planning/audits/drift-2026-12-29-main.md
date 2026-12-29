# Drift audit 2026-12-29, addendum for `main`

`drift-2026-12-29.md` was written on another machine from `362a485`, a branch that was missing the last two commits of
`main`. This addendum re-checks it at `fdf56f3` and adds what it could not see. Product code was not changed.

## New findings

| # | Severity | Finding | Evidence |
|---|---|---|---|
| M1 | medium | Two more known bugs only print as `BUG?`: a 汲生 beast that dies in the exchange still heals you, although the code comment says it must survive; the game's own 相生 sample deck is labelled closest to `wall` on the 流派光譜 table. | `tests/keeper-keywords.mjs:103`, `:167`; `index.html:972` (comment), `:1040` |
| M2 | medium | The analytics build tag is frozen. `game_version` is still `pactbound-20261130-an`, the value from the baseline commit, so PostHog cannot tell any later build apart. No test checks it. | `index.html:1847`, sent at `:1592`; `git log -S"pactbound-20261130-an" -- index.html` gives only `e617de0`; 17 commits have changed `index.html` since |
| M3 | low | README says the HUD is one 56px bar, but the only height check allows up to 89px, so the documented size can drift with every test green. | `README.md:23`, `index.html:287`, `tests/icon-law.mjs:84` |
| M4 | low | No root `.gitignore`. In the main checkout `.claude/` is always untracked, so a `git add -A` would stage the nested worktrees, and the dup-sweep counts them (156 clones instead of 27). | `git status --short` prints `?? .claude/`; only `tests/.gitignore` exists |
| M5 | low | The series-label ruling lists `document.title` as carrying the full label, but its guard checks only the `JadeFall 系列 — ` prefix. This is why F12 passes. | `.planning/rulings.md:5`; `tests/series-label.test.mjs` (`document.title` check); `index.html:1149` |
| M6 | low | The usage header of `combat-turns.mjs` tells you to run `run-flow.mjs` for the live site. | `tests/combat-turns.mjs:18` |

## Changes to the first audit, seen from `main`

- **F4:** `npm test` runs 6 of the 18 suites on `main`; `test:all` runs all 18.
- **F5:** `main` prints 8 `BUG?` lines: F5 items 1 to 6 plus the two in M1. Items 7 to 9 come from
  `tests/boot-coach.mjs`, which is not on `main`; that file was run against this `index.html` and all three still show.
- **F6:** the other way round here. Keeper-keywords, degraded, series-label and `rulings.md` are on local `main`, which
  was 2 commits ahead of `origin/main` at audit time. What is missing from `main` is `origin/worktree-coverage-burn`
  (`362a485`: `boot-coach.mjs` and a second `publish-gate.test.mjs`). It conflicts in `tests/package.json` and
  `tests/publish-gate.test.mjs`. It was not merged here: its last commit is under 24 hours old.
- **F2, F9, F10, F11, F12, F13:** the cited lines were checked again and hold.
- **F1:** the two paths README names are absent on this machine as well.

## Duplicate code (conv-582)

`node /Users/muse/agent-board/tools/dup-sweep/sweep.js repo .` in a clean worktree at `fdf56f3` plus the first audit:

- clones: **27**
- duplicatedLines: **602**
- lines scanned: 2601

That is 3 clones and 88 lines above the first audit (24 / 514), though that count was on a different branch, so it is not
a strict before and after. The growth is the same defect as F8: `keeper-keywords.mjs` and others copy the harness of
`hand-reward.mjs` (40 lines at `:9` ≡ `keeper-keywords.mjs:11`). It stays under the F8 todo. **Next audit on `main`:
compare with 27 / 602.**

## Checks run

- All 18 suites on `main`, run one by one: every one exits 0, no `FAIL`.
- `dawn-publish.mjs check .`: OK. Live `README.md`, `tests/package.json` and `.planning/rulings.md` answer 404.
- Live home page is byte-identical to `index.html`.
- `check-inline.mjs`: analytics module current. `gate.js check .`: 0 violations. Design lint T33, T34, T35 pass.
- No TODO, FIXME or HACK in tracked files.

## Lesson

Fetch every remote branch and look for a same-day audit before starting: two machines ran this ticket at once.
