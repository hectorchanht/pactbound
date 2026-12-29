# Card text promises a 20% single-card cap that is not applied (high)
Source: .planning/audits/drift-2026-12-29.md F2. Evidence: `index.html:766`, `:950`; `tests/hand-reward.mjs:178`.
Do: Product decision first: apply `directCap()` in the damage path, or remove the promise from the card text in four languages.
Done when: the `BUG?` line in `hand-reward.mjs` reads `gone` and is turned into a normal check.
