// Pactbound — the first duel stays small and the jade button means one thing (Supercell quality gate S4-S6).
//   node tests/first-duel.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
// Fails if broken:
//   (a) duel 1 asks for more than two lessons, or duel 2 does not teach summon and attack;
//   (b) an attack in duel 1 stops at the confirm bar, or in duel 2 skips it;
//   (c) duel 1 shows the damage cap or an empty guard meter, or duel 2 hides them;
//   (d) a close, pack or bundle button wears the pulsing jade of the run's own button.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const opt = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const file = path.resolve(opt("--file") || new URL("../index.html", import.meta.url).pathname);
const url = opt("--url") || "http://pactbound.test/";
const fails = [];
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : " — " + JSON.stringify(got)}`); if (!ok) fails.push(name); };

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  await ctx.route(/cloudflareinsights|posthog|fonts\./, (r) => r.abort());
  await ctx.route("http://pactbound.test/**", (r) => new URL(r.request().url()).pathname === "/" ? r.fulfill({ path: file, contentType: "text/html" }) : r.fulfill({ status: 404 }));
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.tap("#btnStart"); await page.waitForSelector("#scr-battle.on");

  const state = () => page.evaluate(() => ({ step: coachStepNow(), says: el("coachBar").innerText.trim(), seen: ["pHp", "pBlk", "energyBox", "capInfo", "intentBox"].filter((i) => getComputedStyle(el(i)).visibility === "visible") }));
  const beast = () => page.evaluate(() => { const c = CARDS.kappa_beast || Object.values(CARDS).find((x) => x.type === "sum" && x.cost === 2); S.pBeasts = [{ id: Object.keys(CARDS).find((k) => CARDS[k] === c), atk: 2, hp: 4, maxHp: 4, bornTurn: -1, actTurn: -1, actCount: 0 }]; S.turn = 3; S.eBlk = 0; S.eBeasts = []; renderAll(""); });
  const attack = async () => { await beast(); const hp = await page.evaluate(() => S.eHp); await page.evaluate(() => { selectBeast(0); previewAttack({ kind: "keeper" }); }); const bar = await page.evaluate(() => el("atkBar").classList.contains("on")); await page.waitForTimeout(700); return { bar, lost: hp - await page.evaluate(() => S.eHp) }; };

  let s = await state();
  check("(a) duel 1, lesson 1 of 2: play a card", s.step === 0 && /1\/2/.test(s.says), s);
  check("(c) duel 1 shows life, energy and the intent, no cap and no empty guard", s.seen.join() === "pHp,energyBox,intentBox", s.seen);
  await page.evaluate(() => { S.tutSpell = true; renderAll(""); }); s = await state();
  check("(a) lesson 2 of 2: end the turn", s.step === 2 && /2\/2/.test(s.says), s);
  await page.evaluate(() => { S.tutEnd = true; S.pBlk = 5; renderAll(""); }); s = await state();
  check("(a) then the lessons of duel 1 are over", s.step === 4, s);
  check("(c) guard appears once there is some", s.seen.includes("pBlk"), s.seen);
  let a = await attack();
  check("(b) duel 1: tapping the target is the attack", !a.bar && a.lost === 2, a);

  await page.evaluate(() => { S.tutSummon = S.tutAtk = false; startDuel(1); }); await page.waitForTimeout(200); s = await state();
  check("(a) duel 2 teaches the summon", s.step === 1 && /1\/2/.test(s.says), s);
  check("(c) duel 2 shows every meter", s.seen.length === 5, s.seen);
  await page.evaluate(() => { S.tutSummon = true; renderAll(""); }); s = await state();
  check("(a) and then the attack", s.step === 3 && /2\/2/.test(s.says), s);
  a = await attack();
  check("(b) duel 2: the confirm bar shows the trade first", a.bar && a.lost === 0, a);

  // (d) open every surface that sells, opens or closes
  const jade = await page.evaluate(async () => {
    const out = [], look = (where) => document.querySelectorAll(".btn").forEach((b) => { const c = getComputedStyle(b); if (b.offsetWidth && (b.classList.contains("primary") || c.animationName === "btnPulse")) out.push(where + ":" + b.id); });
    ECO_load(); ES.gold = 9999; for (const k in ES.packs) ES.packs[k] = 20;
    S.over = true; show("scr-start"); el("ecoOverlay").classList.add("on");
    ECO_renderPacks(); document.querySelectorAll("#ecoOverlay .ecoPane,#ecoPacks,#ecoShop").forEach((p) => { p.style.display = "block"; p.classList.add("on"); });
    ECO_startReveal(10); look("reveal"); RV.flipped = 99; ECO_renderReveal(); look("next"); RV.idx = RV.packs.length - 1; ECO_renderReveal(); look("done");
    MORE.starter = MORE.advanced = true; ECO_renderShop(); look("shop"); const sells = ["ecoOpen1", "ecoOpen10", "buyStarter", "buyAdvanced"].filter((i) => el(i) && el(i).classList.contains("shop"));
    el("ecoOverlay").classList.remove("on"); el("deckOverlay").classList.add("on"); look("deck");
    return { out: [...new Set(out.map((x) => x.split(":")[1]))], sells, close: !!el("btnCloseDeck").offsetWidth };
  });
  check("(d) packs and bundles wear the shop colour", jade.sells.length === 4 && jade.close, jade);
  check("(d) only the run's own button is jade and pulses", jade.out.join() === "btnStart", jade.out);
  check("no page errors", !errors.length, errors);
} finally { await browser.close(); }
console.log(fails.length ? `${fails.length} FAILED` : "first-duel ok");
process.exit(fails.length ? 1 : 0);
