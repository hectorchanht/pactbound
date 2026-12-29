# Eight known bugs only print as BUG? and never fail (medium)
Source: .planning/audits/drift-2026-12-29.md F5 (items 1-3 and 5-9; item 4 has its own todo). Evidence: `tests/combat-turns.mjs:55`, `tests/preview-deck.mjs:38`, `tests/hand-reward.mjs:38`, `tests/boot-coach.mjs:33`.
Do: Fix the three reachable ones first (legendary lock, 遺言 🛡, end-screen cause), then the five latent ones.
Done when: each `BUG?` line reads `gone` and becomes a normal check.
