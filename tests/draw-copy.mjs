// Pactbound — draw-per-turn copy pin (design-lint T30 triage, 2026-12-19).
// The howto pill「4 張 / 4 cards / 4枚 / 4장」and every newTurn line are game-rule copy, not a live count:
// they print the fixed hand draw (drawCards(N) at duel start and each new turn). T30 keeps them via a
// `design-lint: skip` marker; this pin keeps "printed = computed" true instead.
// Fails if broken:
//   (i)   the duel-start and new-turn hand draws (drawCards(N)) use one number (card effects like drawCards(1) are not the rule)
//   (ii)  every locale's howto pill and newTurn line print that same number
//   (iii) the T30 keep marker sits on the en line that holds「4 cards」(a moved marker would re-flag or hide other lines)
// Usage: node tests/draw-copy.mjs [--file other.html]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--file");
const file = path.resolve(i >= 0 ? process.argv[i + 1] : path.join(here, "..", "index.html"));
const html = fs.readFileSync(file, "utf8");

let fails = 0;
const ok = (c, m) => { if (c) console.log("ok", m); else { fails++; console.error("FAIL", m); } };

// the two hand draws: duel start (after show("scr-battle")) and each new turn (after the energy refill)
const start = html.match(/show\("scr-battle"\);drawCards\((\d+)\);/);
const turn = html.match(/S\.energy=S\.maxEn\|\|3;drawCards\((\d+)\);/);
const n = start && +start[1];
ok(!!start && !!turn && +turn[1] === n, `duel-start and new-turn hand draw are one value (${start?.[1]} / ${turn?.[1]})`);

const pills = [...html.matchAll(/pill dim">(\d+)\s*(?:張|cards|枚|장)<\/span>/g)].map((m) => +m[1]);
ok(pills.length === 4 && pills.every((d) => d === n), `howto pill prints ${n} in 4 locales (${pills.join(",")})`);

const turns = [...html.matchAll(/newTurn:"([^"]*)"/g)].map((m) => +((m[1].match(/\d+/) || [])[0]));
ok(turns.length === 4 && turns.every((d) => d === n), `newTurn prints ${n} in 4 locales (${turns.join(",")})`);

const enLine = html.split("\n").find((l) => l.startsWith("en:{title"));
ok(!!enLine && enLine.includes(`${n} cards</span>`) && /design-lint:\s*skip/.test(enLine), "T30 keep marker sits on the en line with the draw pill");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("draw-copy: all ok");
