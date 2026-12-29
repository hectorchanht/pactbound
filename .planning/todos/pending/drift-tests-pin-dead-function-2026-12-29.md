# Tests pin beastCanAct(), which the game never calls (low)
Source: .planning/audits/drift-2026-12-29.md F9. Evidence: `index.html:948`, `:1031`; `tests/run-flow.mjs:145-152`, `tests/combat-turns.mjs:110-111`.
Do: Use `beastCanAct()` in the attack path, or point the tests at the attack path and delete the function.
Done when: breaking the real rule makes `run-flow.mjs` fail.
