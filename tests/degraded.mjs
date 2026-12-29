// Pactbound — the game must still play when something around it is missing (coverage burn, 2026-12-28).
// Three shared libs load from dawnstudio.app and the save sits in localStorage. Each is guarded in index.html, and no test
// ever took one away, so a lost guard would only show on a player's phone as a dead start button.
//   libs    every https://dawnstudio.app/lib/ file fails to load
//   blocked reading window.localStorage throws (site data blocked)
//   full    localStorage reads work and every write throws (quota, some private modes)
// In each: the start button starts a duel, a card and a turn resolve, a win pays gold, the language switches, no page error.
//
// Usage: node tests/degraded.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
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

const MODES = {
  libs: null,
  blocked: () => { Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("denied", "SecurityError"); } }); },
  full: () => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; },
};

const browser = await chromium.launch();
try {
  for (const [mode, init] of Object.entries(MODES)) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } });
    await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
    let cut = 0;
    if (mode === "libs") await ctx.route(/dawnstudio\.app\/lib\//, (r) => { cut++; return r.abort(); });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url, { waitUntil: "load" });
    const active = await page.evaluate((m) => {
      if (m === "libs") return !window.DawnFocusLock && !window.DawnGlyph && !window.DawnGameSettings;
      try { localStorage.setItem("probe", "1"); return false; } catch (e) { return true; }
    }, mode);
    check(`${mode}: the outage is really in place`, active && (mode !== "libs" || cut === 3), String(cut));

    await page.click("#btnStart", { timeout: 5000 });
    const start = await page.evaluate(() => ({ on: el("scr-battle").classList.contains("on"), hand: S.hand.length, hp: S.eHp }));
    check(`${mode}: the start button starts a duel with a hand`, start.on && start.hand === 4 && start.hp > 0, JSON.stringify(start));

    const turn = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), hp = S.eHp;
      playCard("oni_claw"); await wait(400); const hit = hp - S.eHp;
      el("btnEnd").click(); await wait(900);
      return { hit, turn: S.turn, hand: S.hand.length, stuck: animLock || resolving, pHp: S.pHp < S.pMax };
    });
    check(`${mode}: a card and the keeper's turn resolve`, turn.hit === 7 && turn.turn === 2 && turn.hand === 4 && !turn.stuck && turn.pHp, JSON.stringify(turn));

    const lang = await page.evaluate(() => { setLang("en"); return [document.documentElement.lang, el("heroTitle").textContent === STR.en.title]; });
    check(`${mode}: the language switches`, lang[0] === "en" && lang[1], JSON.stringify(lang));

    const win = await page.evaluate(async () => { const g = ECO_load().gold; S.eHp = 0; winDuel(); await new Promise((r) => setTimeout(r, 3200)); return { paid: ECO_load().gold - g, reward: el("scr-reward").classList.contains("on") }; });
    check(`${mode}: a win pays gold and opens the reward`, win.paid > 0 && win.reward, JSON.stringify(win));
    check(`${mode}: no page errors`, !errors.length, errors.join(" | "));
    await ctx.close();
  }
} catch (e) {
  check("suite ran to the end", false, String((e && e.stack) || e));
} finally {
  await browser.close();
  if (server) server.close();
}
console.log(fails.length ? `\ndegraded FAILED (${fails.length}): ${fails.join("; ")}` : "\ndegraded ok");
process.exit(fails.length ? 1 : 0);
