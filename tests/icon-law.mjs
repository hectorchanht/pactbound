// Pactbound — game icon law (Hector 2026-12-24, conv-1771; fleet lint T33–T35 in agent-board tools/design-lint).
//   (A) every default surface, in 4 languages at 320×640: signs + numbers, one short title, no other word
//       (title ≤12 half-width units in zh, the language the fleet lint judges; ≤18 elsewhere: the game's own name is 14 in English)
//   (B) every control and every sign with a number still says its words to a screen reader
//   (C) shop rows: one coin sign, price at the row end, no diamond
//   (D) combat: the arena is on top in ≥70% of the screen, one HUD bar ≤89 px, nothing of the HUD under the ⚙
//   (E) nothing tappable is cut off without a scroller; the words are one tap away
//   (F) a long press reads a card and never plays it, also on a touch screen
//
// Usage: node tests/icon-law.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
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
  server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); fs.createReadStream(file).pipe(res); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}
const fails = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? " — " + detail : ""}`); if (!ok) fails.push(name); };

// what a player sees in `root`: words, unnamed controls, controls cut off with no scroller
const look = (root) => {
  const R = document.querySelector(root), out = { words: [], titles: [], unnamed: [], cut: [], svg: R.querySelectorAll("svg").length };
  const wide = (t) => [...t].reduce((n, c) => n + (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(c) ? 2 : 1), 0);
  const hid = (e) => !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !!e.closest(".sr,[data-design-lint~=skip]");
  const w = document.createTreeWalker(R, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement, t = n.textContent.replace(/\s+/g, " ").trim(); if (!t || hid(e) || !/\p{L}/u.test(t)) continue;
    if (e.closest("h1,h2") && !e.closest("button") && wide(t) <= (document.documentElement.lang.startsWith("zh") ? 12 : 18)) out.titles.push(t); else out.words.push(`${e.id || e.className || e.tagName}「${t.slice(0, 24)}」`);
  }
  for (const e of R.querySelectorAll("input,textarea")) if (!hid(e) && /\p{L}/u.test(e.value + e.placeholder) && e.type !== "checkbox") out.words.push("field " + e.id);
  for (const e of R.querySelectorAll("button,[role=img]")) {
    if (hid(e)) continue;
    if (!/\p{L}|\d/u.test(e.getAttribute("aria-label") || "")) out.unnamed.push(e.id || e.className);
    const r = e.getBoundingClientRect(); let reach = false;
    for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) reach = true; }
    if (r.left < -3 || r.right > innerWidth + 3 || (!reach && (r.top < -3 || r.bottom > innerHeight + 3))) out.cut.push(e.id || e.className);
  }
  return out;
};

const browser = await chromium.launch();
try {
  const LANGS = ["zh", "en", "ja", "ko"];
  await Promise.all(LANGS.map(async (lang) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
    await ctx.addInitScript((l) => { if (!localStorage.getItem("yuqian-lang")) localStorage.setItem("yuqian-lang", l); }, lang);
    const page = await ctx.newPage(), errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    const seen = async (name, root, minSigns) => {
      const o = await page.evaluate(look, root);
      check(`(A) ${lang} ${name}: signs and numbers only, at most one title`, !o.words.length && o.titles.length <= 1 && o.svg >= minSigns, JSON.stringify({ words: o.words.slice(0, 8), titles: o.titles, svg: o.svg }));
      check(`(B) ${lang} ${name}: every control and number sign has its words as a name`, !o.unnamed.length, o.unnamed.join());
      check(`(E) ${lang} ${name}: nothing is cut off`, !o.cut.length, o.cut.join());
    };
    await page.goto(url, { waitUntil: "load" }); await page.waitForTimeout(1100);
    await seen("camp", "#scr-start", 12); await seen("wallet", "#walletBar", 3);
    await page.click("#btnInfo"); check(`(E) ${lang} camp: the rules are one tap away`, (await page.innerText("#infoBody")).length > 200); await page.click("#btnCloseInfo");
    for (const [btn, tab] of [["#btnEcoPacks", "packs"], ["#btnEcoColl", "collection"], ["#btnEcoShop", "shop"], ["#btnEcoDeck", "deck"]]) { await page.click(btn); await page.waitForTimeout(80); await seen(tab, "#ecoOverlay .sheet", 12); await page.click("#btnCloseEco"); }

    await page.click("#btnEcoShop");
    const shop = await page.evaluate(() => [...document.querySelectorAll("#ecoShop .shopItem")].filter((r) => r.checkVisibility()).map((r) => { const p = r.querySelector(".pr"), a = r.getBoundingClientRect(), b = p && p.getBoundingClientRect(), g = p && p.querySelector("svg"); return { n: p ? /\d/.test(p.textContent) : false, end: b ? (a.right - b.right) / a.width : 1, sig: g ? g.innerHTML : null }; }));
    check(`(C) ${lang} shop: every row ends in a price with the one coin sign`, shop.length >= 10 && shop.every((x) => x.n && x.sig && x.end < 0.08) && new Set(shop.map((x) => x.sig)).size === 1, JSON.stringify(shop.map((x) => [x.n, !!x.sig, x.end.toFixed(2)])));
    check(`(C) ${lang} shop: no emoji or diamond stands in for a sign`, !/[🪙💎🔷🔹◆◇💠🎁🏪]/u.test(await page.evaluate(() => [...document.querySelectorAll("#ecoShop .shopItem,#ecoShop .bundleRow,#ecoOverlay .sheetHead")].map((e) => e.innerText).join(""))));
    await page.click("[data-more=starter]"); check(`(E) ${lang} shop: a bundle opens its contents and full price before the buy button`, /US\$0\.99/.test(await page.innerText("[data-morebox=starter]"))); await page.click("#btnCloseEco");

    await page.click("#btnStart"); await page.waitForTimeout(1300); await seen("combat", "#scr-battle", 14);
    const field = await page.evaluate(() => {
      const A = el("arena"); let on = 0; for (let i = 0; i < 16; i++) for (let j = 0; j < 32; j++) { const e = document.elementFromPoint((i + 0.5) * innerWidth / 16, (j + 0.5) * innerHeight / 32); if (e && A.contains(e)) on++; }
      const g = document.querySelector("[id^=dgs]:is(button),.dgs-btn"), gr = g && g.getBoundingClientRect(), hud = el("hud").getBoundingClientRect();
      const under = gr ? [...document.querySelectorAll("#hud .stat>*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.left < gr.right && r.right > gr.left && r.top < gr.bottom && r.bottom > gr.top; }).length : 0;
      const over = [...document.querySelectorAll("#hud .stat")].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth).length;
      return { share: on / 512, hud: hud.height, bars: [...document.querySelectorAll("#scr-battle>*")].filter((e) => e.id !== "arena" && e.checkVisibility() && e.getBoundingClientRect().width > innerWidth * 0.7 && e.getBoundingClientRect().top < innerHeight * 0.3).length, under, over, gear: !!g };
    });
    check(`(D) ${lang} combat: battlefield ≥70% of the screen, one HUD bar ≤89 px`, field.share >= 0.7 && field.bars === 1 && field.hud <= 89, JSON.stringify(field));
    check(`(D) ${lang} combat: no stat sits under the ⚙ or runs out of the bar`, field.gear && !field.under && !field.over, JSON.stringify(field));
    const steady = await page.evaluate(() => { const a = el("arena").getBoundingClientRect().top; window.DawnGameSettingsMounted.adopt(); return { a, b: el("arena").getBoundingClientRect().top, forced: el("hud").style.minHeight }; });
    check(`(D) ${lang} combat: the ⚙ never makes the HUD grow, so the battlefield does not move mid-round`, steady.a === steady.b && !steady.forced, JSON.stringify(steady));
    await page.click("#intentBox"); check(`(E) ${lang} combat: the keeper's name and next move are one tap away`, (await page.innerText("#foeOverlay")).includes(await page.evaluate(() => enemyName(0)))); await page.click("#btnCloseFoe");
    const cardWords = await page.evaluate(() => [...document.querySelectorAll("#hand .card")].every((b) => b.getAttribute("aria-label").includes(cardName(b.dataset.card))));
    check(`(B) ${lang} combat: each card in hand is named`, cardWords);

    const at = await page.evaluate(() => { const r = document.querySelector("#hand .card").getBoundingClientRect(); return { x: r.x + 14, y: r.y + r.height / 2, hand: S.hand.length, en: S.energy }; });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] }); await page.waitForTimeout(620); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(150);
    const held = await page.evaluate(() => ({ open: el("cardOverlay").classList.contains("on"), text: el("detailText").innerText.length, hand: S.hand.length, en: S.energy }));
    check(`(F) ${lang} a long press shows the card's words and plays nothing when the finger lifts`, held.open && held.text > 20 && held.hand === at.hand && held.en === at.en, JSON.stringify({ at, held })); await page.click("#btnCloseDetail");

    await page.evaluate(() => winDuel()); await page.waitForTimeout(3200); await seen("reward", "#scr-reward", 8);
    await page.click("#choices .card"); check(`(E) ${lang} reward: a tap reads the card first, the deck is unchanged`, await page.evaluate(() => el("cardOverlay").classList.contains("on") && el("detailText").innerText.length > 20 && S.deckIds.length === startDeck().length)); await page.click("#btnCloseDetail");
    await page.evaluate(() => { S.over = false; loseRun(1); }); await page.waitForTimeout(1100); await seen("end", "#scr-end", 5);
    check(`${lang}: no page errors`, !errors.length, errors.join(" | ")); await ctx.close();
  }));

  // the lib is one request away from missing: every button must still say what it does
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } }); await ctx.route(/dawn-glyph|cloudflareinsights|posthog|fonts\./, (r) => r.abort());
  const page = await ctx.newPage(); await page.goto(url, { waitUntil: "load" });
  const bare = await page.evaluate(() => [...document.querySelectorAll("#scr-start button")].filter((b) => !b.innerText.trim() && getComputedStyle(b, "::after").content === "none").map((b) => b.id));
  check("without the glyph lib each button falls back to its words", !bare.length && await page.evaluate(() => document.documentElement.classList.contains("no-glyph")), bare.join());
} catch (e) {
  check("suite ran to the end", false, String((e && e.stack) || e));
} finally { await browser.close(); if (server) server.close(); }
console.log(fails.length ? `\nicon-law FAILED (${fails.length}): ${fails.slice(0, 12).join("; ")}` : "\nicon-law ok");
process.exit(fails.length ? 1 : 0);
