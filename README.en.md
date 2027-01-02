# Pactbound

**[繁體中文](README.md) | [English](README.en.md)**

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
mid-round (one 56px HUD bar, taller than the ⚙ so the settings lib never grows it; log, lesson and synergy sentences live in the keeper sheet);
(iii) round start auto-locks, round end releases; (iv) 地獄契 changes keeper 🩸 ×1.6, intent numbers ×1.5, your 🩸 42→36,
duel-1 ⚡ 4→3 (table `DIFFS` in index.html; `foe(i)` is the only reader of `ENEMIES`).

## Icon law (conv-1771, 2026-12-25)

A game surface (camp, combat, shop, packs, collection, deck, reward, end) shows **signs and numbers only**, plus one short title.
Its words are the `aria-label` of the sign and the text of a detail view: ⓘ on camp, the keeper's intent in combat, a tap or
long press on a card, the ⓘ / table buttons under each shop tab. A reward or discover card is read first and signed with the
button in its detail view.

- Signs come from the shared Dawn Glyph Lib (`https://dawnstudio.app/lib/dawn-glyph/v1/`), drawn with `G(id, size)` /
  `gn(id, number)`. A new sign goes into the lib first; no emoji as an icon, no private SVG icon.
- Element and pack type = badge at the icon corner; rarity = frame (grey square, blue rounded, purple double, gold).
- 契金 has one coin sign and sits at the right end of every shop row. A US$ price never carries the coin sign, so the two
  bundles are `.bundleRow`, not `.shopItem`. "US$" is the one word kept on a surface (`data-design-lint="skip"`): it is
  real money and a bare $ reads as HK$ in Hong Kong.
- Use `say(id, words, html)` for anything whose face is a sign, so the words are never lost.

    node tests/icon-law.mjs        # 4 languages at 320x640; fails on the build before the law
    node ~/agent-board/tools/design-lint/lint.js games --only pactbound   # fleet rules T33-T35 on the live game

## Buttons (conv-676, 2026-12-26)

    node tests/buttons.mjs         # also --url <live> , --shots <dir>, --dump <json> to compare two builds
    node tests/first-duel.mjs      # duel 1 coaches two steps (play a card, end the turn), duel 2 the other two; gold = shop, jade = main button

One button source: the block marked `BUTTONS` in index.html. A button wears `.btn` plus a variant (`primary`, `raised`,
`solid`, `quiet`, `accent`, `danger`; `atk` / `grd` / `sp` for the keeper's move). `.sqbtn`, `.bigbtn`, `.xbtn` and the like
only size and place it. The test fails on button paint outside that block, on a `<button>` without `.btn` that is not a
named game piece, and on a button with neither a fill nor a border you can see at 320px (light and dark).

## Save

The collection is kept in `pactbound.save` (shared Dawn Save, plus `.bak` and `.corrupt`); the old key `yuqian-save-v1` is read once and never changed. `tests/core-logic.mjs` (B) pins it: old collection kept, a damaged save recovered, blocked storage said out loud.
