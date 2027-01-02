// Pactbound — core rules pins (coverage burn, 2026-12-07).
// The other suites pin layout (focus lock, screen-first). This one pins the rules that break silently:
//   (A) pack economy: odds tables, pity (hard 30 / first-legendary by pack 8 / epic 8 / ten-pull promise),
//       collection caps and excess → 玉屑 conversion, crafting, printed expected yield
//   (B) save file: corrupt save falls back to a fresh one, old saves are migrated, deck validation, duel gold
//   (C) combat: block + per-turn direct-damage cap, 玉甲 / 重生 / 蝕骨 / 遺言, 鎮守 + 隱匿 targeting,
//       相生 chain, 火 synergy, 汲生 heal cap, deck limits, 斷契
//   (D) every language table has the same keys as zh (a missing key renders "undefined" or throws)
//   (E) tester unlock: wrong code refused, right code (trimmed, any case) sets the flag
// Pure engine functions are called in the page with a seeded RNG, so results are deterministic.
//
// Usage:
//   node tests/core-logic.mjs                    # the repo's index.html, served locally
//   node tests/core-logic.mjs --file other.html  # any other build
//   node tests/core-logic.mjs --url https://pactbound.dawnstudio.app/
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

// in-page helpers: a seeded RNG (mulberry32), a fresh economy state, a minimal duel state
const HELPERS = `
window.__rng = function (seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
window.__seq = function (xs) { var i = 0; return function () { return xs[Math.min(i++, xs.length - 1)]; }; };
window.__st = function (o) { return Object.assign({ col: {}, gild: {}, shards: 0, pityLeg: 0, pityEpic: 0, totalPacks: 0, everLeg: true, tenPromise: false }, o || {}); };
window.__beast = function (id, o) { var c = CARDS[id]; return Object.assign({ id: id, atk: c.atk || 1, hp: c.hp || 3, maxHp: c.hp || 3, taunt: false, jade: false, jadeUsed: false, reborn: false, rebornUsed: false, poison: false, leech: false, windfury: false, stealth: false, revealed: false, bc: null, dr: null, bornTurn: 0, actTurn: -1, actCount: 0 }, o || {}); };
window.__duel = function () { S = { turn: 1, eHp: 30, eMax: 30, pHp: 30, pMax: 42, eBlk: 0, pBlk: 0, dmgDealt: 0, dmgCapLeft: null, pBeasts: [], eBeasts: [], discard: [], eDiscard: [], deckIds: [], legUsed: {}, eLegUsed: {}, shengChain: 0, eShengChain: 0, lastElem: null, eLastElem: null }; return S; };
`;

try {
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: "load" });
  await page.addScriptTag({ content: HELPERS });

  // ================= (A) pack economy =================
  const odds = await page.evaluate(() => {
    const sum = (t) => Object.values(t).reduce((a, b) => a + b, 0);
    const pools = ECORARS.map((r) => [r, ECO_pool(r, null).length]);
    return { norm: sum(ECOCFG.norm), guar: sum(ECOCFG.guar), pools, exp: ECO_expected() };
  });
  check("(A) normal-slot odds total 100%", Math.abs(odds.norm - 100) < 1e-9, odds.norm);
  check("(A) guaranteed-slot odds total 100% and have no common", Math.abs(odds.guar - 100) < 1e-9, odds.guar);
  check("(A) every rarity has cards to pull", odds.pools.every(([, n]) => n > 0), JSON.stringify(odds.pools));
  check("(A) printed expected yield = 5 cards/pack, legendary ≈ 1 per 13.5 packs",
    Math.abs(odds.exp.total - 5) < 1e-9 && Math.abs(odds.exp.legPacks - 1 / (4 * 0.011 + 0.03)) < 1e-9, JSON.stringify(odds.exp));

  const roll = await page.evaluate(() => [0, 0.7199, 0.72, 0.9449, 0.945, 0.9889, 0.989, 0.99999].map((x) => ECO_rollRarity(ECOCFG.norm, () => x)));
  check("(A) rarity roll boundaries match the table (72 / 22.5 / 4.4 / 1.1)",
    JSON.stringify(roll) === JSON.stringify(["common", "common", "rare", "rare", "epic", "epic", "legendary", "legendary"]), roll.join(","));

  const pity = await page.evaluate(() => {
    const lowRng = () => 0.0001; // every roll lands on the first (lowest) rarity
    const out = {};
    let st = __st({ pityLeg: ECOCFG.legPity });
    let r = ECO_openPack(st, "gen", lowRng);
    out.hard = { forced: r.forced, slot5: r.cards[4].rarity, pityAfter: st.pityLeg, ever: st.everLeg };
    st = __st({ everLeg: false, totalPacks: ECOCFG.firstLegPacks - 1 });
    r = ECO_openPack(st, "gen", lowRng);
    out.first = { forced: r.forced, slot5: r.cards[4].rarity, ever: st.everLeg, total: st.totalPacks };
    st = __st({ pityEpic: ECOCFG.epicPity });
    r = ECO_openPack(st, "gen", lowRng);
    out.epic = { forced: r.forced, slot5: r.cards[4].rarity, pityEpicAfter: st.pityEpic };
    st = __st({ pityLeg: 3, pityEpic: 2, totalPacks: 20 });
    r = ECO_openPack(st, "gen", lowRng); // no force: slot 5 rolls rare
    out.plain = { forced: r.forced, rars: r.cards.map((c) => c.rarity), pityLeg: st.pityLeg, pityEpic: st.pityEpic, total: st.totalPacks, n: r.cards.length };
    // 1000 packs from a seeded RNG: hard pity must hold — never 31 packs in a row without a legendary
    st = __st({ everLeg: false }); const rng = __rng(7); let run = 0, worst = 0, firstLeg = -1;
    for (let i = 0; i < 1000; i++) { r = ECO_openPack(st, "gen", rng); if (r.legCount) { if (firstLeg < 0) firstLeg = i + 1; run = 0; } else { run++; worst = Math.max(worst, run); } }
    out.sim = { worst, firstLeg, total: st.totalPacks };
    return out;
  });
  check("(A) legendary hard pity: after 30 dry packs slot 5 is legendary and pity resets", pity.hard.forced === "legendary" && pity.hard.slot5 === "legendary" && pity.hard.pityAfter === 0 && pity.hard.ever === true, JSON.stringify(pity.hard));
  check("(A) first-legendary pity: pack 8 of a fresh save is legendary", pity.first.forced === "legendary" && pity.first.slot5 === "legendary" && pity.first.ever && pity.first.total === 8, JSON.stringify(pity.first));
  check("(A) epic pity: after 8 packs without epic+ slot 5 is epic+ and the counter resets", pity.epic.forced === "epicPlus" && /epic|legendary/.test(pity.epic.slot5) && pity.epic.pityEpicAfter === 0, JSON.stringify(pity.epic));
  check("(A) a normal pack: 5 cards, slot 5 never common, pity counters +1, total +1",
    pity.plain.n === 5 && pity.plain.rars[4] === "rare" && pity.plain.pityLeg === 4 && pity.plain.pityEpic === 3 && pity.plain.total === 21, JSON.stringify(pity.plain));
  check("(A) 1000 seeded packs: never more than 30 dry packs, first legendary by pack 8", pity.sim.worst <= 30 && pity.sim.firstLeg > 0 && pity.sim.firstLeg <= 8 && pity.sim.total === 1000, JSON.stringify(pity.sim));

  const ten = await page.evaluate(() => {
    const st = __st({ everLeg: true });
    const lowRng = () => 0.0001;
    const a = ECO_openTen(st, "gen", lowRng);
    const promiseAfterDry = st.tenPromise;
    const b = ECO_openTen(st, "gen", lowRng);
    return { aForced: a.packs[9].forced, aSlot: a.packs[9].cards[4].rarity, aLegs: a.legCount, promiseAfterDry, bForced: b.packs[9].forced, bSlot: b.packs[9].cards[4].rarity, promiseAfterHit: st.tenPromise, n: a.packs.length };
  });
  check("(A) ten-pull: pack 10 slot 5 is epic+", ten.n === 10 && ten.aForced === "epicPlus" && /epic|legendary/.test(ten.aSlot), JSON.stringify(ten));
  check("(A) ten-pull promise: a dry ten makes the next ten's pack 10 a legendary, then the promise clears",
    ten.aLegs === 0 && ten.promiseAfterDry === true && ten.bForced === "legendary" && ten.bSlot === "legendary" && ten.promiseAfterHit === false, JSON.stringify(ten));

  const caps = await page.evaluate(() => {
    const out = {};
    // a collection holding every card at its cap: everything pulled is excess and converts to shards
    const col = {}; for (const id in CARDS) col[id] = ECO_capOf(CARDS[id].rarity || "common");
    let st = __st({ col: Object.assign({}, col) });
    const before = JSON.stringify(st.col);
    const r = ECO_openPack(st, "gen", __rng(3));
    const expect = r.cards.reduce((s, c) => s + (c.gilded ? ECOCFG.craft[c.rarity] : ECOCFG.disen[c.rarity]), 0);
    out.full = { allExcess: r.cards.every((c) => c.excess), colSame: JSON.stringify(st.col) === before, shards: st.shards, expect, rShards: r.shards };
    // duplicate protection: with one common uncapped, every common pull goes to it
    const commons = ECO_pool("common", null); const free = commons[0];
    st = __st({ col: Object.assign({}, col, { [free]: 0 }) });
    const r2 = ECO_openPack(st, "gen", () => 0.0001);
    out.protect = { firstId: r2.cards[0].id, free, isNew: r2.cards[0].isNew };
    // element pack: slots 1–3 draw that element while it has uncapped cards of the rolled rarity;
    // once they are capped, duplicate protection wins (another element, not 玉屑); everything capped → element again
    const fireCommons = ECO_pool("common", "fire");
    st = __st();
    const r3 = ECO_openPack(st, "fire", () => 0.0001); // all 4 normal slots roll common
    out.elem = { n: fireCommons.length, got: r3.cards.slice(0, 3).map((c) => CARDS[c.id].elem + (c.excess ? "+excess" : "")) };
    st = __st({ col: Object.assign({}, col) });
    out.elemAllCapped = ECO_openPack(st, "fire", () => 0.0001).cards.slice(0, 3).map((c) => CARDS[c.id].elem);
    out.capLeg = ECO_capOf("legendary"); out.capCommon = ECO_capOf("common");
    return out;
  });
  check("(A) caps: legendary 1, others 2", caps.capLeg === 1 && caps.capCommon === 2);
  check("(A) excess pulls never raise the collection and convert to 玉屑 (gilded at craft cost)",
    caps.full.allExcess && caps.full.colSame && caps.full.shards === caps.full.expect && caps.full.rShards === caps.full.expect, JSON.stringify(caps.full));
  check("(A) duplicate protection steers pulls to cards still under the cap", caps.protect.firstId === caps.protect.free && caps.protect.isNew, JSON.stringify(caps.protect));
  { const want = Array.from({ length: 3 }, (_, i) => (i < 2 * caps.elem.n ? "fire" : "other"));
    const got = caps.elem.got.map((g) => (g === "fire" ? "fire" : /\+excess/.test(g) ? g : "other"));
    check("(A) element pack: slots 1–3 are that element until its cards hit the cap, then protection picks another element",
      caps.elem.n > 0 && JSON.stringify(got) === JSON.stringify(want), JSON.stringify(caps.elem)); }
  check("(A) element pack with the whole collection capped still draws that element", caps.elemAllCapped.every((e) => e === "fire"), caps.elemAllCapped.join(","));

  const craft = await page.evaluate(() => {
    const rare = ECO_pool("rare", null)[0], leg = ECO_pool("legendary", null)[0];
    const st = __st({ shards: 150 });
    const a = ECO_craft(st, "no_such_card");
    const b = ECO_craft(st, leg);
    const c = ECO_craft(st, rare);
    const shardsAfter = st.shards, owned = st.col[rare];
    st.shards = 10000; ECO_craft(st, rare);
    const d = ECO_craft(st, rare);
    return { a, b, c, shardsAfter, owned, d, legCost: ECOCFG.craft.legendary };
  });
  check("(A) craft: unknown card refused", craft.a.ok === false && craft.a.why === "nocard");
  check("(A) craft: short of 玉屑 refused with the exact shortfall", craft.b.ok === false && craft.b.why === "shards" && craft.b.need === craft.legCost - 150, JSON.stringify(craft.b));
  check("(A) craft: success takes the craft cost and adds the card", craft.c.ok && craft.c.cost === 100 && craft.shardsAfter === 50 && craft.owned === 1, JSON.stringify(craft));
  check("(A) craft: refused at the cap", craft.d.ok === false && craft.d.why === "cap", JSON.stringify(craft.d));

  // ================= (B) save file =================
  const save = await page.evaluate(() => {
    const out = {};
    const OLD = "yuqian-save-v1", clear = () => { localStorage.clear(); ES = null; };
    clear(); localStorage.setItem(ECO_KEY, "{not json"); const s1 = ECO_load();
    out.corrupt = { text: localStorage.getItem(ECO_KEY + ".corrupt"), gold: s1.gold, gen: s1.packs.gen, owned: Object.keys(s1.col).length, saved: !!JSON.parse(localStorage.getItem(ECO_KEY)) };
    const first = JSON.stringify({ v: 1, col: { [startDeck()[0]]: 1 }, shards: 5, gold: 77, packs: { gen: 1 } });
    clear(); localStorage.setItem(ECO_KEY, JSON.stringify({ v: 1, data: { ...JSON.parse(first), v: undefined } })); const s2 = ECO_load();
    out.migrate = { gold: s2.gold, gild: s2.gild, bundles: s2.bundles, fire: s2.packs.fire, metal: s2.packs.metal };
    ECO_save(); ES.gold = 78; ECO_save(); localStorage.setItem(ECO_KEY, "{broken"); ES = null; out.backup = ECO_load().gold;
    clear(); localStorage.setItem(OLD, first); const s4 = { ...ECO_load() }; ES.gold = 90; ECO_save(); ES = null; out.old = { gold: s4.gold, cards: Object.keys(s4.col).length, newer: ECO_load().gold, kept: localStorage.getItem(OLD) === first };
    const v2 = JSON.stringify({ v: 2, col: {}, gold: 99999 }); clear(); localStorage.setItem(OLD, v2); const s3 = ECO_load();
    out.wrongVer = s3.gold; out.wrongKept = localStorage.getItem(OLD) === v2; clear();
    // deck validation against the default save
    ES = ECO_defaultSave(); const sd = startDeck();
    out.deck = {
      start: ECO_deckValid(sd), short: ECO_deckValid(sd.slice(0, 11)), none: ECO_deckValid(null),
      long: ECO_deckValid(sd.concat(sd, sd).slice(0, 25)), unknown: ECO_deckValid(sd.slice(0, 11).concat(["no_such_card"])),
      unowned: (() => { const other = Object.keys(CARDS).find((id) => !ES.col[id]); return ECO_deckValid(sd.slice(0, 11).concat([other])); })(),
    };
    ES.deck = sd.slice(0, 5); out.runDeckFallback = JSON.stringify(ECO_runDeck()) === JSON.stringify(sd);
    // duel gold: first clear pays the first-clear rate, repeats pay the repeat rate
    ES = ECO_defaultSave(); const g0 = ES.gold;
    ECO_onDuelWin(0); const g1 = ES.gold; ECO_onDuelWin(0); const g2 = ES.gold; ECO_onDuelWin(2); const g3 = ES.gold;
    out.gold = { first: g1 - g0, repeat: g2 - g1, d3first: g3 - g2, wins: ES.wins, table: ECO_DUEL_GOLD };
    // reward pick at the cap converts to 玉屑 instead of exceeding the cap
    const cid = startDeck().find((id) => (CARDS[id].rarity || "common") === "common"); ES.col[cid] = 2; const sh0 = ES.shards;
    ECO_onRewardPick(cid); out.rewardCap = { owned: ES.col[cid], shards: ES.shards - sh0, disen: ECOCFG.disen.common };
    return out;
  });
  check("(B) corrupt save → fresh save (200 gold, 3 general packs, start deck owned) written back",
    save.corrupt.text === "{not json" && save.corrupt.gold === 200 && save.corrupt.gen === 3 && save.corrupt.owned > 0 && save.corrupt.saved, JSON.stringify(save.corrupt));
  check("(B) an old save keeps its gold and gains gild / bundles / every pack type",
    save.migrate.gold === 77 && save.migrate.gild && typeof save.migrate.gild === "object" && save.migrate.bundles && save.migrate.bundles.starter === false && save.migrate.fire === 0 && save.migrate.metal === 0, JSON.stringify(save.migrate));
  check("(B) an old save of an unknown version is not trusted, and not deleted", save.wrongVer === 200 && save.wrongKept, save.wrongVer);
  check("(B) a damaged save comes back from its backup", save.backup === 77, save.backup);
  check("(B) the save of the old build moves over, its key unchanged; later the newer save wins", save.old.gold === 77 && save.old.cards === 1 && save.old.newer === 90 && save.old.kept, JSON.stringify(save.old));
  const told = async (init, want) => { const p = await ctx.newPage(); await p.addInitScript(init); await p.goto(url, { waitUntil: "load" }); const text = await p.evaluate(() => [...document.querySelectorAll(".toast")].map((t) => t.textContent).join()); await p.close(); return want.test(text) || text; };
  const blocked = await told(() => { for (const k of ["getItem", "setItem"]) Storage.prototype[k] = () => { throw new Error("blocked"); }; }, /儲唔到/);
  check("(B) blocked storage: the player is told", blocked === true, blocked);
  check("(B) deck rules: start deck valid; <12, >24, unknown, unowned, none all refused",
    save.deck.start && !save.deck.short && !save.deck.none && !save.deck.long && !save.deck.unknown && !save.deck.unowned, JSON.stringify(save.deck));
  check("(B) an invalid saved deck falls back to the start deck", save.runDeckFallback);
  check("(B) duel gold: first clear vs repeat rates per duel",
    save.gold.first === save.gold.table[0][0] && save.gold.repeat === save.gold.table[0][1] && save.gold.d3first === save.gold.table[2][0] && save.gold.wins === 3, JSON.stringify(save.gold));
  check("(B) a reward pick at the cap gives 玉屑, not a 3rd copy", save.rewardCap.owned === 2 && save.rewardCap.shards === save.rewardCap.disen, JSON.stringify(save.rewardCap));

  // ================= (C) combat rules =================
  const cmb = await page.evaluate(() => {
    const out = {}; const anyBeast = Object.keys(CARDS).find((id) => CARDS[id].type === "sum");
    // block absorbs first, then the per-turn direct cap truncates
    __duel(); S.eBlk = 4; S.dmgCapLeft = 3;
    const real = dealDamage(10);
    out.dmg = { real, eHp: S.eHp, eBlk: S.eBlk, cap: S.dmgCapLeft, trunc: S._trunc, dealt: S.dmgDealt };
    __duel(); out.capNull = dealDamage(5) === 5 && S.eHp === 25;
    out.turnCap = [turnDirectCap(42), turnDirectCap(1), turnDirectCap(24)];
    // 玉甲: first hit fully negated, second lands
    __duel(); let b = __beast(anyBeast, { hp: 5, jade: true }); S.eBeasts.push(b);
    const j1 = damageBeast("enemy", b, 3); const hp1 = b.hp; const j2 = damageBeast("enemy", b, 3);
    out.jade = { n1: j1.negated, hp: hp1, n2: j2.negated, hp2: b.hp };
    // 重生: survives the first death at 1 hp, dies on the second
    __duel(); b = __beast(anyBeast, { hp: 2, reborn: true }); S.pBeasts.push(b);
    const r1 = damageBeast("player", b, 9); const hpAfter = b.hp; const r2 = damageBeast("player", b, 9);
    out.reborn = { re: r1.reborned, died1: r1.died, hpAfter, died2: r2.died, left: S.pBeasts.length, discard: S.discard.slice() };
    // 蝕骨: any hit kills outright
    __duel(); b = __beast(anyBeast, { hp: 20 }); S.eBeasts.push(b);
    out.poison = damageBeast("enemy", b, 1, { poison: true }).died;
    // 遺言: heal capped at max hp; block goes to the owner
    __duel(); S.pHp = 40; b = __beast(anyBeast, { hp: 1, dr: { kind: "heal", v: 5 } }); S.pBeasts.push(b); damageBeast("player", b, 1);
    out.drHeal = S.pHp;
    __duel(); b = __beast(anyBeast, { hp: 1, dr: { kind: "blk", v: 4 } }); S.eBeasts.push(b); damageBeast("enemy", b, 1);
    out.drBlk = S.eBlk;
    // a beast not on the board takes nothing
    __duel(); out.offBoard = damageBeast("enemy", __beast(anyBeast), 5).dealt;
    // 鎮守 + 隱匿 targeting
    __duel(); S.turn = 1;
    const hid = __beast(anyBeast, { taunt: true, stealth: true, bornTurn: 1 }), wall = __beast(anyBeast, { taunt: true }), plain = __beast(anyBeast);
    S.eBeasts = [plain, hid, wall];
    out.taunt = { idx: tauntIdxOf(S.eBeasts) };
    S.pBeasts = [__beast(anyBeast, { bornTurn: 0 })]; selBeast = 0;
    out.taunt.keeper = keeperTargetable(); out.taunt.plain = beastTargetable(0); out.taunt.hidden = beastTargetable(1); out.taunt.wall = beastTargetable(2);
    S.eBeasts = [plain]; out.taunt.keeperNoTaunt = keeperTargetable();
    S.pBeasts[0].bornTurn = 1; out.taunt.summonSick = keeperTargetable(); S.pBeasts[0].charge = true; out.taunt.charge = keeperTargetable();
    S.turn = 2; out.taunt.stealthExpired = stealthActive(hid) === false;
    selBeast = -1;
    // 相生 chain: wood→fire→earth bursts on the 3rd, a break restarts it
    __duel();
    out.sheng = [trackSheng("player", "wood"), trackSheng("player", "fire"), trackSheng("player", "earth"), S.shengChain];
    __duel(); out.shengBreak = [trackSheng("player", "wood"), trackSheng("player", "water"), S.shengChain, trackSheng("enemy", "wood"), S.shengChain];
    // 火 synergy: +1 atk to fire beasts with 2+ fire on that seat only
    const fire = Object.keys(CARDS).find((id) => CARDS[id].type === "sum" && CARDS[id].elem === "fire");
    __duel(); const f1 = __beast(fire, { atk: 3 }), f2 = __beast(fire, { atk: 2 });
    S.pBeasts = [f1]; const solo = effAtkSide("player", f1);
    S.pBeasts = [f1, f2]; const pair = effAtkSide("player", f1); const otherSeat = effAtkSide("enemy", f1);
    out.fire = { solo, pair, otherSeat };
    // 汲生 heal capped at max
    __duel(); S.pHp = 40; out.leech = [leechHeal("player", f1, 5), S.pHp, leechHeal("player", f1, 0)];
    // deck limits: legendary 1, others 2
    const leg = Object.keys(CARDS).find((id) => CARDS[id].rarity === "legendary"), com = Object.keys(CARDS).find((id) => (CARDS[id].rarity || "common") === "common");
    out.limit = [deckLimitOk([], leg), deckLimitOk([leg], leg), deckLimitOk([com], com), deckLimitOk([com, com], com), deckLimitOk([], "no_such_card")];
    // 斷契 strips every keyword
    const sv = __beast(anyBeast, { taunt: true, jade: true, reborn: true, windfury: true, leech: true, poison: true, stealth: true, bc: { kind: "dmgK", v: 2 }, dr: { kind: "heal", v: 3 } });
    applySever(sv); out.sever = { kw: [sv.taunt, sv.jade, sv.reborn, sv.windfury, sv.leech, sv.poison, sv.stealth].some(Boolean), bc: sv.bc, dr: sv.dr, silenced: sv.silenced };
    S = null;
    return out;
  });
  check("(C) block absorbs first, then the per-turn cap truncates (10 dmg, 4 block, cap 3 → 3 real)",
    cmb.dmg.real === 3 && cmb.dmg.eHp === 27 && cmb.dmg.eBlk === 0 && cmb.dmg.cap === 0 && cmb.dmg.trunc === 3 && cmb.dmg.dealt === 3, JSON.stringify(cmb.dmg));
  check("(C) no cap set → full damage", cmb.capNull);
  check("(C) per-turn direct cap = 40% of max 🩸, min 1", JSON.stringify(cmb.turnCap) === "[17,1,10]", JSON.stringify(cmb.turnCap));
  check("(C) 玉甲 negates the first hit only", cmb.jade.n1 === true && cmb.jade.hp === 5 && cmb.jade.n2 === false && cmb.jade.hp2 === 2, JSON.stringify(cmb.jade));
  check("(C) 重生: first death → 1 🩸, second death removes it to the discard",
    cmb.reborn.re && !cmb.reborn.died1 && cmb.reborn.hpAfter === 1 && cmb.reborn.died2 && cmb.reborn.left === 0 && cmb.reborn.discard.length === 1, JSON.stringify(cmb.reborn));
  check("(C) 蝕骨: a 1-damage hit kills any beast", cmb.poison === true);
  check("(C) 遺言 heal is capped at max 🩸; 遺言 block goes to the owner", cmb.drHeal === 42 && cmb.drBlk === 4, `${cmb.drHeal} / ${cmb.drBlk}`);
  check("(C) a beast not on the board takes no damage", cmb.offBoard === 0);
  check("(C) 鎮守: hidden (隱匿) taunt is skipped; only the visible taunt can be hit; keeper blocked",
    cmb.taunt.idx === 2 && cmb.taunt.wall && !cmb.taunt.plain && !cmb.taunt.hidden && !cmb.taunt.keeper, JSON.stringify(cmb.taunt));
  check("(C) keeper attackable with no taunt; not by a beast summoned this turn unless it has charge",
    cmb.taunt.keeperNoTaunt && !cmb.taunt.summonSick && cmb.taunt.charge, JSON.stringify(cmb.taunt));
  check("(C) 隱匿 ends after the beast's first turn", cmb.taunt.stealthExpired);
  check("(C) 相生: wood→fire→earth bursts on the 3rd and resets", JSON.stringify(cmb.sheng) === "[false,false,true,0]", JSON.stringify(cmb.sheng));
  check("(C) 相生: an off-cycle element restarts the chain; seats keep separate chains", JSON.stringify(cmb.shengBreak) === "[false,false,1,false,1]", JSON.stringify(cmb.shengBreak));
  check("(C) 火 synergy: +1 atk with 2+ fire beasts on that seat only", cmb.fire.solo === 3 && cmb.fire.pair === 4 && cmb.fire.otherSeat === 3, JSON.stringify(cmb.fire));
  check("(C) 汲生 heal capped at max 🩸, zero heals nothing", JSON.stringify(cmb.leech) === "[2,42,0]", JSON.stringify(cmb.leech));
  check("(C) deck limits: legendary 1 copy, others 2, unknown card refused", JSON.stringify(cmb.limit) === "[true,false,true,false,false]", JSON.stringify(cmb.limit));
  check("(C) 斷契 strips every keyword, 戰吼 and 遺言", !cmb.sever.kw && cmb.sever.bc === null && cmb.sever.dr === null && cmb.sever.silenced, JSON.stringify(cmb.sever));

  // ================= (D) language tables =================
  const langs = await page.evaluate(() => {
    const diff = (tbl) => { const base = Object.keys(tbl.zh); const res = {}; for (const l of Object.keys(tbl)) { const ks = Object.keys(tbl[l]); const miss = base.filter((k) => !ks.includes(k)); const extra = ks.filter((k) => !base.includes(k)); if (miss.length || extra.length) res[l] = { miss, extra }; } return { langs: Object.keys(tbl), res }; };
    const cardNames = Object.keys(STR).map((l) => { const prev = LANG; LANG = l; const bad = Object.keys(CARDS).filter((id) => { const n = cardName(id); return !n || /undefined/.test(n); }); LANG = prev; return [l, bad]; }).filter(([, bad]) => bad.length);
    return { str: diff(STR), eco: diff(ECO_STR), cardNames };
  });
  check("(D) game strings: every language has zh's keys", Object.keys(langs.str.res).length === 0 && langs.str.langs.length >= 4, JSON.stringify(langs.str));
  check("(D) economy strings: every language has zh's keys", Object.keys(langs.eco.res).length === 0 && langs.eco.langs.length >= 4, JSON.stringify(langs.eco));
  check("(D) every card has a name in every language", langs.cardNames.length === 0, JSON.stringify(langs.cardNames));

  // ================= (E) tester unlock =================
  const tu = await page.evaluate(() => {
    const code = (TU_applyCode.toString().match(/v===\"([^\"]+)\"/) || [])[1];
    const host = document.createElement("input"); host.id = "tuCode"; document.body.appendChild(host);
    localStorage.removeItem(TU_KEY);
    host.value = "WRONG-CODE"; try { TU_applyCode(); } catch (e) {}
    const afterBad = { flag: localStorage.getItem(TU_KEY), ok: TU_ok };
    host.value = "  " + String(code).toLowerCase() + " "; try { TU_applyCode(); } catch (e) {}
    const afterGood = { flag: localStorage.getItem(TU_KEY), ok: TU_ok };
    host.remove(); localStorage.removeItem(TU_KEY);
    return { found: !!code, afterBad, afterGood };
  });
  check("(E) a wrong code is refused and sets nothing", tu.afterBad.flag === null && tu.afterBad.ok === false, JSON.stringify(tu.afterBad));
  check("(E) the right code, trimmed and in any case, sets the tester flag", tu.found && tu.afterGood.flag === "1" && tu.afterGood.ok === true, JSON.stringify(tu.afterGood));

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

console.log(fails.length ? `\ncore-logic FAILED (${fails.length}): ${fails.join("; ")}` : "\ncore-logic ok");
process.exit(fails.length ? 1 : 0);
