# Escape does not close the shop sheet (low)
Source: .planning/audits/coverage-2026-12-29.md G4. Evidence: the keydown list at `index.html:1174` has `cardOverlay`, `infoOverlay`, `foeOverlay` and `deckOverlay`, not `ecoOverlay`; `BUG?` from `tests/player-told.mjs`.
Do: Close `ecoOverlay` through its own button (`btnCloseEco`), so the pack reveal is cleared too. Keep one sheet per press, card detail first.
Done when: the `BUG?` line reads `gone` and becomes a normal check.
