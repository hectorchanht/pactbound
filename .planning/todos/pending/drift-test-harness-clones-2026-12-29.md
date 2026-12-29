# Test harness is copied into every browser suite (medium)
Source: .planning/audits/drift-2026-12-29.md F8. Evidence: `tests/run-flow.mjs:22-43`, `tests/hand-reward.mjs:9`, `tests/preview-deck.mjs:9`, `tests/shop-text.mjs:7`.
Do: Move the static server, option parser, `check` and `finding` into one module under `tests/`. Look at `@dawn-studio/test-kit` first for the page checks it already has.
Done when: the dup-sweep count is well below 24 clones / 514 lines and `test:all` exits 0.
