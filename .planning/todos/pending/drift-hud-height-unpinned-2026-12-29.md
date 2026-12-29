# README says a 56px HUD, the test allows 89px (low)
Source: .planning/audits/drift-2026-12-29-main.md M3. Evidence: `README.md:23`, `index.html:287`, `tests/icon-law.mjs:84`.
Do: Pin 56px without a safe-area inset, or change the README wording.
Done when: a 70px HUD fails a test, or README no longer states 56px.
