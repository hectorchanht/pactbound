# No root .gitignore, so .claude/worktrees shows as untracked (low)
Source: .planning/audits/drift-2026-12-29-main.md M4. Evidence: `git status --short` in the main checkout.
Do: Add a root `.gitignore` with `.claude/worktrees/`. Check that `dawn-publish.mjs check .` still passes.
Done when: `git status` is clean in the main checkout while worktrees exist.
