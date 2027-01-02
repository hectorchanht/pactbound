// Pactbound — attack preview, pack reveal and deck builder pins (coverage burn, 2026-12-21).
//   (O) previewAttack must tell the truth: each preview is compared with what executeAttack then does
//   (P) selectBeast + keeperTargetable refusals reached through the real buttons
//   (Q) pack reveal: worst card first, flip one / flip all / next / skip / finish, summary equals what was drawn
//   (R) deck builder: + / − respect owned + cap + 24, edits are saved, reset, first_deck_built only for a valid new deck
// Findings print as "BUG?" and do not fail; the line turns to "gone" when the product code changes.
//
// Usage: node tests/preview-deck.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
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

  // ================= (O) preview vs result =================
  const pv = await page.evaluate(async () => {
    const run = async (mine, theirs, o = {}) => {
      __fresh(1); S.pHp = 30; const a = __put("player", mine, o.a); const b = theirs ? __put("enemy", theirs, o.b) : null;
      if (o.blk) S.eBlk = o.blk; if (o.eHp) S.eHp = o.eHp;
      selBeast = 0; previewAttack(b ? { kind: "beast", idx: 0 } : { kind: "keeper" });
      const parts = el("atkText").innerHTML.split(" · "), t = T();
      const says = (id) => parts.some((x) => x.includes(t.pvDie) && x.includes("(" + (id ? cardName(id) : t.keeperName) + ")"));
      const r = { shown: el("atkBar").classList.contains("on"), text: el("atkText").textContent, saysMine: says(mine), saysTheirs: theirs ? says(theirs) : says(null) };
      const hp = S.eHp; executeAttack(); await __wait(600);
      r.mineDied = S.pBeasts.indexOf(a) < 0; r.theirsDied = b ? S.eBeasts.indexOf(b) < 0 : S.eHp <= 0; r.keeperLost = hp - S.eHp; r.closed = !el("atkBar").classList.contains("on");
      return r;
    };
    return {
      both: await run("kappa_beast", "stone_beast", { a: { atk: 9, hp: 1 }, b: { atk: 5, hp: 5 } }),
      none: await run("kappa_beast", "stone_beast", { a: { atk: 1, hp: 9 }, b: { atk: 1, hp: 9 } }),
      poison: await run("poison_beast", "stone_beast", { b: { atk: 0, hp: 9 } }),
      keeper: await run("kappa_beast", null, { a: { atk: 5 }, blk: 3 }),
      kill: await run("kappa_beast", null, { a: { atk: 5 }, blk: 1, eHp: 4 }),
      jade: await run("kappa_beast", "stone_beast", { a: { atk: 9, hp: 20 }, b: { atk: 1, hp: 5, jade: true } }),
      foePoison: await run("kappa_beast", "stone_beast", { a: { atk: 1, hp: 9 }, b: { atk: 1, hp: 9, poison: true } }),
    };
  });
  const honest = (r) => r.shown && r.closed && r.saysMine === r.mineDied && r.saysTheirs === r.theirsDied;
  check("(O) preview announces both deaths and both happen", honest(pv.both) && pv.both.mineDied && pv.both.theirsDied, JSON.stringify(pv.both));
  check("(O) preview announces no death when none happens", honest(pv.none) && !pv.none.mineDied && !pv.none.theirsDied, JSON.stringify(pv.none));
  check("(O) preview knows your 蝕骨 kills", honest(pv.poison) && pv.poison.theirsDied, JSON.stringify(pv.poison));
  check("(O) preview on the keeper: damage after block (5 ⚔ − 3 🛡 = 2)", pv.keeper.keeperLost === 2 && /-2/.test(pv.keeper.text) && /3/.test(pv.keeper.text) && !pv.keeper.saysTheirs, JSON.stringify(pv.keeper));
  check("(O) preview announces the lethal hit on the keeper", honest({ ...pv.kill, mineDied: false }) && pv.kill.theirsDied, JSON.stringify(pv.kill));
  finding("(latent: no keeper fields one today) attack preview says a 玉甲 beast will die, but the armour negates the hit", pv.jade.saysTheirs && !pv.jade.theirsDied, JSON.stringify(pv.jade));
  finding("(latent: no keeper fields one today) attack preview does not warn that a 蝕骨 target kills your beast", !pv.foePoison.saysMine && pv.foePoison.mineDied, JSON.stringify(pv.foePoison));

  // ================= (P) selection through the real buttons =================
  const sel = await page.evaluate(() => {
    const o = {}, tap = (q) => document.querySelector("#spriteBox " + q).click(), bar = () => el("atkBar").classList.contains("on");
    __fresh(1); __put("player", "kappa_beast", { bornTurn: S.turn, rush: false, charge: false }); renderAll(); selBeast = -1; tap('[data-side="player"]'); o.sick = selBeast;
    __fresh(1); __put("player", "kappa_beast", { windfury: false, actTurn: S.turn, actCount: 1 }); renderAll(); selBeast = -1; tap('[data-side="player"]'); o.used = selBeast;
    __fresh(1); __put("player", "kappa_beast"); renderAll(); selBeast = -1; tap('[data-side="player"]'); o.on = selBeast; tap('[data-side="player"]'); o.off = selBeast;
    tap("#eFighter"); o.noSel = bar(); tap('[data-side="player"]'); tap("#eFighter"); o.keeper = bar() && pendingAtk.target.kind;
    __fresh(1); __put("player", "kappa_beast"); __put("enemy", "tengu_beast", { taunt: false }); __put("enemy", "stone_beast", { taunt: true }); selBeast = -1; pendingAtk = null; el("atkBar").classList.remove("on"); renderAll();
    tap('[data-side="player"]'); tap("#eFighter"); o.tauntKeeper = bar(); tap('[data-side="enemy"][data-idx="0"]'); o.tauntOther = bar(); tap('[data-side="enemy"][data-idx="1"]'); o.taunt = bar() && pendingAtk.target.idx;
    return o;
  });
  check("(P) a beast just summoned or already used cannot be selected; a second tap deselects", sel.sick === -1 && sel.used === -1 && sel.on === 0 && sel.off === -1, JSON.stringify(sel));
  check("(P) the keeper opens a preview only with a beast selected", sel.noSel === false && sel.keeper === "keeper", JSON.stringify(sel));
  check("(P) behind 鎮守 only the guard opens a preview", !sel.tauntKeeper && !sel.tauntOther && sel.taunt === 1, JSON.stringify(sel));

  // ================= (Q) pack reveal =================
  const rv = await page.evaluate(() => {
    const o = {}; S = null; ES = ECO_defaultSave(); ES.packs.gen = 12; ECO_save(); ECO_open("packs"); ECOselType = "gen"; ECO_renderPacks();
    const face = () => document.querySelectorAll("#rvArea .card.flipped").length, back = () => document.querySelectorAll("#rvArea [data-flip]").length;
    ECO_startReveal(1); o.start = [face(), back()]; const order = ECO_sortedCards(RV.packs[0]).map((c) => ECO_RSCORE[c.rarity]); o.sorted = order.every((v, i) => !i || order[i - 1] <= v);
    document.querySelector("#rvArea [data-flip]").click(); o.one = [face(), back()];
    el("rvAll").click(); o.all = [face(), back()]; o.done1 = !!el("rvDone"); ECO_flipNext(); o.over = RV.flipped; el("rvDone").click(); o.closed = RV === null;
    ECO_startReveal(10); el("rvAll").click(); el("rvNext").click(); o.next = [RV.idx, face()]; el("rvSkip").click(); o.skip = [RV.idx, face(), !!el("rvDone")];
    const all = RV.packs.flatMap((p) => p.cards); o.tot = { ...RV.tot }; o.want = { nw: all.filter((c) => !c.excess && c.isNew).length, dp: all.filter((c) => c.excess).length, sh: all.reduce((a, c) => a + (c.excess ? c.sh : 0), 0) };
    o.saved = JSON.parse(localStorage.getItem(ECO_KEY)).data.packs.gen; el("rvDone").click(); return o;
  });
  check("(Q) five cards start face down, lowest rarity first", rv.start.join() === "0,5" && rv.sorted, JSON.stringify(rv));
  check("(Q) flip one, flip all, then finish; an extra flip does nothing", rv.one.join() === "1,4" && rv.all.join() === "5,0" && rv.done1 && rv.over === 5 && rv.closed, JSON.stringify(rv));
  check("(Q) ten packs: next starts face down, skip jumps to the last pack's end", rv.next.join() === "1,0" && rv.skip.join() === "9,5,true", JSON.stringify(rv));
  check("(Q) the summary equals the cards drawn, and the packs are gone from the save", JSON.stringify(rv.tot) === JSON.stringify(rv.want) && rv.saved === 1, JSON.stringify({ t: rv.tot, w: rv.want, s: rv.saved }));

  // ================= (R) deck builder =================
  const dk = await page.evaluate(() => {
    const o = {}, btn = (k, id) => document.querySelector(`#ecoDeck [data-${k}="${id}"]`), saved = () => JSON.parse(localStorage.getItem(ECO_KEY)).data.deck, cnt = (d, id) => d.filter((x) => x === id).length;
    localStorage.removeItem("pactbound-an-ms-v1"); ES = ECO_defaultSave(); ECO_save(); ECO_open("deck");
    const base = startDeck(), ids = Object.keys(CARDS), extra = ids.find((id) => !base.includes(id) && CARDS[id].rarity !== "legendary"), leg = ids.find((id) => CARDS[id].rarity === "legendary" && !base.includes(id));
    o.unowned = btn("inc", extra).disabled; btn("inc", extra).click(); o.unownedDeck = ES.deck;
    ES.col[extra] = 5; ES.col[leg] = 5; ECO_renderDeck();
    btn("inc", extra).click(); btn("inc", extra).click(); o.capOff = btn("inc", extra).disabled; o.two = cnt(saved(), extra);
    btn("inc", leg).click(); o.legOff = btn("inc", leg).disabled; o.leg = cnt(saved(), leg); o.built = AN_msDone("first_deck_built");
    btn("dec", leg).click(); o.legGone = cnt(saved(), leg); o.decOff = btn("dec", leg).disabled;
    o.run = ECO_runDeck().slice().sort().join() === saved().slice().sort().join();
    const big = []; ids.filter((id) => CARDS[id].rarity !== "legendary").forEach((id) => { ES.col[id] = 2; if (big.length < 24) big.push(id, id); }); ES.deck = big.slice(0, 24); ECO_renderDeck();
    o.fullLen = ES.deck.length; o.fullInc = [...document.querySelectorAll("#ecoDeck [data-inc]")].filter((b) => !b.disabled).length;
    el("deckReset").click(); o.reset = saved().slice().sort().join() === base.slice().sort().join();
    localStorage.removeItem("pactbound-an-ms-v1"); while (ES.deck.length > 11) document.querySelector("#ecoDeck [data-dec]:not([disabled])").click();
    localStorage.removeItem("pactbound-an-ms-v1"); document.querySelector("#ecoDeck [data-dec]:not([disabled])").click(); o.short = saved().length; o.shortMs = AN_msDone("first_deck_built"); o.shortRun = ECO_runDeck().length === base.length;
    return o;
  });
  check("(R) an unowned card cannot be added", dk.unowned && dk.unownedDeck === null, JSON.stringify(dk));
  check("(R) + stops at 2 copies, 1 for a legendary, however many are owned; edits are saved", dk.two === 2 && dk.capOff && dk.leg === 1 && dk.legOff, JSON.stringify(dk));
  check("(R) − removes one copy and is off at zero; the next run uses the edited deck", dk.legGone === 0 && dk.decOff && dk.run, JSON.stringify(dk));
  check("(R) a 24-card deck accepts no more cards", dk.fullLen === 24 && dk.fullInc === 0, JSON.stringify(dk));
  check("(R) reset restores the start deck", dk.reset, JSON.stringify(dk));
  check("(R) first_deck_built only for a valid new deck; a too-short deck runs as the start deck", dk.built && dk.short === 10 && !dk.shortMs && dk.shortRun, JSON.stringify(dk));

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

if (findings.length) console.log(`\nfindings (reported, not failing):\n- ${findings.join("\n- ")}`);
console.log(fails.length ? `\npreview-deck FAILED (${fails.length}): ${fails.join("; ")}` : "\npreview-deck ok");
process.exit(fails.length ? 1 : 0);
