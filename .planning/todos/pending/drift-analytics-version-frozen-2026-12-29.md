# Analytics game_version never changes between builds (medium)
Source: .planning/audits/drift-2026-12-29-main.md M2. Evidence: `index.html:1847`, `:1592`.
Do: Set the version from the build (date or commit) at ship time, and add a check that it moves when `index.html` changes.
Done when: two different builds send two different `game_version` values.
