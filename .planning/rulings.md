# Rulings and what guards them

One line per ruling: the ruling, then the test or written rule that fails or applies if it is broken.

- **JadeFall series label** (Hector 2026-11-30, commit 42a2c34): series name first, game name after (`JadeFall 系列 — 千契 Pactbound`) in `<title>`, `document.title`, og/twitter title, manifest name/description and both READMEs. Guard: `tests/series-label.test.mjs` (`npm run test:series`, also in `test` and `test:all`). Run it after every artifact export, which replaces `index.html`; CI does not run it.
