// Pactbound — GAME FOCUS LOCK + difficulty doctrine pins (2026-12-07).
// Fails if broken:
//   (i)   the lock toggle sits on the arena's top corner, >=44px hit area, icon >=22px, and its icon swaps on tap
//   (ii)  while locked the play surface does not scroll or shift (gestures, programmatic scroll, and every
//         mid-round UI change: log, coach step, synergy bar, attack preview, enemy turn)
//   (iii) a round start sets locked (also after a manual unlock)
//   (iv)  the top difficulty (地獄契) changes the named numbers: keeper 🩸, intent numbers, your 🩸, duel-1 ⚡
//
// Usage:
//   node tests/focus-lock.mjs                       # the repo's index.html, served locally
//   node tests/focus-lock.mjs --file other.html     # any other build (e.g. the pre-fix one, to prove it fails)
//   node tests/focus-lock.mjs --url https://pactbound.dawnstudio.app/   # the live site
// FOCUS_LOCK_LIB=/path/dawn-focus-lock.js serves that file in place of the shared Dawn copy (before it is live).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const LIB_URL = "https://dawnstudio.app/lib/dawn-focus-lock/v1/dawn-focus-lock.js";
const shot = opt("--shot");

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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
if (process.env.FOCUS_LOCK_LIB) {
  const body = fs.readFileSync(process.env.FOCUS_LOCK_LIB, "utf8");
  await ctx.route(LIB_URL, (r) => r.fulfill({ status: 200, contentType: "application/javascript", body }));
}
// no analytics / fonts noise in tests
await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

try {
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: "load" });

  // ---------- (iv) difficulty: picker on the start screen, top tier changes concrete numbers
  const picker = await page.$$eval(".diffbtn", (bs) => bs.map((b) => ({ d: b.dataset.diff, on: b.getAttribute("aria-checked"), h: b.getBoundingClientRect().height, txt: b.getAttribute("aria-label") || b.textContent })));
  check("(iv) difficulty picker has 3 tiers incl. hell, normal preselected", picker.length === 3 && picker.some((p) => p.d === "hell") && picker.find((p) => p.d === "normal")?.on === "true", JSON.stringify(picker.map((p) => p.d + ":" + p.on)));
  check("(iv) difficulty buttons >=44px tall", picker.length === 3 && picker.every((p) => p.h >= 44), picker.map((p) => p.h).join(","));
  const vis = await page.evaluate(() => { const b = document.querySelector('.diffbtn[data-diff="hell"]'); if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { h: r.height, hit: !!hit && b.contains(hit) }; });
  check("(iv) difficulty picker is reachable and tappable on a 390x844 phone", !!vis && vis.hit && vis.h >= 44, JSON.stringify(vis));
  check("(iv) top tier named in the game's voice (地獄)", picker.some((p) => p.d === "hell" && /地獄/.test(p.txt)));

  // the round-start screen entrance (scrIn) transforms the screen; measure only once it has settled
  const startRun = async () => { await page.click("#btnStart"); await page.waitForSelector("#scr-battle.on"); await page.waitForFunction(() => getComputedStyle(el("scr-battle")).transform === "none"); await page.waitForTimeout(300); };
  const runNums = () => page.evaluate(() => ({ eMax: S.eMax, pMax: S.pMax, pHp: S.pHp, maxEn: S.maxEn, v0: intent().v, eHpText: el("eHpText").textContent, pHpText: el("pHp").textContent, d3: (typeof foe === "function" ? foe(2) : ENEMIES[2]).hp, d3v: (typeof foe === "function" ? foe(2) : ENEMIES[2]).pattern.map((p) => p.v || 0) }));

  await startRun();
  const normal = await runNums();
  check("(iv) normal tier keeps the original numbers", normal.eMax === 24 && normal.pMax === 42 && normal.maxEn === 4 && normal.v0 === 3 && normal.d3 === 40, JSON.stringify(normal));

  await page.evaluate(() => { S = null; show("scr-start"); });
  await page.click('.diffbtn[data-diff="hell"]');
  const dp = await page.$eval("#dp1d", (n) => n.textContent);
  const hellChecked = await page.$eval('.diffbtn[data-diff="hell"]', (b) => b.getAttribute("aria-checked"));
  check("(iv) picking hell checks it and the duel path shows the hell keeper 🩸", hellChecked === "true" && /38/.test(dp), `${hellChecked} / ${dp}`);
  await startRun();
  const hell = await runNums();
  check("(iv) hell: keeper 🩸 24→38, duel-3 keeper 40→64", hell.eMax === 38 && hell.d3 === 64 && /38/.test(hell.eHpText), JSON.stringify(hell));
  check("(iv) hell: intent numbers ×1.5 (3→5; duel-3 10→15)", hell.v0 === 5 && hell.d3v[0] === 15, `${hell.v0} / ${hell.d3v}`);
  check("(iv) hell: your 🩸 42→36 and duel-1 ⚡ 4→3", hell.pMax === 36 && hell.pHp === 36 && hell.maxEn === 3 && /36/.test(hell.pHpText), JSON.stringify(hell));
  const persisted = await page.evaluate(() => localStorage.getItem("pactbound-diff-v1"));
  check("(iv) chosen difficulty persists", persisted === "hell", String(persisted));
  await page.evaluate(() => { localStorage.setItem("pactbound-diff-v1", "normal"); });
  await page.reload({ waitUntil: "load" });

  // ---------- (iii) round start sets locked
  await startRun();
  const t = await page.$("#arena .dawn-lock-toggle");
  check("(i) lock toggle mounted on the arena (game surface)", !!t);
  if (!t) throw new Error("no toggle — remaining checks need it");
  const st = () => page.$eval("#arena .dawn-lock-toggle", (b) => ({ state: b.dataset.state, icon: b.querySelector("svg")?.dataset.state, pressed: b.getAttribute("aria-pressed"), html: document.documentElement.classList.contains("dawn-focus-locked") }));
  const s0 = await st();
  check("(iii) round start auto-locks and the button shows locked", s0.state === "locked" && s0.icon === "locked" && s0.pressed === "true" && s0.html, JSON.stringify(s0));

  // ---------- (i) geometry + icon swap
  const geo = await page.evaluate(() => {
    const b = document.querySelector("#arena .dawn-lock-toggle"), a = el("arena").getBoundingClientRect(), r = b.getBoundingClientRect(), i = b.querySelector("svg").getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { w: r.width, h: r.height, iw: i.width, ih: i.height, top: r.top - a.top, right: a.right - r.right, onTop: b.contains(hit) };
  });
  check("(i) hit area >=44px, icon >=22px", geo.w >= 44 && geo.h >= 44 && geo.iw >= 22 && geo.ih >= 22, JSON.stringify(geo));
  check("(i) sits in the arena's top corner and is not covered", geo.top <= 12 && geo.right <= 12 && geo.onTop, JSON.stringify(geo));
  const noOverlap = await page.evaluate(() => { const r = document.querySelector("#arena .dawn-lock-toggle").getBoundingClientRect(), i = el("intentBox").getBoundingClientRect(); return r.right <= i.left || i.right <= r.left || r.bottom <= i.top || i.bottom <= r.top; });
  check("(i) toggle does not overlap the enemy intent box", noOverlap);
  await page.tap("#arena .dawn-lock-toggle");
  const s1 = await st();
  check("(i) one tap unlocks and the icon swaps to unlocked", s1.state === "unlocked" && s1.icon === "unlocked" && s1.pressed === "false" && !s1.html, JSON.stringify(s1));
  await page.tap("#arena .dawn-lock-toggle");
  const s2 = await st();
  check("(i) a second tap locks again and the icon swaps back", s2.state === "locked" && s2.icon === "locked", JSON.stringify(s2));

  // manual unlock is respected until the next round start re-locks
  await page.tap("#arena .dawn-lock-toggle");
  await page.evaluate(() => { S.over = false; startDuel(1); });
  await page.waitForTimeout(500);
  const s3 = await st();
  check("(iii) next round start re-locks after a manual unlock", s3.state === "locked" && s3.icon === "locked", JSON.stringify(s3));
  // round end releases
  await page.evaluate(() => { S.eHp = 0; winDuel(); });
  const s4 = await st();
  check("(iii) round end releases the lock", s4.state === "unlocked", JSON.stringify(s4));

  // ---------- (ii) while locked nothing scrolls or shifts
  await page.evaluate(() => { localStorage.setItem("pactbound-diff-v1", "normal"); S = null; show("scr-start"); });
  await page.reload({ waitUntil: "load" });
  await startRun();
  const box = () => page.evaluate(() => { const a = el("arena"), h = el("handShell"); return { top: a.offsetTop, h: a.offsetHeight, w: a.offsetWidth, handTop: h.offsetTop, sy: window.scrollY, st: document.scrollingElement.scrollTop, wrap: document.querySelector(".wrap").scrollTop, scr: el("scr-battle").scrollTop }; });
  const base = await box();
  const same = (b) => b.top === base.top && b.h === base.h && b.w === base.w && b.handTop === base.handTop && b.sy === 0 && b.st === 0 && b.wrap === 0 && b.scr === 0;
  const steps = [
    ["long log message", () => renderAll("<b>" + "契".repeat(160) + "</b>")],
    ["coach advances a step", () => { S.tutSpell = true; S.tutSummon = true; renderAll(); }],
    ["coach last step", () => { S.tutEnd = true; S.tutAtk = true; renderAll(); }],
    ["stat numbers change (🩸 / piles / turn)", () => { S.pHp = 999; S.pMax = 999; S.pBlk = 999; S.energy = 9; S.maxEn = 6; S.turn = 99; S.discard = S.deckIds.concat(S.deckIds); renderAll(); }],
    ["synergy bar fills", () => { S.shengChain = 3; S.eShengChain = 3; renderAll(); }],
    ["attack preview bar opens", () => { el("atkText").innerHTML = "⚔ ".repeat(80); el("atkBar").classList.add("on"); }],
    ["attack preview bar closes", () => { el("atkBar").classList.remove("on"); }],
    ["programmatic page scroll", () => { window.scrollTo(0, 600); document.scrollingElement.scrollTop = 600; }],
  ];
  for (const [name, fn] of steps) {
    await page.evaluate(fn);
    await page.waitForTimeout(450);
    const b = await box();
    check(`(ii) locked: ${name} does not shift the surface`, same(b), same(b) ? "" : JSON.stringify({ base, now: b }));
  }
  // real gestures on the surface
  const ar = await page.$eval("#arena", (a) => { const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: ar.x, y: ar.y }] });
  for (let k = 1; k <= 8; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: ar.x, y: ar.y - k * 40 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(400);
  const g = await box();
  check("(ii) locked: swipe + wheel on the arena do not move it", same(g), same(g) ? "" : JSON.stringify({ base, now: g }));
  const guarded = await page.evaluate(() => {
    const a = el("arena"), mk = (type) => { const e = new Event(type, { bubbles: true, cancelable: true }); a.dispatchEvent(e); return e.defaultPrevented; };
    return { touchmove: mk("touchmove"), wheel: mk("wheel") };
  });
  check("(ii) locked: touchmove / wheel on the surface are cancelled", guarded.touchmove && guarded.wheel, JSON.stringify(guarded));
  // a real enemy turn mid-round
  await page.evaluate(() => { el("atkBar").classList.remove("on"); endTurn(); });
  await page.waitForTimeout(2600);
  const e1 = await box();
  check("(ii) locked: a full enemy turn does not shift the surface", same(e1), same(e1) ? "" : JSON.stringify({ base, now: e1 }));
  const css = await page.evaluate(() => ({ ov: getComputedStyle(document.documentElement).overflow, ob: getComputedStyle(document.body).overscrollBehaviorY }));
  check("(ii) locked: page overflow hidden + overscroll none", css.ov === "hidden" && css.ob === "none", JSON.stringify(css));
  if (shot) { await page.evaluate(() => renderAll()); await page.waitForTimeout(300); await page.screenshot({ path: shot }); console.log("screenshot", shot); }

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("run completed", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}
console.log(fails.length ? `\n${fails.length} FAILING` : "\nfocus-lock ok");
process.exit(fails.length ? 1 : 0);
