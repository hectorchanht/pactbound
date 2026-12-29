# Dead functions and text keys in index.html (low)
Source: .planning/audits/drift-2026-12-29.md F10. Evidence: `index.html:750`, `:876-878`, `:931`.
Do: Remove `lunge`, `otherSide`, `seatBeasts`, `seatDriver`, `renderSpec` and the unused keys (`blkFloat blockedWord burnFloat collT deckLimit deckT ecoTitle shopT fullyBlocked leechFloat loseKicker notStarted poisonWord pvSafe rewardKicker verb winKicker youBeast`), or wire them. Correct the seat comment at `:870-875`.
Done when: `python3 tools/dead-code.py` shows only names built at run time; none is defined without a caller, and `test:all` exits 0.
