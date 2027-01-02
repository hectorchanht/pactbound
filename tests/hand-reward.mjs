// Pactbound — hand, reward pick and rare duel-ending pins (coverage burn, 2026-12-21, second pass).
//   (S) hand: tap to open, tap to focus, tap to play; detail sheet; long press
//   (T) reward pick: one card, once, into the run deck and the collection; skip; language switch
//   (U) 相生 burst, deaths on the keeper's turn, foxfire, keeper beast's last hit
//   (V) deck sheet, again / home
// Findings print as "BUG?" and do not fail; the line turns to "gone" when the product code changes.
//
// Usage: node tests/hand-reward.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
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
`;


try {
  await page.goto(url, { waitUntil: "load" });
  await page.addScriptTag({ content: HELPERS });

  // ================= (S) hand, through real taps =================
  const setHand = (ids, o = {}) => page.evaluate(([ids, o]) => { __fresh(1); S.hand = ids.slice(); S.energy = o.energy ?? 9; collapseHand(); renderAll(); }, [ids, o]);
  const tap = (i) => page.evaluate((i) => document.querySelectorAll("#hand .card")[i].click(), i);
  const st = () => page.evaluate(() => ({ open: handOpen, focus: focusIdx, hand: S.hand.slice(), energy: S.energy, blk: S.pBlk, detail: el("cardOverlay").classList.contains("on"), log: el("log").textContent }));

  await setHand(["kappa_wall", "stone_armor", "oni_claw"]);
  await tap(1); const h1 = await st(); await tap(0); const h2 = await st(); await tap(0); await page.waitForTimeout(320); const h3 = await st();
  check("(S) first tap only opens the hand, a tap on another card only moves the focus", h1.open && h1.focus === 1 && h2.focus === 0 && h2.hand.length === 3 && h2.energy === 9, JSON.stringify([h1, h2]));
  check("(S) a second tap on the focused card plays exactly that card and closes the hand", h3.hand.join() === "stone_armor,oni_claw" && h3.energy === 8 && h3.blk === 7 && !h3.open, JSON.stringify(h3));

  await setHand(["oni_claw", "tengu_blade"], { energy: 1 });
  await tap(1); await tap(1); const poor = await st();
  const cant = await page.evaluate(() => T().detailCant);
  check("(S) a focused card you cannot pay for stays in hand and says why", poor.hand.length === 2 && poor.energy === 1 && poor.open && poor.log.includes(cant), JSON.stringify(poor));
  await page.click("#btnCollapseHand"); const col = await st();
  check("(S) the ✕ button closes the hand and plays nothing", !col.open && col.focus === -1 && col.hand.length === 2, JSON.stringify(col));

  await setHand(["kappa_wall", "stone_armor", "kappa_wall"]);
  const dup = await page.evaluate(async () => { S.hand = ["kappa_wall", "stone_armor", "kappa_wall"]; const before = S.discard.length; openDetail(2); el("btnDetailPlay").click(); await __wait(320); return { hand: S.hand.slice(), discarded: S.discard.length - before, detail: detailIdx, on: el("cardOverlay").classList.contains("on") }; });
  check("(S) play from the detail sheet: that copy leaves the hand once, the sheet closes", dup.hand.join() === "kappa_wall,stone_armor" && dup.discarded === 1 && dup.detail === -1 && !dup.on, JSON.stringify(dup));
  const dis = await page.evaluate(() => { S.hand = ["tengu_blade"]; S.energy = 1; openDetail(0); const r = { off: el("btnDetailPlay").disabled, label: el("btnDetailPlay").textContent === T().detailCant }; el("btnCloseDetail").click(); r.closed = !el("cardOverlay").classList.contains("on"); return r; });
  check("(S) the detail sheet's play button is off when the card is too expensive", dis.off && dis.label && dis.closed, JSON.stringify(dis));

  // a real long press (pointer down, hold past 480 ms, release), then close the sheet and tap a card once
  await setHand(["kappa_wall", "stone_armor", "oni_claw"]);
  await page.waitForTimeout(500);
  const spot = await page.evaluate(() => { const r = document.querySelectorAll("#hand .card")[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(spot.x, spot.y); await page.mouse.down(); await page.waitForTimeout(600); const held = await st(); await page.mouse.up();
  const after = await st();
  check("(S) a long press opens the detail sheet and plays nothing", held.detail && after.hand.length === 3 && after.energy === 9, JSON.stringify({ held, after }));
  await page.click("#btnCloseDetail"); await page.waitForTimeout(100);
  const spot2 = await page.evaluate(() => { const r = document.querySelectorAll("#hand .card")[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(spot2.x, spot2.y); const eaten = await st(); await page.mouse.click(spot2.x, spot2.y); const second = await st();
  check("(S) after a long press the hand still opens (at the latest on the second tap)", eaten.open || second.open, JSON.stringify({ eaten, second }));
  finding("after a long press on a card, the next tap on the hand is swallowed (suppressClick stays set)", !eaten.open && second.open, JSON.stringify({ firstTapOpened: eaten.open, secondTapOpened: second.open }));

  // the same on a touch screen
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await tctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
  const tp = await tctx.newPage(); await tp.goto(url, { waitUntil: "load" });
  await tp.evaluate(() => { newRun(); startDuel(1); }); await tp.waitForTimeout(900);
  const mid = () => tp.evaluate(() => { const r = document.querySelectorAll("#hand .card")[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const cdp = await tctx.newCDPSession(tp), m = await mid();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [m] }); await tp.waitForTimeout(650);
  const tHeld = await tp.evaluate(() => el("cardOverlay").classList.contains("on"));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await tp.waitForTimeout(100);
  await tp.tap("#btnCloseDetail"); await tp.waitForTimeout(100);
  const taps = []; for (let i = 0; i < 2 && !taps.includes(true); i++) { const q = await mid(); await tp.touchscreen.tap(q.x, q.y); await tp.waitForTimeout(80); taps.push(await tp.evaluate(() => handOpen)); }
  await tctx.close();
  check("(S) touch: a long press opens the detail sheet, and the hand opens afterwards within two taps", tHeld && taps.includes(true), JSON.stringify({ tHeld, taps }));
  finding("touch: after a long press on a card, the next tap on the hand is swallowed", taps[0] === false, JSON.stringify(taps));

  // ================= (T) reward pick =================
  const reward = async (how) => page.evaluate(async (how) => {
    ES = ECO_defaultSave(); ECO_save(); __fresh(0); S.eHp = 0; winDuel(); await __wait(1000);
    const r = { on: el("scr-reward").classList.contains("on"), deck0: S.deckIds.length, picks: S.reward.picks.slice() };
    if (how === "lang") { setLang("en"); r.cards = [...document.querySelectorAll("#choices .card")].map((b) => b.dataset.card); r.best = document.querySelectorAll("#choices .bestTag").length; }
    if (how === "skipAnim") { el("btnSkipCeremony").click(); r.revealed = document.querySelectorAll("#choices .card.reveal").length; r.best = document.querySelectorAll("#choices .bestTag").length; r.hidden = el("btnSkipCeremony").style.display === "none"; }
    const btn = document.querySelector("#choices .card"), id = btn.dataset.card, own0 = ES.col[id] || 0, copies0 = countInDeck(S.deckIds, id);
    if (how === "skip") el("btnSkipReward").click(); else { btn.click(); r.read = el("cardOverlay").classList.contains("on") && S.deckIds.length === r.deck0; el("btnDetailPlay").click(); btn.click(); el("btnDetailPlay").click(); }
    r.own = (ES.col[id] || 0) - own0; r.copies = countInDeck(S.deckIds, id) - copies0; r.deck = S.deckIds.length - r.deck0; r.duel = S.duel; r.over = S.over; r.battle = el("scr-battle").classList.contains("on");
    r.saved = (JSON.parse(localStorage.getItem(ECO_KEY)).data.col[id] || 0) - own0; r.inPlay = S.hand.length + S.drawPile.length === S.deckIds.length; setLang("zh"); return r;
  }, how);
  const rp = await reward("pick"), rl = await reward("lang"), rs = await reward("skip"), ra = await reward("skipAnim");
  const one = (r) => r.read !== false && r.on && r.deck === 1 && r.copies === 1 && r.own === 1 && r.saved === 1 && r.duel === 1 && !r.over && r.battle && r.inPlay;
  check("(T) a reward pick adds one copy to the run deck and the saved collection, then starts duel 2; a double tap adds no more", one(rp), JSON.stringify(rp));
  check("(T) switching language on the reward screen keeps the same picks, and a pick still counts once", one(rl) && rl.cards.join() === rl.picks.join() && rl.best === 1, JSON.stringify(rl));
  check("(T) skipping the reward adds nothing and still starts duel 2", rs.deck === 0 && rs.own === 0 && rs.duel === 1 && rs.battle, JSON.stringify(rs));
  check("(T) skipping the ceremony shows every pick and one best tag at once", ra.revealed === ra.picks.length && ra.best === 1 && ra.hidden && one(ra), JSON.stringify(ra));

  // ================= (U) 相生 burst + keeper-turn deaths =================
  const u = await page.evaluate(async () => {
    const o = {};
    const chain = async (setup) => { __fresh(1); S.eBlk = 50; S.shengChain = 2; S.lastElem = "wood"; S.drawPile = ["resign", "resign"]; S.dmgCapLeft = 12; setup && setup(); const hp = S.eHp; S.hand = ["oni_claw"]; playCard("oni_claw"); await __wait(900); return { lost: hp - S.eHp, hand: S.hand.length, cap: S.dmgCapLeft, over: S.over }; };
    o.burst = await chain(); o.capped = await chain(() => { S.dmgCapLeft = 1; }); o.kill = await chain(() => { S.eHp = 3; });
    await __wait(1000); // the win above opens the reward screen (and heals) 850 ms later; let it pass
    // the keeper's own chain: a fire beast lands after wood→... (last wood, chain 2)
    __fresh(1, 1); S.eShengChain = 2; S.eLastElem = "wood"; await __end(); o.foe = { pHp: S.pHp, chain: S.eShengChain };
    // your taunt guard dying to the keeper's own attack
    __fresh(1, 0); const rb = __put("player", "reborn_beast", { taunt: true, hp: 1 }); await __end(); o.reborn = { hp: rb.hp, on: S.pBeasts.includes(rb), pHp: S.pHp, used: rb.rebornUsed };
    __fresh(1, 0); __put("player", "reborn_beast", { taunt: true, hp: 1, reborn: false }); await __end(); o.drHeal = { pHp: S.pHp, n: S.pBeasts.length };
    // counter damage from your guard finishes the keeper on its own turn
    __fresh(1, 0); S.eHp = 2; __put("player", "stone_beast", { taunt: true, atk: 5, hp: 20 }); endTurn(); await __wait(900); o.counter = { over: S.over, end: S.endState || null, eHp: S.eHp, lock: animLock };
    await __wait(1000); // same: let the win above finish
    // foxfire at the end of the keeper's turn
    __fresh(2, 0); S.pHp = 12; S.pBurn = 3; S.pBlk = 0; await __end(); o.fox = { end: S.endState, scr: el("scr-end").classList.contains("on"), text: el("endText").textContent, want: T().loseWhy3(3), lock: animLock };
    // a keeper beast lands the last hit while the keeper itself only guards / summons
    const beastKill = async (idx) => { __fresh(1, idx); S.pHp = 2; __put("enemy", "kappa_beast", { atk: 4 }); await __end(); return { over: S.over, kind: S.endState && S.endState.kind, v: S.endState && S.endState.v, text: el("endText").textContent }; };
    o.bySum = await beastKill(1); o.byGrd = await beastKill(2);
    return o;
  });
  check("(U) 相生 burst: 3 damage past block, one card drawn, counted in the per-turn cap", u.burst.lost === 3 && u.burst.hand === 1 && u.burst.cap === 9, JSON.stringify(u.burst));
  check("(U) 相生 burst is cut to what the cap leaves", u.capped.lost === 1 && u.capped.cap === 0, JSON.stringify(u.capped));
  check("(U) a burst that empties the keeper's 🩸 wins the duel", u.kill.over, JSON.stringify(u.kill));
  check("(U) the keeper's own 相生 chain hits you for 3 and resets", u.foe.pHp === 27 && u.foe.chain === 0, JSON.stringify(u.foe));
  check("(U) your 重生 guard survives the keeper's killing hit once at 1 🩸, you take none", u.reborn.on && u.reborn.hp === 1 && u.reborn.used && u.reborn.pHp === 30, JSON.stringify(u.reborn));
  check("(U) your guard's 遺言 heal fires when the keeper kills it", u.drHeal.pHp === 32 && u.drHeal.n === 0, JSON.stringify(u.drHeal));
  check("(U) a guard's counter that empties the keeper wins, and input is unlocked", u.counter.over && u.counter.eHp <= 0 && !u.counter.end && !u.counter.lock, JSON.stringify(u.counter));
  check("(U) foxfire can end the run: reason 3 on the end screen, input unlocked", u.fox.end && u.fox.end.kind === 3 && u.fox.scr && u.fox.text.startsWith(u.fox.want) && !u.fox.lock, JSON.stringify(u.fox));
  check("(U) a keeper beast's last hit ends the run", u.bySum.over && u.byGrd.over && u.bySum.kind === 2 && u.byGrd.kind === 2, JSON.stringify([u.bySum, u.byGrd]));
  finding("when a keeper beast lands the last hit, the end screen blames the keeper with the intent's number (summon → 0 damage, guard → its 🛡 value)", u.bySum.v === 0 && u.byGrd.v === 10, JSON.stringify([u.bySum, u.byGrd]));

  // the card text prints two caps on direct damage: per card (20% of the keeper's max 🩸) and per turn (40%)
  const cap = await page.evaluate(async () => { __fresh(2); S.dmgCapLeft = turnDirectCap(S.eMax); const hp = S.eHp, printed = Math.round(S.eMax * 0.2), text = cardFace("tama_nine", CARDS.tama_nine).includes(T().capNote(printed)); S.hand = ["tama_nine"]; playCard("tama_nine"); await __wait(320); return { text, printed, lost: hp - S.eHp, turnCap: turnDirectCap(S.eMax) }; });
  check("(U) one big spell never goes past the per-turn cap", cap.lost > 0 && cap.lost <= cap.turnCap, JSON.stringify(cap));
  finding("card text says one card's direct damage is capped at 20% of the keeper's max 🩸, but only the 40% per-turn cap is applied (directCap() is never called)", cap.text && cap.lost > cap.printed, JSON.stringify(cap));

  // ================= (V) end screen buttons, deck sheet =================
  const ends = await page.evaluate(() => {
    const o = {}; __fresh(1); const uniq = new Set(S.deckIds).size; el("btnDeck").click();
    o.rows = document.querySelectorAll("#deckList > div").length === uniq; o.sum = [...document.querySelectorAll("#deckList > div > span:last-child")].reduce((a, x) => a + parseInt(x.textContent.replace(/\D/g, ""), 10), 0) === S.deckIds.length; o.open = el("deckOverlay").classList.contains("on");
    el("btnCloseDeck").click(); o.closed = !el("deckOverlay").classList.contains("on");
    const old = S; loseRun(1); el("btnAgain").click(); o.again = S !== old && S.duel === 0 && !S.over && S.pHp === S.pMax && !S.endState && el("scr-battle").classList.contains("on");
    loseRun(1); el("btnHome").click(); o.home = S === null && el("scr-start").classList.contains("on"); el("btnDeck").click(); o.noRun = !el("deckOverlay").classList.contains("on"); return o;
  });
  check("(V) the deck sheet lists every card kind and its counts add up to the deck", ends.rows && ends.sum && ends.open && ends.closed, JSON.stringify(ends));
  check("(V) again = a fresh run at full 🩸; home clears the run", ends.again && ends.home && ends.noRun, JSON.stringify(ends));

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

if (findings.length) console.log(`\nfindings (reported, not failing):\n- ${findings.join("\n- ")}`);
console.log(fails.length ? `\nhand-reward FAILED (${fails.length}): ${fails.join("; ")}` : "\nhand-reward ok");
process.exit(fails.length ? 1 : 0);
