// Pactbound — boot under bad conditions + the first-duel lesson (coverage burn, 2026-12-28).
// Every other suite boots a clean browser that can reach every shared file. Real players do not all have that.
//   (Z) boot: storage refused or full, shared Dawn libs unreachable, junk in every saved key, a save with a part missing;
//       language, difficulty and gold come back after a real reload
//   (C) lesson: a new player who only taps what pulses gets through all four steps, in every difficulty; the sentence and
//       the n/4 sign agree with the step; the lesson is gone in duel 2
// Findings print as "BUG?" and do not fail; the line turns to "gone" when the product code changes.
//
// Usage: node tests/boot-coach.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const opt = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
let url = opt("--url"), server = null;
if (!url) {
  const file = path.resolve(opt("--file") || path.join(here, "..", "index.html")), root = path.dirname(file);
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname), f = p === "/" ? file : path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

const fails = [], findings = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " — " + detail : ""}`); if (!ok) fails.push(name); };
const finding = (name, present, detail = "") => { if (present) { console.log(`BUG? ${name} — ${detail}`); findings.push(name); } else console.log(`gone ${name}`); };

const browser = await chromium.launch();
const OFF = /cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/;
async function boot({ init, arg, block } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, reducedMotion: "reduce" });
  await ctx.route(OFF, (r) => r.abort());
  if (block) await ctx.route(block, (r) => r.abort());
  if (init) await ctx.addInitScript(init, arg);
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "load" });
  return { ctx, page, errors };
}
// start a duel through the real button, play a card, end the turn: is the game playable at all?
const playable = async (page) => {
  await page.click("#btnStart"); await page.waitForSelector("#scr-battle.on"); await page.waitForTimeout(400);
  return page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const hp = S.eHp; playCard("oni_claw"); await wait(700); const hit = hp - S.eHp;
    el("btnEnd").click(); await wait(1500);
    return { hit, turn: S.turn, over: S.over, hand: S.hand.length };
  });
};
const fine = (r) => r.hit > 0 && r.turn === 2 && !r.over && r.hand > 0;

try {
  // ================= (Z) boot =================
  {
    const { ctx, page, errors } = await boot({ init: () => { Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("denied", "SecurityError"); } }); } });
    const refused = await page.evaluate(() => { try { localStorage; return false; } catch (e) { return true; } });
    const r = await playable(page);
    check("(Z) storage refused by the browser: the game boots and a turn plays", refused && fine(r) && !errors.length, JSON.stringify({ refused, r, errors }));
    const eco = await page.evaluate(() => { S = null; show("scr-start"); ECO_open("packs"); const n = ES.packs.gen; ECO_startReveal(1); setLang("en"); setDiff("hell"); return { n, left: ES.packs.gen, lang: LANG, diff: DIFF }; });
    check("(Z) storage refused: packs, language and difficulty still work for the session", eco.left === eco.n - 1 && eco.lang === "en" && eco.diff === "hell" && !errors.length, JSON.stringify({ eco, errors }));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await boot({ init: () => { Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); }; } });
    const r = await playable(page);
    check("(Z) storage full: the game boots and a turn plays", fine(r) && !errors.length, JSON.stringify({ r, errors }));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await boot({ block: /dawnstudio\.app\/lib\// });
    const libs = await page.evaluate(() => [typeof window.DawnFocusLock, typeof window.DawnGlyph, typeof window.DawnGameSettings].join());
    const label = await page.evaluate(() => el("btnStart").getAttribute("aria-label"));
    const r = await playable(page);
    check("(Z) shared Dawn libs unreachable: the game boots, start keeps its words, a turn plays", libs === "undefined,undefined,undefined" && !!label && fine(r) && !errors.length, JSON.stringify({ libs, label, r, errors }));
    await ctx.close();
  }
  for (const junk of ["", "null", "{}", "[]", "xx", "{not json", "constructor"]) {
    const { ctx, page, errors } = await boot({ arg: junk, init: (v) => { for (const k of ["yuqian-lang", "pactbound-diff-v1", "yuqian-save-v1", "pactbound-an-ms-v1"]) localStorage.setItem(k, v); } });
    const s = await page.evaluate(() => ({ lang: LANG, diff: DIFF, gold: ECO_load().gold, gen: ES.packs.gen, foe: foe(0).hp }));
    const ok = s.lang === "zh" && s.diff === "normal" && s.gold === 200 && s.gen === 3 && s.foe === 24;
    const r = ok ? await playable(page) : null;
    if (junk === "constructor") finding("a saved difficulty that is an Object.prototype name passes the DIFFS[_d] check and the keeper has no 🩸 (latent: only a hand-edited save)", !ok, JSON.stringify(s));
    else check(`(Z) ${JSON.stringify(junk)} in every saved key: defaults, and a turn plays`, ok && fine(r) && !errors.length, JSON.stringify({ s, r, errors }));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await boot();
    await page.evaluate(() => { setLang("ja"); setDiff("blood"); ECO_load(); ES.gold = 777; ES.col.oni_claw = 2; ECO_save(); });
    await page.reload({ waitUntil: "load" });
    const s = await page.evaluate(() => ({ lang: LANG, html: document.documentElement.lang, title: document.title.includes(STR.ja.title), start: el("btnStart").getAttribute("aria-label") === STR.ja.start, diff: DIFF, picked: document.querySelector('.diffbtn[aria-checked="true"]').dataset.diff, gold: ES ? ES.gold : ECO_load().gold, wallet: el("wGold").textContent.trim(), claw: ES.col.oni_claw }));
    check("(Z) language, difficulty, gold and cards come back after a reload, and the camp shows them", s.lang === "ja" && s.html === "ja" && s.title && s.start && s.diff === "blood" && s.picked === "blood" && s.gold === 777 && s.wallet === "777" && s.claw === 2 && !errors.length, JSON.stringify({ s, errors }));

    // a save that lost one part (written by another build, edited, cut short): are the player's cards kept?
    const part = await page.evaluate(() => {
      const out = {}, full = JSON.parse(localStorage.getItem(ECO_KEY)); full.col.oni_claw = 2; full.gold = 777;
      for (const k of ["packs", "gold", "shards"]) {
        const s = JSON.parse(JSON.stringify(full)); delete s[k]; localStorage.setItem(ECO_KEY, JSON.stringify(s)); ES = null;
        const l = ECO_load(), loaded = String(l.gold); ECO_onDuelWin(0); out[k] = { claw: l.col.oni_claw, loaded, gold: String(l.gold), shards: String(l.shards) };
      }
      return out;
    });
    finding("a save without its packs part is replaced by a new one: gold and cards are lost, and the old text is overwritten (latent: every build so far writes packs)", part.packs.loaded !== "777", JSON.stringify(part.packs));
    finding("a save without gold turns the wallet into NaN on the next win (latent: every build so far writes gold)", part.gold.gold === "NaN", JSON.stringify(part.gold));
    await ctx.close();
  }

  // ================= (C) the lesson, by tapping only what pulses =================
  for (const diff of ["normal", "blood", "hell"]) {
    const { ctx, page, errors } = await boot({ arg: diff, init: (d) => localStorage.setItem("pactbound-diff-v1", d) });
    await page.click("#btnStart"); await page.waitForSelector("#scr-battle.on"); await page.waitForTimeout(700);
    const look = () => page.evaluate(() => {
      const step = coachStepNow(), on = [...document.querySelectorAll(".coachOn")], n = on[0];
      return { step, over: S.over, n: on.length, what: !n ? null : n.id || (n.matches(".card") ? "card:" + n.dataset.card : n.matches(".beast") ? "beast" : n.className),
        face: el("coachBar").textContent.trim(), words: el("coachText").textContent === plain(T().coach[step] || ""), aria: el("coachBar").getAttribute("aria-label").includes(plain(T().coach[step] || "-")) };
    });
    const seen = [], trail = [];
    for (let i = 0; i < 14; i++) {
      const v = await look(); trail.push(`${v.step}:${v.what}`);
      if (!seen.some((x) => x.step === v.step)) seen.push(v);
      if (v.step === 4 || v.over || v.n !== 1) break;
      if (v.what.startsWith("card:")) { await page.click(".coachOn"); await page.waitForTimeout(80); await page.evaluate((id) => { const cs = [...document.querySelectorAll("#hand .card")]; cs.find((c) => c.dataset.card === id).click(); }, v.what.slice(5)); await page.evaluate(() => { if (handOpen) el("btnCollapseHand").click(); }); }
      else { await page.click(".coachOn"); if (await page.evaluate(() => el("atkBar").classList.contains("on"))) await page.click("#btnAtkYes"); }
      await page.waitForFunction(() => !animLock && !resolving); await page.waitForTimeout(900);
    }
    check(`(C) ${diff}: tapping only what pulses walks steps 1-4 to free play`, seen.map((x) => x.step).join() === "0,1,2,3,4" && !errors.length, trail.join(" → ") + errors.join(" | "));
    check(`(C) ${diff}: each step shows its own n/4 and says its own sentence`, seen.length === 5 && seen.every((x) => x.words && x.aria && (x.step < 4 ? x.face === `${x.step + 1}/4` : x.face === "")), seen.map((x) => `${x.step}=${x.face}`).join(" "));
    const next = await page.evaluate(() => { S.over = false; startDuel(1); return { step: coachStepNow(), box: el("coachBox").style.display, on: document.querySelectorAll(".coachOn").length }; });
    check(`(C) ${diff}: no lesson in duel 2`, next.step === -1 && next.box === "none" && next.on === 0, JSON.stringify(next));
    await ctx.close();
  }
} catch (e) { check("suite ran to the end", false, String(e && e.stack || e)); }

await browser.close(); if (server) server.close();
if (findings.length) console.log(`\n${findings.length} finding(s) (product code not changed):\n- ` + findings.join("\n- "));
if (fails.length) { console.error(`\n${fails.length} failed:\n- ` + fails.join("\n- ")); process.exit(1); }
console.log("\nboot-coach: all checks passed");
