// Pactbound — combat + keeper-turn pins (coverage burn, 2026-12-14).
// core-logic.mjs pins the pure combat helpers; run-flow.mjs pins the turn / run flow. The code that resolves a fight
// was still untested:
//   (I) executeAttack: beast → keeper through block, beast ↔ beast trades, 蝕骨 / 玉甲 / 汲生 / 連擊 / 隱匿 reveal,
//       a target gone before confirm, a lethal hit wins the duel
//   (J) playCard spells + battlecries: strike vs 鎮守, break past it, block → per-turn cap, multi-hit vs block,
//       薄契 / 焚契 self-cost, 戰吼 damage + legendary AoE (once), 斷契 targeting, 尋契 discover overlay
//   (K) endTurn (the keeper's turn): every intent kind (atk / grd / sum / sp+foxfire / brk), your taunt and 玉甲,
//       the keeper's beasts (taunt forced, stealth skipped, summoning sickness), wall synergy both seats,
//       凝滯 skip + resist window, burn ticks, death on the keeper's turn
// Findings (rules that look wrong) are printed as "BUG?" lines and listed at the end but do not fail the run;
// each one asserts today's behaviour, so the line disappears when the product code changes.
//
// Usage:
//   node tests/combat-turns.mjs                    # the repo's index.html, served locally
//   node tests/combat-turns.mjs --file other.html  # any other build
//   node tests/combat-turns.mjs --url https://pactbound.dawnstudio.app/
//   node tests/run-flow.mjs --url https://pactbound.dawnstudio.app/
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

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const wait = (ms) => page.waitForTimeout(ms);
const findings = [];
const finding = (name, present, detail = "") => { if (present) { console.log(`BUG? ${name} — ${detail}`); findings.push(name); } else console.log(`gone ${name}`); };
const sleep = (ms) => page.waitForTimeout(ms);
const settle = () => page.waitForFunction(() => !animLock && !resolving, null, { timeout: 15000 });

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
`;

try {
  try { await page.goto(url, { waitUntil: "load" }); } catch (e) { await page.goto(url, { waitUntil: "load" }); }
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: "load" });
  await page.addScriptTag({ content: HELPERS });

  // ================= (I) a beast attacks (executeAttack) =================
  const atk = await page.evaluate(async () => {
    const o = {};
    __fresh(1); __put("player", "oni_beast"); S.eBlk = 3; const hp0 = S.eHp;
    await __attack(0, { kind: "keeper" });
    o.keeper = { lost: hp0 - S.eHp, eBlk: S.eBlk, dealt: S.dmgDealt, used: attacksUsed(S.pBeasts[0]), sel: selBeast };

    __fresh(1); __put("player", "kappa_beast"); __put("enemy", "stone_beast"); const k0 = S.eHp;
    await __attack(0, { kind: "beast", idx: 0 });
    o.trade = { mine: S.pBeasts[0].hp, theirs: S.eBeasts[0].hp, keeper: k0 - S.eHp };

    __fresh(1); __put("player", "poison_beast"); __put("enemy", "tengu_beast");
    await __attack(0, { kind: "beast", idx: 0 });
    o.poison = { eBoard: S.eBeasts.length, eDiscard: S.eDiscard.slice(), pBoard: S.pBeasts.length, pDiscard: S.discard.slice() };

    __fresh(1); __put("player", "kappa_beast"); __put("enemy", "jade_beast");
    await __attack(0, { kind: "beast", idx: 0 });
    o.jade = { jadeHp: S.eBeasts[0].hp, jadeUsed: S.eBeasts[0].jadeUsed, mine: S.pBeasts[0].hp };

    __fresh(1); __put("player", "leech_beast"); S.pHp = 30;
    await __attack(0, { kind: "keeper" });
    o.leech = S.pHp;

    __fresh(1); const w = __put("player", "wind_beast"); const wh = S.eHp;
    await __attack(0, { kind: "keeper" }); const can1 = beastCanAct(w);
    await __attack(0, { kind: "keeper" }); const can2 = beastCanAct(w);
    o.wind = { lost: wh - S.eHp, can1, can2 };

    __fresh(1); const g = __put("player", "kappa_beast"); __put("enemy", "kappa_beast");
    selBeast = 0; pendingAtk = { bIdx: 0, target: { kind: "beast", idx: 0 } }; S.eBeasts = [];
    executeAttack(); await __wait(600);
    o.gone = { used: attacksUsed(g), pending: pendingAtk, mine: g.hp };

    __fresh(1); const st = __put("player", "stealth_beast", { bornTurn: S.turn });
    st.rush = true; await __attack(0, { kind: "keeper" }); o.stealth = { revealed: st.revealed, active: stealthActive(st) };

    __fresh(1); __put("player", "tengu_beast"); S.eHp = 3;
    await __attack(0, { kind: "keeper" }); o.kill = { over: S.over, eHp: S.eHp };
    return o;
  });
  check("(I) beast → keeper: block absorbs first, the rest is real damage, one attack used, selection cleared",
    atk.keeper.lost === 1 && atk.keeper.eBlk === 0 && atk.keeper.dealt === 1 && atk.keeper.used === 1 && atk.keeper.sel === -1, JSON.stringify(atk.keeper));
  check("(I) beast → beast: both take the other's ⚔, keeper untouched", atk.trade.mine === 3 && atk.trade.theirs === 3 && atk.trade.keeper === 0, JSON.stringify(atk.trade));
  check("(I) 蝕骨 attacker kills a 5-🩸 beast; both dead go to their own discard",
    atk.poison.eBoard === 0 && atk.poison.eDiscard.includes("tengu_beast") && atk.poison.pBoard === 0 && atk.poison.pDiscard.includes("poison_beast"), JSON.stringify(atk.poison));
  check("(I) 玉甲 target: the hit is negated, the counter still lands", atk.jade.jadeHp === 3 && atk.jade.jadeUsed && atk.jade.mine === 2, JSON.stringify(atk.jade));
  check("(I) 汲生 heals its owner by the damage dealt", atk.leech === 33, String(atk.leech));
  check("(I) 連擊: two attacks a turn, then it cannot act", atk.wind.lost === 4 && atk.wind.can1 === true && atk.wind.can2 === false, JSON.stringify(atk.wind));
  check("(I) target gone before confirm: nothing resolves, no attack used", atk.gone.used === 0 && atk.gone.pending === null && atk.gone.mine === 4, JSON.stringify(atk.gone));
  check("(I) a 隱匿 beast that attacks is revealed", atk.stealth.revealed === true && atk.stealth.active === false, JSON.stringify(atk.stealth));
  check("(I) a beast that drops the keeper to 0 wins the duel", atk.kill.over === true && atk.kill.eHp <= 0, JSON.stringify(atk.kill));

  // ================= (J) spells and battlecries (playCard) =================
  const sp = await page.evaluate(async () => {
    const o = {};
    __fresh(1); __put("enemy", "stone_beast"); let h = S.eHp;
    await __play("oni_claw");
    o.strikeTaunt = { eBoard: S.eBeasts.length, eBlk: S.eBlk, keeper: h - S.eHp };

    __fresh(1); __put("enemy", "stone_beast"); h = S.eHp; S.drawPile = ["resign"];
    await __play("neko_shadow");
    o.breakThru = { keeper: h - S.eHp, taunt: S.eBeasts[0].hp, hand: S.hand.slice() };

    __fresh(1); S.eBlk = 4; S.dmgCapLeft = 5; h = S.eHp;
    await __play("oni_club");
    o.cap = { lost: h - S.eHp, capLeft: S.dmgCapLeft, eBlk: S.eBlk };

    __fresh(1); S.eBlk = 5; h = S.eHp;
    await __play("neko_combo");
    o.multi = { lost: h - S.eHp, eBlk: S.eBlk };

    __fresh(1); h = S.eHp;
    await __play("thin_pact");
    o.thin = { pHp: S.pHp, energy: S.energy };

    __fresh(1); S.eHp = 30;
    await __play("burn_rune");
    o.burnRune = { eHp: S.eHp, pHp: S.pHp };

    __fresh(1); h = S.eHp;
    await __play("oni_beast");
    o.bcDmg = { keeper: h - S.eHp, board: S.pBeasts.length };

    __fresh(2); __put("enemy", "kappa_beast"); __put("enemy", "neko_beast");
    await __play("yamata");
    o.aoe = S.eBeasts.map((b) => [b.id, b.hp]);
    __put("enemy", "kappa_beast"); S.pBeasts = []; const before = S.eBeasts.map((b) => b.hp);
    await __play("yamata");
    o.aoe2 = { before, after: S.eBeasts.map((b) => b.hp), summoned: S.pBeasts.some((b) => b.id === "yamata") };

    __fresh(1); __put("enemy", "kappa_beast"); __put("enemy", "tengu_beast"); __put("enemy", "stone_beast");
    await __play("silence_seal"); o.silTaunt = S.eBeasts.map((b) => !!b.silenced);
    __fresh(1); __put("enemy", "kappa_beast"); __put("enemy", "tengu_beast");
    await __play("silence_seal"); o.silTop = S.eBeasts.map((b) => !!b.silenced);
    __fresh(1); await __play("silence_seal"); o.silNone = S.eBeasts.length;

    __fresh(1);
    S.hand.push("discover_pact"); playCard("discover_pact"); await __wait(400);
    const ch = [...document.querySelectorAll("#discoverChoices .card")].map((b) => b.getAttribute("data-card"));
    const open = document.querySelector("#discoverOverlay.on") !== null;
    document.querySelector("#discoverChoices .card").click(); el("btnDetailPlay").click(); // a tap reads the card, the button takes it
   
    o.disc = { open, ch, hand: S.hand.slice(), closed: document.querySelector("#discoverOverlay.on") === null };
    return o;
  });
  check("(J) a strike spell with an enemy 鎮守 up hits the taunt, not the keeper; its 遺言 🛡 goes to the keeper",
    sp.strikeTaunt.eBoard === 0 && sp.strikeTaunt.eBlk === 3 && sp.strikeTaunt.keeper === 0, JSON.stringify(sp.strikeTaunt));
  check("(J) a break spell (破) goes past the taunt to the keeper and draws", sp.breakThru.keeper === 4 && sp.breakThru.taunt === 5 && sp.breakThru.hand.includes("resign"), JSON.stringify(sp.breakThru));
  check("(J) direct damage: block first, then the per-turn cap truncates (16 vs 🛡4, cap 5 → 5)",
    sp.cap.lost === 5 && sp.cap.capLeft === 0 && sp.cap.eBlk === 0, JSON.stringify(sp.cap));
  check("(J) multi-hit: each hit meets block in turn (4×2 vs 🛡5 → 3 real)", sp.multi.lost === 3 && sp.multi.eBlk === 0, JSON.stringify(sp.multi));
  check("(J) 薄契: pay 3 🩸, gain 2 ⚡", sp.thin.pHp === 27 && sp.thin.energy === 101, JSON.stringify(sp.thin));
  check("(J) 焚契: 13 damage and 2 🩸 self-cost", sp.burnRune.eHp === 17 && sp.burnRune.pHp === 28, JSON.stringify(sp.burnRune));
  check("(J) 戰吼 damage hits the keeper on summon", sp.bcDmg.keeper === 2 && sp.bcDmg.board === 1, JSON.stringify(sp.bcDmg));
  check("(J) legendary 戰吼 AoE hits every enemy beast (2-🩸 dies)", JSON.stringify(sp.aoe) === '[["kappa_beast",2]]', JSON.stringify(sp.aoe));
  check("(J) a second summon of the same legendary in a run does not fire its AoE again",
    JSON.stringify(sp.aoe2.before) === JSON.stringify(sp.aoe2.after), JSON.stringify(sp.aoe2));
  check("(J) 斷契 targets the visible taunt first", JSON.stringify(sp.silTaunt) === "[false,false,true]", JSON.stringify(sp.silTaunt));
  check("(J) 斷契 with no taunt targets the highest-⚔ enemy beast", JSON.stringify(sp.silTop) === "[false,true]", JSON.stringify(sp.silTop));
  check("(J) 斷契 on an empty board does nothing and does not crash", sp.silNone === 0);
  check("(J) 尋契: 3 choices (never itself), a pick goes to hand and closes the overlay",
    sp.disc.open && sp.disc.ch.length === 3 && !sp.disc.ch.includes("discover_pact") && sp.disc.hand.includes(sp.disc.ch[0]) && sp.disc.closed, JSON.stringify(sp.disc));

  // ================= (K) the keeper's turn (endTurn) =================
  const en = await page.evaluate(async () => {
    const o = {};
    // duel 2 (index 1) pattern: atk 8, sum neko_beast, grd 10, atk 9, sp 12
    __fresh(1, 0); await __play("kappa_wall"); await __end();
    o.atkBlk = { pHp: S.pHp, pBlk: S.pBlk };

    __fresh(1, 2); await __end(); o.grd = S.eBlk;

    __fresh(1, 0); __put("player", "kappa_beast", { taunt: true }); const k0 = S.eHp; await __end();
    o.taunt = { pHp: S.pHp, beast: S.pBeasts.length, discard: S.discard.includes("kappa_beast"), keeper: k0 - S.eHp };

    __fresh(1, 0); __put("player", "jade_beast", { taunt: true }); await __end();
    o.tauntJade = { pHp: S.pHp, hp: S.pBeasts[0].hp, used: S.pBeasts[0].jadeUsed };

    __fresh(1, 1); await __end();
    o.sum = { board: S.eBeasts.map((b) => b.id), pHp: S.pHp, bornTurn: S.eBeasts[0] && S.eBeasts[0].bornTurn, turn: S.turn };
    __fresh(1, 1); __put("enemy", "kappa_beast"); __put("enemy", "kappa_beast"); __put("enemy", "kappa_beast"); await __end();
    o.sumFull = S.eBeasts.length;

    // duel 3 (index 2) pattern: atk 10, sum stone_beast, sp 7 burn 3, sum oni_beast, grd 12, brk 11, sp 14
    __fresh(2, 3); await __end(); o.eBc = { pHp: S.pHp, board: S.eBeasts.map((b) => b.id) };
    __fresh(2, 2); await __end(); o.fox = { pHp: S.pHp, pBurn: S.pBurn };
    __fresh(2, 5); __put("player", "stone_beast"); await __end(); o.brk = { pHp: S.pHp, taunt: S.pBeasts[0].hp };

    // keeper's beasts attack after the keeper's intent (guard intent so only beasts hit)
    __fresh(1, 2); __put("enemy", "kappa_beast"); S.pBlk = 1; await __end(); o.beastFace = S.pHp;
    __fresh(1, 2); __put("enemy", "kappa_beast"); __put("player", "stone_beast"); await __end();
    o.beastTaunt = { pHp: S.pHp, taunt: S.pBeasts[0].hp, theirs: S.eBeasts[0].hp };
    const R = Math.random;
    Math.random = () => 0.1; __fresh(1, 2); __put("enemy", "kappa_beast"); __put("player", "neko_beast"); await __end();
    o.randBeast = { pHp: S.pHp, mine: S.pBeasts.length ? S.pBeasts[0].hp : 0 };
    Math.random = () => 0.1; __fresh(1, 2); __put("enemy", "kappa_beast"); __put("player", "stealth_beast", { bornTurn: S.turn }); await __end();
    o.randStealth = { pHp: S.pHp, mine: S.pBeasts[0].hp };
    Math.random = R;
    __fresh(1, 2); __put("enemy", "kappa_beast", { bornTurn: S.turn }); await __end(); o.sick = S.pHp;
    __fresh(1, 2); __put("enemy", "stone_beast"); __put("enemy", "jade_beast"); await __end(); o.eWall = S.eBlk;
    __fresh(1, 2); __put("player", "stone_beast"); __put("player", "jade_beast"); await __end(); o.pWall = S.pBlk;

    // freeze: keeper skips once, a re-freeze next turn is resisted, the turn after works again
    __fresh(1, 0); __put("enemy", "kappa_beast"); await __play("freeze_seal");
    const f0 = S.keeperFrozen; await __end();
    o.freeze1 = { f0, pHp: S.pHp, intentIdx: S.intentIdx, frozenLeft: S.keeperFrozen };
    S.energy = 99; await __play("freeze_seal"); o.freeze2 = { frozen: S.keeperFrozen, beastFrozen: S.eBeasts[0].frozenTurn === S.turn };
    S.pHp = 30; await __end(); o.freeze2.pHp = S.pHp; o.freeze2.summoned = S.eBeasts.some((b) => b.id === "neko_beast");
    S.energy = 99; await __play("freeze_seal"); o.freeze3 = S.keeperFrozen;

    // burn ticks on the keeper at the start of its turn, twice, then stops
    __fresh(1, 2); const b0 = S.eHp; await __play("tama_fox"); const afterHit = S.eHp;
    await __end(); const t1 = { eHp: S.eHp, turns: S.burnTurns };
    S.intentIdx = 0; S.eBlk = 0; S.pHp = 30; await __end(); const t2 = { eHp: S.eHp, turns: S.burnTurns, burn: S.burn };
    S.intentIdx = 0; S.eBlk = 0; await __end();
    o.burn = { hit: b0 - afterHit, t1: afterHit - t1.eHp, t2: t1.eHp - t2.eHp, t3: t2.eHp - S.eHp, turnsAfter: t2.turns, burn: t2.burn };
    __fresh(1, 0); S.burn = 3; S.burnTurns = 2; S.eHp = 2; endTurn(); await __wait(650);
    o.burnKill = { over: S.over, pHp: S.pHp, intentIdx: S.intentIdx }; await __wait(1000);

    // losing on the keeper's turn records kind 2 and the hit
    __fresh(1, 0); S.pHp = 5; await __end(); o.lose = S.endState;
    // 遺言 🛡 earned on the keeper's turn
    __fresh(1, 0); __put("player", "stone_beast", { hp: 1 }); await __end();
    o.drOnFoeTurn = { pBlk: S.pBlk, died: S.discard.includes("stone_beast") };
    return o;
  });
  check("(K) attack intent: your 🛡 absorbs first, 🛡 resets at your next turn", en.atkBlk.pHp === 29 && en.atkBlk.pBlk === 0, JSON.stringify(en.atkBlk));
  check("(K) guard intent adds keeper 🛡", en.grd === 10, String(en.grd));
  check("(K) your 鎮守 takes the attack (you take none), dies to the discard, and its ⚔ hits back",
    en.taunt.pHp === 30 && en.taunt.beast === 0 && en.taunt.discard && en.taunt.keeper === 2, JSON.stringify(en.taunt));
  check("(K) a 玉甲 taunt negates the keeper's attack once", en.tauntJade.pHp === 30 && en.tauntJade.hp === 3 && en.tauntJade.used, JSON.stringify(en.tauntJade));
  check("(K) summon intent puts the beast on the keeper's board; it does not attack the turn it lands",
    JSON.stringify(en.sum.board) === '["neko_beast"]' && en.sum.pHp === 30, JSON.stringify(en.sum));
  check("(K) summon intent on a full board summons nothing", en.sumFull === 3, String(en.sumFull));
  check("(K) the keeper's 戰吼 beast (鬼) hits you for 2 on summon", en.eBc.pHp === 28 && en.eBc.board.includes("oni_beast"), JSON.stringify(en.eBc));
  check("(K) foxfire intent: 7 now, then 3 🔥 at the turn's end, cleared", en.fox.pHp === 20 && en.fox.pBurn === 0, JSON.stringify(en.fox));
  check("(K) break intent goes past your taunt to you", en.brk.pHp === 19 && en.brk.taunt === 5, JSON.stringify(en.brk));
  check("(K) keeper's beast with nothing in the way hits you; your 🛡 absorbs first", en.beastFace === 29, String(en.beastFace));
  check("(K) keeper's beast must hit your taunt, and takes its ⚔ back", en.beastTaunt.pHp === 30 && en.beastTaunt.taunt === 3 && en.beastTaunt.theirs === 3, JSON.stringify(en.beastTaunt));
  check("(K) keeper's beast may hit a visible beast of yours instead of you", en.randBeast.pHp === 30 && en.randBeast.mine === 0, JSON.stringify(en.randBeast));
  check("(K) keeper's beast never picks a 隱匿 beast — it hits you", en.randStealth.pHp === 28 && en.randStealth.mine === 2, JSON.stringify(en.randStealth));
  check("(K) a keeper beast summoned this turn does not attack", en.sick === 30, String(en.sick));
  check("(K) keeper 土金 wall synergy: +3 🛡 with 2 earth/metal beasts", en.eWall === 3 + 10, String(en.eWall));
  check("(K) your 土金 wall synergy: +3 🛡 at your new turn", en.pWall === 3, String(en.pWall));
  check("(K) 凝滯: the keeper skips its intent (intent still advances)", en.freeze1.f0 && en.freeze1.pHp === 30 && en.freeze1.intentIdx === 1 && !en.freeze1.frozenLeft, JSON.stringify(en.freeze1));
  check("(K) 凝滯 next turn: the keeper resists (acts: summons), its beasts are still frozen (no hit)", en.freeze2.frozen === false && en.freeze2.beastFrozen && en.freeze2.summoned && en.freeze2.pHp === 30, JSON.stringify(en.freeze2));
  check("(K) 凝滯 the turn after the resist window works again", en.freeze3 === true, String(en.freeze3));
  check("(K) burn: 8 hit, then 3 at each of the next 2 keeper turns, then stops",
    en.burn.hit === 8 && en.burn.t1 === 3 && en.burn.t2 === 3 && en.burn.t3 === 0 && en.burn.turnsAfter === 0 && en.burn.burn === 0, JSON.stringify(en.burn));
  check("(K) a burn tick that drops the keeper to 0 wins before it acts", en.burnKill.over === true && en.burnKill.pHp === 30 && en.burnKill.intentIdx === 0, JSON.stringify(en.burnKill));
  check("(K) dying on the keeper's turn records kind 2 and the hit", en.lose && en.lose.won === false && en.lose.kind === 2 && en.lose.v === 8, JSON.stringify(en.lose));

  // ================= findings: pinned so a fix shows up, reported instead of failing =================
  const leg = await page.evaluate(async () => {
    __fresh(1); S.legUsed = { yamata: true }; const ok = legSummonOk("player", "yamata");
    await __play("yamata"); return { lockSays: ok, summoned: S.pBeasts.some((b) => b.id === "yamata") };
  });
  finding("playCard ignores the legendary lock: legSummonOk('player') is false but the player still summons it (the keeper's side is checked in endTurn)",
    leg.lockSays === false && leg.summoned, JSON.stringify(leg));
  finding("遺言 🛡 earned on the keeper's turn is wiped by the pBlk reset before you can use it",
    en.drOnFoeTurn.died && en.drOnFoeTurn.pBlk === 0, JSON.stringify(en.drOnFoeTurn));

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

if (findings.length) console.log(`\nfindings (reported, not failing):\n- ${findings.join("\n- ")}`);
console.log(fails.length ? `\ncombat-turns FAILED (${fails.length}): ${fails.join("; ")}` : "\ncombat-turns ok");
process.exit(fails.length ? 1 : 0);
