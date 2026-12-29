# Finished test suites are stranded on remote branches (medium)
Source: .planning/audits/drift-2026-12-29.md F6. Evidence: `origin/worktree-coverage-burn-2026-12-28` (`2fcc3dd`), `origin/worktree-ruling-series-label` (`fdf56f3`).
Do: The second branch contains the first. Merge it, keep one `publish-gate.test.mjs` with the checks of both, and combine the `package.json` scripts. In this clone run `git remote set-branches origin '*'`.
Done when: `test:all` on `main` includes keeper-keywords, degraded and series-label, and exits 0.
