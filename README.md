# Pactbound

**JadeFall series (玉降系列)** — Pactbound is one entry in the JadeFall series (series name first, game name after: `JadeFall 系列 — 千契 Pactbound`). Shared canon, core monsters/elements, art bible and pixel-fx live at series level, not in this repo.

Live site files for https://pactbound.dawnstudio.app/ — this repo is the deploy source.

**Pipeline (since 2026-11-30, G1):** Cloudflare Pages is git-connected to this repo; every push to `main` auto-deploys. To ship a new build: export the artifact, write the files into the local dist mirror, then push with

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py pactbound <dist-dir> "<message>"

Do NOT direct-upload this project (pages-deploy-dir.py is rejected on git-connected projects).
Baseline commit = byte-identical snapshot of the live site on 2026-11-30.

## Tests (GAME FOCUS LOCK + difficulty, 2026-12-07)

    cd tests && npm i && npx playwright install chromium && node focus-lock.mjs            # repo index.html
    node tests/focus-lock.mjs --url https://pactbound.dawnstudio.app/                     # live site

Pins: (i) the shared Dawn focus-lock toggle (`https://dawnstudio.app/lib/dawn-focus-lock/v1/`) sits on the arena's top
corner (44px hit, 22px icon) and its icon swaps on tap; (ii) while locked nothing under the arena grows, shrinks or scrolls
mid-round (fixed-height log / synergy strip / coach + attack-preview slot; stat strip height held per round);
(iii) round start auto-locks, round end releases; (iv) 地獄契 changes keeper 🩸 ×1.6, intent numbers ×1.5, your 🩸 42→36,
duel-1 ⚡ 4→3 (table `DIFFS` in index.html; `foe(i)` is the only reader of `ENEMIES`).
