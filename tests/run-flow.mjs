// Pactbound — run-flow pins (coverage burn, 2026-12-09).
// core-logic.mjs pins pure rules; this suite pins the flow code that strings them together and was untested:
//   (F) turn + deck: drawCards reshuffle, startDuel setup (tutorial hand, energy, keeper 🩸), playCard refusals
//       (no ⚡ / board full) and costs, card conservation (no card made or lost across a summon + turns),
//       beastCanAct (summoning sickness, 突襲, 連擊), legendary once per duel, a full endTurn cycle
//   (G) run flow: winDuel pays once and heals 8 (capped), reward picks respect caps, duel 3 win ends the run,
//       loseRun once, difficulty change mid-run does not touch the running duel, unknown tier ignored
//   (H) shop: gold pack buy refused when short, quest claimed once and only when done, starter / advanced
//       bundles are one-time, opening packs needs inventory
// Runs the real game functions in the page (timers awaited), so it pins behaviour, not just tables.
//
// Usage:
//   node tests/run-flow.mjs                    # the repo's index.html, served locally
//   node tests/run-flow.mjs --file other.html  # any other build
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
// wait until no animation / resolve step is pending
const settle = () => page.waitForFunction(() => !animLock && !resolving, null, { timeout: 15000 });

// count of every copy of the run deck: hand + draw pile + discard + player board
const COUNT = `window.__count = function () { return S.hand.length + S.drawPile.length + S.discard.length + S.pBeasts.length; };`;

try {
  // retry the first load once: a cold CDN fetch of the shared libs can stall past 30s
  try { await page.goto(url, { waitUntil: "load" }); } catch (e) { await page.goto(url, { waitUntil: "load" }); }
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: "load" });
  await page.addScriptTag({ content: COUNT });

  // ================= (F) turn + deck =================
  const draw = await page.evaluate(() => {
    S = { hand: [], drawPile: ["a"], discard: ["b", "c"] };
    drawCards(3); const reshuffled = { hand: S.hand.slice().sort(), draw: S.drawPile.length, discard: S.discard.length };
    S = { hand: [], drawPile: [], discard: [] }; drawCards(5); const empty = S.hand.length;
    S = null; return { reshuffled, empty };
  });
  check("(F) drawCards: an empty draw pile reshuffles the discard and keeps drawing",
    JSON.stringify(draw.reshuffled) === JSON.stringify({ hand: ["a", "b", "c"], draw: 0, discard: 0 }), JSON.stringify(draw.reshuffled));
  check("(F) drawCards: nothing left anywhere → stops, no crash", draw.empty === 0);

  const setup = await page.evaluate(() => {
    DIFF = "normal"; newRun();
    const d0 = { duel: S.duel, hand: S.hand.slice(), energy: S.energy, maxEn: S.maxEn, eHp: S.eHp, keeper: foe(0).hp, total: __count(), deck: S.deckIds.length, turn: S.turn, boards: S.pBeasts.length + S.eBeasts.length };
    S.over = false; startDuel(1);
    const d1 = { hand: S.hand.length, energy: S.energy, eHp: S.eHp, keeper: foe(1).hp, total: __count(), deck: S.deckIds.length, intentIdx: S.intentIdx };
    return { d0, d1 };
  });
  check("(F) duel 1 opens with the fixed tutorial hand and the tier's tutorial ⚡",
    JSON.stringify(setup.d0.hand) === JSON.stringify(["oni_claw", "kappa_beast", "kappa_wall", "tengu_blade"]) && setup.d0.energy === 4 && setup.d0.maxEn === 4 && setup.d0.turn === 1 && setup.d0.boards === 0, JSON.stringify(setup.d0));
  check("(F) duel start: keeper 🩸 from foe(i), every deck card is in hand or draw pile",
    setup.d0.eHp === setup.d0.keeper && setup.d0.total === setup.d0.deck && setup.d1.eHp === setup.d1.keeper && setup.d1.total === setup.d1.deck, JSON.stringify(setup));
  check("(F) later duels: 4-card hand, 3 ⚡, intent from the top", setup.d1.hand === 4 && setup.d1.energy === 3 && setup.d1.intentIdx === 0, JSON.stringify(setup.d1));

  // playCard refusals and costs (duel 2 state from above)
  const play = await page.evaluate(() => {
    const out = {};
    const spell = Object.keys(CARDS).find((id) => CARDS[id].type !== "sum" && CARDS[id].cost >= 1 && !CARDS[id].dmg && !CARDS[id].draw);
    const beast = Object.keys(CARDS).find((id) => CARDS[id].type === "sum" && CARDS[id].cost <= 2 && CARDS[id].rarity !== "legendary" && !CARDS[id].bc);
    out.ids = { spell, beast };
    // not enough ⚡: nothing changes
    S.hand = [spell]; S.energy = CARDS[spell].cost - 1; const e0 = S.energy;
    playCard(spell, null, 0);
    out.noEnergy = { hand: S.hand.slice(), energy: S.energy === e0, played: S.cardsPlayed };
    // board full: the 4th beast is refused and costs nothing
    S.pBeasts = [0, 1, 2].map(() => ({ id: beast, atk: 1, hp: 1, maxHp: 1, bornTurn: 0 }));
    S.hand = [beast]; S.energy = 3;
    playCard(beast, null, 0);
    out.boardFull = { hand: S.hand.slice(), energy: S.energy, board: S.pBeasts.length };
    S.pBeasts = [];
    return out;
  });
  check("(F) playCard: a card costing more ⚡ than you have is refused (hand, ⚡, count unchanged)",
    play.noEnergy.hand.length === 1 && play.noEnergy.energy && play.noEnergy.played === 0, JSON.stringify(play.noEnergy));
  check("(F) playCard: a 4th beast on a full board is refused and costs no ⚡",
    play.boardFull.hand.length === 1 && play.boardFull.energy === 3 && play.boardFull.board === 3, JSON.stringify(play.boardFull));

  // a real duel: summon a beast, play a spell, and check nothing is duplicated or lost
  await page.evaluate(() => { S.over = false; startDuel(1); });
  await settle();
  const before = await page.evaluate(() => ({ total: __count(), deck: S.deckIds.length }));
  const sum = await page.evaluate((ids) => {
    // put the beast in hand from the draw pile so the deck count is untouched
    const bi = S.drawPile.indexOf(ids.beast) >= 0 ? S.drawPile.indexOf(ids.beast) : -1;
    let id = ids.beast;
    if (bi >= 0) { S.drawPile.splice(bi, 1); S.hand.push(id); }
    else id = S.hand.find((x) => CARDS[x].type === "sum" && !CARDS[x].bc && CARDS[x].cost <= S.energy) || S.deckIds.find((x) => CARDS[x].type === "sum" && !CARDS[x].bc && CARDS[x].cost <= 3);
    if (!S.hand.includes(id)) { const di = S.drawPile.indexOf(id); if (di >= 0) S.drawPile.splice(di, 1); else { const xi = S.discard.indexOf(id); if (xi >= 0) S.discard.splice(xi, 1); } S.hand.push(id); }
    S.energy = 3; const e0 = S.energy, h0 = S.hand.length, cost = CARDS[id].cost;
    playCard(id, null, S.hand.indexOf(id));
    return { id, cost, spent: e0 - S.energy, handDrop: h0 - S.hand.length, board: S.pBeasts.length, played: S.cardsPlayed };
  }, play.ids);
  await settle();
  const after = await page.evaluate((id) => ({ total: __count(), inDiscard: S.discard.filter((x) => x === id).length, onBoard: S.pBeasts.filter((b) => b.id === id).length }), sum.id);
  check("(F) playCard: summoning spends its cost, leaves the hand and lands on the board",
    sum.spent === sum.cost && sum.handDrop === 1 && sum.board === 1 && sum.played === 1, JSON.stringify(sum));
  check("(F) card conservation: a summoned beast is on the board OR in the discard, never both (deck size holds)",
    after.total === before.deck && !(after.onBoard && after.inDiscard), JSON.stringify({ before, after }));

  // the beast dies → it reaches the discard once
  const death = await page.evaluate((id) => {
    const b = S.pBeasts[0]; if (!b) return null;
    damageBeast("player", b, 99);
    return { total: __count(), deck: S.deckIds.length, inDiscard: S.discard.filter((x) => x === id).length, deckCopies: S.deckIds.filter((x) => x === id).length };
  }, sum.id);
  check("(F) card conservation: after the beast dies the run still holds exactly deck-size cards",
    !!death && death.total === death.deck && death.inDiscard <= death.deckCopies, JSON.stringify(death));

  const act = await page.evaluate(() => {
    const out = {}; S.turn = 3;
    const mk = (o) => Object.assign({ id: "kappa_beast", atk: 1, hp: 3, bornTurn: 3, actTurn: -1, actCount: 0 }, o);
    out.fresh = beastCanAct(mk());
    out.rush = beastCanAct(mk({ rush: true }));
    out.charge = beastCanAct(mk({ charge: true }));
    const old = mk({ bornTurn: 1 }); out.old = beastCanAct(old);
    old.actTurn = 3; old.actCount = 1; out.oldAfter1 = beastCanAct(old);
    const wf = mk({ bornTurn: 1, windfury: true }); wf.actTurn = 3; wf.actCount = 1; out.wfAfter1 = beastCanAct(wf);
    wf.actCount = 2; out.wfAfter2 = beastCanAct(wf);
    S.turn = 4; out.nextTurn = beastCanAct(old);
    const leg = Object.keys(CARDS).find((id) => CARDS[id].rarity === "legendary" && CARDS[id].type === "sum") || Object.keys(CARDS).find((id) => CARDS[id].rarity === "legendary");
    const com = Object.keys(CARDS).find((id) => (CARDS[id].rarity || "common") === "common");
    S.legUsed = {}; S.eLegUsed = {};
    out.leg = [legSummonOk("player", leg)]; markLegSummon("player", leg);
    out.leg.push(legSummonOk("player", leg), legSummonOk("enemy", leg));
    markLegSummon("player", com); out.leg.push(legSummonOk("player", com));
    S.over = false; startDuel(S.duel); out.legAfterNewDuel = legSummonOk("player", leg);
    return out;
  });
  check("(F) beastCanAct: not on the turn it is summoned, unless 突襲 / 衝鋒", act.fresh === false && act.rush && act.charge, JSON.stringify(act));
  check("(F) beastCanAct: one attack a turn, 連擊 two, refreshed next turn",
    act.old && !act.oldAfter1 && act.wfAfter1 && !act.wfAfter2 && act.nextTurn, JSON.stringify(act));
  check("(F) legendary: once per side; commons never blocked", JSON.stringify(act.leg) === "[true,false,true,true]", JSON.stringify(act.leg));
  // legUsed lives on the run (newRun), not the duel — pin the current rule so a change is deliberate
  check("(F) legendary lock persists across duels of the same run (set in newRun, not startDuel)", act.legAfterNewDuel === false, String(act.legAfterNewDuel));

  // a full enemy turn: turn +1, hand discarded and redrawn to 4, ⚡ refilled, block reset
  await settle();
  const t0 = await page.evaluate(() => { S.pHp = S.pMax; S.eHp = S.eMax; S.energy = 0; S.pBlk = 5; S.pBeasts = []; S.eBeasts = []; S.keeperFrozen = false; S.burnTurns = 0; S.pBurn = 0; return { turn: S.turn, total: __count(), deck: S.deckIds.length, intentIdx: S.intentIdx }; });
  await page.evaluate(() => { el("atkBar").classList.remove("on"); endTurn(); });
  await settle(); await wait(200);
  const t1 = await page.evaluate(() => ({ turn: S.turn, hand: S.hand.length, energy: S.energy, maxEn: S.maxEn, pBlk: S.pBlk, total: __count() + S.eBeasts.length * 0, deck: S.deckIds.length, intentIdx: S.intentIdx, over: S.over, chain: S.shengChain }));
  check("(F) endTurn: turn +1, intent advances, fresh 4-card hand, ⚡ refilled to max, 相生 chain reset",
    t1.turn === t0.turn + 1 && t1.intentIdx === t0.intentIdx + 1 && t1.hand === 4 && t1.energy === t1.maxEn && t1.chain === 0 && !t1.over, JSON.stringify({ t0, t1 }));
  check("(F) endTurn: no card made or lost across the turn", t1.total === t1.deck, JSON.stringify(t1));
  const blocked = await page.evaluate(() => { const r = { turn: S.turn }; animLock = true; endTurn(); r.lockedTurn = S.turn; animLock = false; S.over = true; endTurn(); r.overTurn = S.turn; S.over = false; return r; });
  check("(F) endTurn is ignored mid-animation and after the duel ended", blocked.lockedTurn === blocked.turn && blocked.overTurn === blocked.turn, JSON.stringify(blocked));

  // ================= (G) run flow =================
  const win = await page.evaluate(() => {
    ES = null; localStorage.removeItem(ECO_KEY); ECO_load();
    DIFF = "normal"; newRun(); S.pHp = 10; const g0 = ES.gold;
    S.eHp = 0; winDuel(); const g1 = ES.gold; winDuel(); const g2 = ES.gold;
    return { paid: g1 - g0, again: g2 - g1, over: S.over, table: ECO_DUEL_GOLD[0][0] };
  });
  check("(G) winDuel pays the first-clear gold once; a second call pays nothing", win.paid === win.table && win.again === 0 && win.over, JSON.stringify(win));
  await page.waitForSelector("#scr-reward.on, .scr.on #choices, #choices .card, #choices > *", { timeout: 8000 }).catch(() => {});
  await wait(600);
  const rew = await page.evaluate(() => {
    const picks = (S.reward && S.reward.picks) || [];
    return { hp: S.pHp, healed: S.reward && S.reward.healed, n: picks.length, allowed: picks.every((p) => canAddCard(p) && ECO_canGrant(p)), unique: new Set(picks).size === picks.length };
  });
  check("(G) after a win: heal 8 and up to 3 distinct reward picks, all within deck + collection caps",
    rew.hp === 18 && rew.healed === 8 && rew.n > 0 && rew.n <= 3 && rew.allowed && rew.unique, JSON.stringify(rew));
  const healCap = await page.evaluate(async () => {
    S.over = false; startDuel(0); S.pHp = S.pMax - 3; S.eHp = 0; winDuel();
    await new Promise((r) => setTimeout(r, 2500)); return { hp: S.pHp, max: S.pMax, healed: S.reward && S.reward.healed };
  });
  check("(G) the after-win heal never goes past max 🩸", healCap.hp === healCap.max && healCap.healed === 3, JSON.stringify(healCap));
  const next = await page.evaluate(() => { const d = S.duel; nextDuel(); return { from: d, to: S.duel, over: S.over, eHp: S.eHp, keeper: foe(d + 1).hp }; });
  check("(G) nextDuel moves to the next keeper and reopens the duel", next.to === next.from + 1 && !next.over && next.eHp === next.keeper, JSON.stringify(next));

  const last = await page.evaluate(async () => { S.over = false; startDuel(2); S.eHp = 0; winDuel(); await new Promise((r) => setTimeout(r, 2500)); return { end: S.endState, scr: document.querySelector("#scr-end.on") !== null }; });
  check("(G) winning duel 3 ends the run as a win on the end screen", last.end && last.end.won === true && last.scr, JSON.stringify(last));

  const lose = await page.evaluate(() => {
    DIFF = "normal"; newRun(); S.duel = 1; S.pHp = 0; loseRun(2, 7); const first = JSON.stringify(S.endState);
    loseRun(1, 99); return { first, second: JSON.stringify(S.endState), scr: document.querySelector("#scr-end.on") !== null };
  });
  check("(G) loseRun records why and where once; a second call does not overwrite it",
    lose.first === JSON.stringify({ won: false, kind: 2, v: 7, duelIdx: 1 }) && lose.second === lose.first && lose.scr, JSON.stringify(lose));

  const diff = await page.evaluate(() => {
    localStorage.setItem(DIFF_KEY, "normal"); DIFF = "normal"; newRun(); const startMax = S.pMax;
    setDiff("hell"); const mid = { cur: curDiff(), sDiff: S.diff, pMax: S.pMax };
    S.over = false; startDuel(1); const nextDuelMax = S.eMax, normalKeeper = Math.round(foe(1).hp);
    setDiff("no_such_tier"); const bogus = { DIFF, saved: localStorage.getItem(DIFF_KEY) };
    newRun(); const fresh = { diff: S.diff, pMax: S.pMax };
    setDiff("normal"); S = null;
    return { startMax, mid, nextDuelMax, normalKeeper, bogus, fresh };
  });
  check("(G) picking a tier mid-run does not change the running run (curDiff stays, 🩸 stays)",
    diff.mid.cur === "normal" && diff.mid.sDiff === "normal" && diff.mid.pMax === diff.startMax && diff.nextDuelMax === diff.normalKeeper, JSON.stringify(diff));
  check("(G) an unknown tier is ignored and not saved", diff.bogus.DIFF === "hell" && diff.bogus.saved === "hell", JSON.stringify(diff.bogus));
  check("(G) the next run picks up the new tier", diff.fresh.diff === "hell" && diff.fresh.pMax === 36, JSON.stringify(diff.fresh));

  // ================= (H) shop =================
  await page.evaluate(() => { localStorage.removeItem(ECO_KEY); ES = null; show("scr-start"); ECO_open("shop"); });
  await wait(300);
  const buyBtn = 'button[data-buy="gen"]';
  const shop1 = await page.evaluate(() => { ES.gold = 150; ES.packs.gen = 0; ECO_render(); return { gold: ES.gold }; });
  await page.click(buyBtn); await wait(150);
  const afterBuy = await page.evaluate(() => ({ gold: ES.gold, gen: ES.packs.gen, saved: JSON.parse(localStorage.getItem(ECO_KEY)).data.packs.gen }));
  await page.click(buyBtn); await wait(150);
  const afterShort = await page.evaluate(() => ({ gold: ES.gold, gen: ES.packs.gen }));
  check("(H) gold pack buy: 100 gold → +1 pack, saved", shop1.gold === 150 && afterBuy.gold === 50 && afterBuy.gen === 1 && afterBuy.saved === 1, JSON.stringify(afterBuy));
  check("(H) gold pack buy refused when short (gold never negative)", afterShort.gold === 50 && afterShort.gen === 1, JSON.stringify(afterShort));

  const q0 = await page.evaluate(() => { ES.gold = 0; ES.totalPacks = 0; ES.quests = {}; ECO_render(); return document.querySelector('[data-quest="q_firstpack"]').disabled; });
  await page.evaluate(() => { document.querySelector('[data-quest="q_firstpack"]').disabled = false; document.querySelector('[data-quest="q_firstpack"]').click(); });
  const qNotDone = await page.evaluate(() => ES.gold);
  await page.evaluate(() => { ES.totalPacks = 1; ECO_render(); });
  await page.click('[data-quest="q_firstpack"]'); await wait(100);
  const qPaid = await page.evaluate(() => ES.gold);
  const qDisabled = await page.evaluate(() => document.querySelector('[data-quest="q_firstpack"]').disabled);
  await page.evaluate(() => { const b = document.querySelector('[data-quest="q_firstpack"]'); b.disabled = false; b.click(); }); // force a 2nd click
  const qTwice = await page.evaluate((d) => ({ gold: ES.gold, disabled: d }), qDisabled);
  check("(H) quest: button disabled and click ignored until the goal is met", q0 === true && qNotDone === 0, `${q0} / ${qNotDone}`);
  check("(H) quest: reward paid once, then the button stays disabled", qPaid === 200 && qTwice.gold === 200 && qTwice.disabled, JSON.stringify({ qPaid, qTwice }));

  const bundles = await page.evaluate(() => {
    ES.gold = 0; ES.shards = 0; ES.bundles = { starter: false, advanced: false }; ES.col[ECO_BUNDLES.starterCard] = 0;
    ECO_buyStarter(); const s1 = { gold: ES.gold, shards: ES.shards, card: ES.col[ECO_BUNDLES.starterCard] };
    ECO_buyStarter(); const s2 = { gold: ES.gold, shards: ES.shards, card: ES.col[ECO_BUNDLES.starterCard] };
    const leg = ECO_pool("legendary", null)[0]; ES.col[leg] = 0; const p0 = ES.packs.gen || 0;
    ECO_buyAdvanced(leg); const a1 = { packs: ES.packs.gen - p0, leg: ES.col[leg] };
    ECO_buyAdvanced(leg); const a2 = { packs: ES.packs.gen - p0, leg: ES.col[leg], shards: ES.shards };
    const saved = JSON.parse(localStorage.getItem(ECO_KEY)).data.bundles;
    return { s1, s2, a1, a2, saved, cfg: ECO_BUNDLES };
  });
  check("(H) starter bundle grants gold + 玉屑 + its card once; a second buy grants nothing",
    bundles.s1.gold === bundles.cfg.starterGold && bundles.s1.shards === bundles.cfg.starterShards && bundles.s1.card === 1 && JSON.stringify(bundles.s2) === JSON.stringify(bundles.s1), JSON.stringify(bundles));
  check("(H) advanced bundle grants its packs + chosen legendary once; saved as bought",
    bundles.a1.packs === bundles.cfg.advancedPacks && bundles.a1.leg === 1 && bundles.a2.packs === bundles.a1.packs && bundles.a2.leg === 1 && bundles.a2.shards === bundles.s1.shards && bundles.saved.starter && bundles.saved.advanced, JSON.stringify(bundles));

  const reveal = await page.evaluate(() => {
    ECOselType = "gen"; ES.packs.gen = 3; const t0 = ES.totalPacks;
    ECO_startReveal(10); const ten = { packs: ES.packs.gen, total: ES.totalPacks - t0 };
    ECO_startReveal(1); const one = { packs: ES.packs.gen, total: ES.totalPacks - t0, saved: JSON.parse(localStorage.getItem(ECO_KEY)).data.packs.gen };
    return { ten, one };
  });
  check("(H) opening 10 with 3 packs is refused (inventory untouched)", reveal.ten.packs === 3 && reveal.ten.total === 0, JSON.stringify(reveal.ten));
  check("(H) opening 1 spends one pack, counts it, and saves", reveal.one.packs === 2 && reveal.one.total === 1 && reveal.one.saved === 2, JSON.stringify(reveal.one));

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

console.log(fails.length ? `\nrun-flow FAILED (${fails.length}): ${fails.join("; ")}` : "\nrun-flow ok");
process.exit(fails.length ? 1 : 0);
