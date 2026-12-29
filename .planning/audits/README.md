# Drift sweep runbook

Run from a clean worktree; the main checkout also counts `.claude/worktrees/`. Fetch every branch first:
`git fetch origin '+refs/heads/*:refs/remotes/origin/*'`.

1. `cd tests && npm i && npx playwright install chromium && npm run test:all` (read the `BUG?` lines too; they do not fail the run).
2. `node ~/agent-board/tools/dup-sweep/sweep.js repo .` and compare with the last audit here. A rise is a finding.
3. `python3 tools/dead-code.py` for unused functions, ids and text keys. Check each candidate by hand.
4. `node ~/repos/dawn-analytics/scripts/check-inline.mjs index.html` for the inlined analytics module.
5. `node ~/agent-board/tools/platform-separation/gate.js check .` and `node ~/agent-board/tools/design-lint/lint.js games --only pactbound`.
6. Compare README claims with the code, write `drift-<date>.md` here, and file one todo per finding in `../todos/pending/`.

# Coverage pass runbook

1. `cd tests && npm run coverage -- --out /tmp/cov.txt`. Compare with the baseline row in the last `coverage-<date>.md`.
2. Work its gap list from the top. A new suite imports `tests/lib/harness.mjs`, goes into `test:all`, and is proven by breaking the rule on purpose.
3. Write the new `coverage-<date>.md` with fewer open gaps. A row without proof says 未驗.
