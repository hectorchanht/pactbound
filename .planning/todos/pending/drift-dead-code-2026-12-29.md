# Dead functions and text keys in index.html (low)
Source: .planning/audits/drift-2026-12-29.md F10. Evidence: `index.html:750`, `:876-878`, `:931`.
Do: Remove `lunge`, `otherSide`, `seatBeasts`, `seatDriver`, `renderSpec` and the unused keys (`blkFloat blockedWord burnFloat fullyBlocked leechFloat loseKicker notStarted poisonWord pvSafe rewardKicker verb winKicker youBeast`), or wire them. Correct the seat comment at `:870-875`.
Done when: none is defined without a caller, and `test:all` exits 0.
