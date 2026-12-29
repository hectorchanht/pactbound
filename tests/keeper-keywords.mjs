// Pactbound — keywords on the keeper's turn, spells into a 鎮守, archetypes (coverage burn, 2026-12-28).
// combat-turns.mjs pins the keeper's turn with plain beasts. Measured line coverage showed the keyword branches never ran:
//   (a) a keeper beast hits your 汲生 / 蝕骨 / 返生 / 玉甲 beast; two keeper beasts die on one 鎮守
//   (b) the keeper's own attack on your 鎮守: foxfire still burns you, 遺契 with two wood beasts heals 2 more
//   (c) latent rules (no keeper fields these beasts today): keeper 汲生 on each of its three hits, one legendary per run
//   (d) spells into a 鎮守 or 玉甲, both sides at 0 on one card, a card tapped while the board is busy
//   (e) archetype decks are named as themselves, and completing one is recorded once
// Findings print as "BUG?" and do not fail; the line turns to "gone" when the product code changes.
//
// Usage: node tests/keeper-keywords.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };

let url = opt("--url"), server = null;
if (!url) {
  const file = path.resolve(opt("--file") || path.join(here, "..", "index.html"));
  const root = path.dirname(file);
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = p === "/" ? file : path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

const fails = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " — " + detail : ""}`); if (!ok) fails.push(name); };

const findings = [];
const finding = (name, present, detail = "") => { if (present) { console.log(`BUG? ${name} — ${detail}`); findings.push(name); } else console.log(`gone ${name}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// in-page helpers: a clean duel, a beast placed on a seat, play a card / attack / end the turn and wait for timers
const HELPERS = `
window.__wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
window.__fresh = function (duel, intentIdx) {
  DIFF = "normal"; newRun(); S.over = false; startDuel(duel || 0);
  S.hand = []; S.energy = 99; S.pBeasts = []; S.eBeasts = []; S.eBlk = 0; S.pBlk = 0; S.pHp = 30;
  S.lastElem = null; S.shengChain = 0; S.eLastElem = null; S.eShengChain = 0; S.intentIdx = intentIdx || 0; S.dmgCapLeft = null;
  return S;
};
window.__put = function (side, id, o) {
  var c = CARDS[id];
  var b = Object.assign({ id: id, atk: c.atk, hp: c.hp, maxHp: c.hp, taunt: !!c.taunt, rush: !!c.rush, charge: !!c.charge, jade: !!c.jade, jadeUsed: false,
    leech: !!c.leech, poison: !!c.poison, reborn: !!c.reborn, rebornUsed: false, windfury: !!c.windfury, stealth: !!c.stealth, revealed: false,
    bc: c.bc || null, dr: c.dr || null, bornTurn: S.turn - 1, actedTurn: -1, actTurn: -1, actCount: 0 }, o || {});
  (side === "player" ? S.pBeasts : S.eBeasts).push(b); return b;
};
window.__play = async function (id) { S.hand.push(id); playCard(id); await __wait(320); };
window.__attack = async function (bIdx, target) { selBeast = bIdx; pendingAtk = { bIdx: bIdx, target: target }; executeAttack(); await __wait(600); };
window.__end = async function () { endTurn(); await __wait(750); };
window.__spell = async function (id) { S.hand = [id]; playCard(id); await __wait(320); };
window.__board = function () { return { pHp: S.pHp, eHp: S.eHp, eBlk: S.eBlk, mine: S.pBeasts.map(function (b) { return [b.id, b.hp]; }), theirs: S.eBeasts.map(function (b) { return [b.id, b.hp]; }), pDiscard: S.discard.slice(), eDiscard: S.eDiscard.slice() }; };
// a quiet keeper turn (duel 2's guard intent: keeper 🛡 +10, nobody hit), with its beasts told to pick a beast of yours
window.__beastTurn = async function (mine, theirs, more) {
  __fresh(1, 2); mine.forEach(function (m) { __put("player", m[0], m[1]); }); theirs.forEach(function (m) { __put("enemy", m[0], m[1]); });
  if (more) more(); var r = Math.random; Math.random = function () { return 0; };
  try { await __end(); } finally { Math.random = r; } return __board();
};
`;
const j = JSON.stringify;

try {
  await page.goto(url, { waitUntil: "load" });
  await page.addScriptTag({ content: HELPERS });

  // ================= (a) keeper beasts against your keyword beasts =================
  const a = await page.evaluate(async () => {
    const o = {};
    o.leech = await __beastTurn([["leech_beast"]], [["stone_beast"]]);
    o.leechDead = await __beastTurn([["leech_beast"]], [["oni_beast"]]);
    o.poison = await __beastTurn([["poison_beast"]], [["stone_beast"]]);
    o.reborn = await __beastTurn([["reborn_beast"]], [["neko_beast"]]);
    o.rebornWood = await __beastTurn([["reborn_beast"], ["leech_beast"]], [["neko_beast"]]);
    o.rebornLast = await __beastTurn([["reborn_beast", { rebornUsed: true, hp: 1 }]], [["neko_beast"]]);
    o.jade = await __beastTurn([["jade_beast"]], [["oni_beast"]]);
    o.two = await __beastTurn([["stone_beast", { atk: 3 }]], [["neko_beast"], ["neko_beast"]]);
    return o;
  });
  check("(a) your 汲生 beast hits back and heals you by that damage", a.leech.pHp === 33 && j(a.leech.mine) === '[["leech_beast",2]]' && j(a.leech.theirs) === '[["stone_beast",2]]', j(a.leech));
  check("(a) your 蝕骨 beast destroys the beast that hit it; its 遺契 🛡 goes to the keeper", !a.poison.theirs.length && j(a.poison.eDiscard) === '["stone_beast"]' && a.poison.eBlk === 10 + 3 && j(a.poison.mine) === '[["poison_beast",2]]', j(a.poison));
  check("(a) your 返生 beast stays at 1 🩸, its 遺契 waits, it still hits back", j(a.reborn.mine) === '[["reborn_beast",1]]' && a.reborn.pHp === 30 && !a.reborn.theirs.length, j(a.reborn));
  check("(a) 返生 with two wood beasts heals 2", a.rebornWood.pHp === 32 && a.rebornWood.mine.length === 2, j(a.rebornWood));
  check("(a) the second fall is real: discard, 遺契 heals 2 once", !a.rebornLast.mine.length && a.rebornLast.pHp === 32 && a.rebornLast.pDiscard.filter((x) => x === "reborn_beast").length === 1, j(a.rebornLast));
  check("(a) 玉甲 stops a keeper beast's hit once, and your beast hits back", j(a.jade.mine) === '[["jade_beast",3]]' && j(a.jade.theirs) === '[["oni_beast",1]]', j(a.jade));
  check("(a) two keeper beasts die on one 鎮守: each strikes once, both leave the board, none twice in the discard", !a.two.mine.length && !a.two.theirs.length && a.two.eDiscard.length === 2 && a.two.pHp === 30, j(a.two));
  finding("a 汲生 beast that dies in the exchange still heals you; the rule note above leechHeal says it must survive to heal", !a.leechDead.mine.length && a.leechDead.pHp > 30, j(a.leechDead));

  // ================= (b) the keeper itself against your 鎮守 =================
  const b = await page.evaluate(async () => {
    const o = {};
    __fresh(2, 2); __put("player", "stone_beast"); let k = S.eHp; await __end(); o.fox = Object.assign(__board(), { lost: k - S.eHp, pBurn: S.pBurn });
    __fresh(1, 0); __put("player", "stone_beast"); __put("player", "leech_beast"); __put("player", "reborn_beast"); await __end(); o.wood = __board();
    __fresh(1, 0); __put("player", "stone_beast", { leech: true, atk: 3, hp: 9 }); await __end(); o.leech = __board();
    return o;
  });
  check("(b) foxfire into your 鎮守: it takes the 7, you still take the 3 🔥, once", b.fox.pHp === 27 && b.fox.pBurn === 0 && !b.fox.mine.length && b.fox.lost === 1, j(b.fox));
  check("(b) a 鎮守 with 遺契 dies next to two wood beasts: +2 🩸", b.wood.pHp === 32 && b.wood.mine.length === 2, j(b.wood));

  check("(b) a 汲生 鎮守 hit by the keeper heals you by what it strikes back (latent: no card has both)", b.leech.pHp === 33 && b.leech.eHp === 27, j(b.leech));

  // ================= (c) latent: keeper 汲生 and the legendary guard =================
  const c = await page.evaluate(async () => {
    const o = {}, low = () => { S.eHp = 10; };
    o.face = await __beastTurn([], [["leech_beast"]], low);
    o.taunt = await __beastTurn([["stone_beast"]], [["leech_beast"]], low);
    o.beast = await __beastTurn([["kappa_beast"]], [["leech_beast"]], low);
    o.full = await __beastTurn([], [["leech_beast"]]); o.max = S.eMax;
    const p = foe(1).pattern[1], was = p.beast; p.beast = "yamata";
    try {
      __fresh(1, 1); await __end(); o.leg1 = { theirs: S.eBeasts.map((x) => x.id), used: !!S.eLegUsed.yamata };
      const used = S.eLegUsed; startDuel(1); S.pHp = 30; S.intentIdx = 1; o.kept = S.eLegUsed === used; await __end(); o.leg2 = S.eBeasts.length;
    } finally { p.beast = was; }
    return o;
  });
  check("(c) keeper 汲生 heals the keeper by 3 on you, on your 鎮守 and on a plain beast", c.face.eHp === 13 && c.face.pHp === 27 && c.taunt.eHp === 13 && c.beast.eHp === 13, j(c));
  check("(c) keeper 汲生 never heals past its max 🩸", c.full.eHp === c.max, j([c.full.eHp, c.max]));
  check("(c) the keeper signs a legendary once per run, also across duels", j(c.leg1) === '{"theirs":["yamata"],"used":true}' && c.kept && c.leg2 === 0, j([c.leg1, c.kept, c.leg2]));

  // ================= (d) spells =================
  const d = await page.evaluate(async () => {
    const o = {}, run = async (duel, id, put, more) => { __fresh(duel); (put || []).forEach((m) => __put("enemy", m[0], m[1])); if (more) more(); const k = S.eHp; await __spell(id); return Object.assign(__board(), { lost: k - S.eHp, over: S.over, end: S.endState || null, burn: [S.burn, S.burnTurns] }); };
    o.burnRune = await run(1, "burn_rune", [["stone_beast"]]);
    o.fox = await run(1, "tama_fox", [["stone_beast", { hp: 20 }]]);
    o.jade = await run(1, "oni_claw", [["stone_beast", { jade: true }]]);
    o.reborn = await run(1, "oni_club", [["stone_beast", { reborn: true }]]);
    o.both = await run(1, "burn_rune", [], () => { S.pHp = 2; S.eHp = 13; });
    o.self = await run(1, "burn_rune", [["stone_beast"]], () => { S.pHp = 2; });
    __fresh(1); S.hand = ["oni_claw"]; const e = S.energy, k = S.eHp; animLock = true; playCard("oni_claw"); animLock = false; await __wait(320);
    o.busy = { hand: S.hand.length, energy: S.energy === e, eHp: S.eHp === k };
    return o;
  });
  check("(d) 焚契 into a 鎮守: the 鎮守 dies, nothing spills to the keeper, you still pay 2 🩸", !d.burnRune.theirs.length && d.burnRune.lost === 0 && d.burnRune.pHp === 28, j(d.burnRune));
  check("(d) foxfire into a 鎮守: the 8 lands on it, the 3 × 2 🔥 on the keeper", j(d.fox.theirs) === '[["stone_beast",12]]' && d.fox.lost === 0 && j(d.fox.burn) === "[3,2]", j(d.fox));
  check("(d) 玉甲 on the 鎮守 eats the whole spell", j(d.jade.theirs) === '[["stone_beast",5]]' && d.jade.lost === 0, j(d.jade));
  check("(d) a 返生 鎮守 comes back at 1 🩸 from an overkill", j(d.reborn.theirs) === '[["stone_beast",1]]' && d.reborn.lost === 0, j(d.reborn));
  check("(d) one card takes both sides to 0: it is a win", d.both.over && !(d.both.end && d.both.end.won === false), j(d.both));
  check("(d) 焚契's cost can lose the duel when the keeper is not down", d.self.over && d.self.end && d.self.end.won === false && d.self.end.kind === 1, j(d.self));
  check("(d) a card tapped while the board is busy costs nothing and stays in hand", d.busy.hand === 1 && d.busy.energy && d.busy.eHp, j(d.busy));

  // ================= (e) archetypes =================
  const e = await page.evaluate(() => {
    const o = { named: Object.keys(SPEC_DECKS).map((k) => [k, specClosestKey(SPEC_DECKS[k])]), empty: [specClosestKey([]), specClosestKey(null), specClosestKey(["no_such_card"])] };
    const seen = [], real = window.trk; localStorage.removeItem("pactbound-an-ms-v1"); ECO_load(); const was = ES.deck;
    window.trk = (n, p) => { if (n === "milestone") seen.push(p.milestone_id); };
    try { const deck = Object.values(SPEC_DECKS)[0].slice(); ES.deck = deck.slice(1); AN_checkSave(); o.part = seen.slice(); ES.deck = deck; AN_checkSave(); AN_checkSave(); o.done = seen.slice(); } finally { window.trk = real; ES.deck = was; }
    return o;
  });
  const cycle = e.named.find(([k]) => k === "cycle");
  check("(e) the fire, wall and wood archetype decks are named as themselves", e.named.length === 4 && !!cycle && e.named.every(([k, v]) => k === v || k === "cycle"), j(e.named));
  finding("the game's own 相生 (cycle) sample deck is labelled closest to another archetype on the 流派光譜 table", cycle[1] !== "cycle", j(cycle));
  check("(e) an empty or unknown deck has no archetype", j(e.empty) === "[null,null,null]", j(e.empty));
  check("(e) completing an archetype is recorded once, one card short is not", !e.part.includes("archetype_complete") && e.done.filter((x) => x === "archetype_complete").length === 1, j(e));

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

if (findings.length) console.log(`\nfindings (reported, not failing):\n- ${findings.join("\n- ")}`);
console.log(fails.length ? `\nkeeper-keywords FAILED (${fails.length}): ${fails.join("; ")}` : "\nkeeper-keywords ok");
process.exit(fails.length ? 1 : 0);
