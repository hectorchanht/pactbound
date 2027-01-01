// Pactbound — buttons look clickable and come from one source (conv-676; fleet lint T36 in agent-board tools/design-lint).
//   (A) source: only the marked "button source" block in index.html paints a .btn; the classes beside it only size and place
//   (B) source: every <button> wears .btn, or is one of the named game pieces / tabs / rows with its own look
//   (C) rendered, 320×640, light and dark: every .btn on every screen has a fill or border ≥1.2:1 against what is behind it
//
// Usage: node tests/buttons.mjs [--file other.html | --url https://pactbound.dawnstudio.app/] [--dump out.json] [--shots dir]
//   --dump writes the computed look of every button on every screen: compare two builds to prove a refactor changed nothing.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const fails = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? " — " + detail : ""}`); if (!ok) fails.push(name); };

let url = opt("--url"), server = null, html;
if (url) html = await (await fetch(url)).text();
else {
  html = fs.readFileSync(path.resolve(opt("--file") || path.join(here, "..", "index.html")), "utf8");
  server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(html); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

// ---- source ----
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
const from = css.indexOf("/* === BUTTONS:"), to = css.indexOf("/* === end of the button source === */");
check("(A) index.html has the marked button source", from >= 0 && to > from);
const outside = (from >= 0 && to > from ? css.slice(0, from) + css.slice(to) : css).replace(/\/\*[\s\S]*?\*\//g, "");
const tags = [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
const words = (t) => ((t.match(/\bclass=(["'])([^"']*)/) || [])[2] || "").split(/\s+/).filter(Boolean);
const LOOK = /^(btn|quiet|raised|solid|danger|accent|primary|shop|atk|grd|sp|wide|on|off|ready)$/;
const own = new Set(tags.map(words).filter((c) => c.includes("btn")).flat().concat("cornerBtn", "bigbtn", "sqbtn", "pr", "intent").filter((c) => !LOOK.test(c)));
const ids = new Set(tags.filter((t) => words(t).includes("btn")).map((t) => (t.match(/\bid=["']([\w-]+)/) || [])[1]).filter(Boolean));
const paint = /(^|;)\s*(background(-color|-image)?|border(-(top|right|bottom|left|color))?|box-shadow)\s*:/;
const painted = [];
for (const m of outside.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
  if (!paint.test(m[2])) continue;
  for (const sel of m[1].split(",")) {
    const last = sel.trim().split(/\s*[>+~]\s*|\s+/).pop();
    if ([...last.matchAll(/\.([\w-]+)/g)].some((c) => own.has(c[1]) || c[1] === "btn") || [...last.matchAll(/#([\w-]+)/g)].some((c) => ids.has(c[1])) || /\.atkbar button/.test(sel)) painted.push(sel.trim());
  }
}
check("(A) no rule outside the source paints a button", !painted.length, painted.join(" · "));
// game pieces, tabs and rows: not buttons in the shared sense
const PIECE = /^(card|beast|fighter|seeCard|pkcard|infoChip|ecoTab|bundleRow)$/;
const NAMELESS = /data-(pt|craft|dec|inc)=|<button type='button' disabled aria-label/; // painted by their container: pack picker, craft, deck − / +
const stray = tags.filter((t) => !words(t).includes("btn") && !words(t).some((c) => PIECE.test(c)) && !NAMELESS.test(t) && !/class=(["'])["']?'?\s*\+/.test(t) && !/^<button class='"\+cls/.test(t) && !/class="'\+cls/.test(t));
check("(B) every other <button> wears .btn", !stray.length, stray.map((t) => t.slice(0, 90)).join(" · "));
const built = [...html.matchAll(/\b(?:act|rb)\("\w+","([^"]+)"/g)].map((m) => m[1]);
check("(B) the buttons built through act() and rb() wear .btn", built.length >= 8 && built.every((c) => /^btn\b/.test(c)), built.join(" · "));

// ---- rendered ----
const probe = () => {
  const cx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const behind = (e) => { const st = []; for (let p = e; p; p = p.parentElement) { const c = rgba(getComputedStyle(p).backgroundColor); st.push(c); if (c[3] > 0.99) break; } let b = [255, 255, 255, 1]; for (const c of st.reverse()) b = over(c, b); return b; };
  const top = [...document.querySelectorAll(".overlay.on")].pop(), out = [];
  for (const e of document.querySelectorAll("button")) {
    if (!e.checkVisibility({ visibilityProperty: true }) || (top && !top.contains(e)) || e.matches(".card,.beast,.fighter,.seeCard,.pkcard")) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), b = behind(e.parentElement);
    const look = {}; for (const k of ["backgroundColor", "color", "borderTopColor", "borderTopWidth", "borderTopStyle", "borderBottomColor", "borderLeftColor", "borderRightColor", "borderTopLeftRadius", "boxShadow", "fontSize", "fontWeight", "letterSpacing", "opacity", "display", "position", "padding", "animationName"]) look[k] = s[k];
    out.push({ name: e.id || e.className.replace(/\b(btn|quiet|raised|solid|danger|accent|primary)\b ?/g, "").trim() || Object.keys(e.dataset).join(), btn: e.classList.contains("btn"), box: [r.x, r.y, r.width, r.height].map(Math.round).join(), look, edge: Math.max(ratio(over(rgba(s.backgroundColor), b), b), parseFloat(s.borderTopWidth) >= 1 ? ratio(over(rgba(s.borderTopColor), b), b) : 1) });
  }
  return out;
};
const dump = {}, shots = opt("--shots"); if (shots) fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
try {
  await Promise.all(["light", "dark"].map(async (colorScheme) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme, reducedMotion: "reduce" });
    await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
    const page = await ctx.newPage(), errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    const seen = async (name, must) => {
      await page.waitForTimeout(200);
      const all = await page.evaluate(probe); dump[`${colorScheme} ${name}`] = all;
      if (shots) await page.screenshot({ path: path.join(shots, `${colorScheme}-${name}.png`) });
      const btns = all.filter((b) => b.btn), weak = btns.filter((b) => b.edge < 1.2), missing = must.filter((m) => !btns.some((b) => b.name.split(" ").includes(m)));
      check(`(C) ${colorScheme} ${name}: ${btns.length} buttons, each with a visible fill or border`, !weak.length && !missing.length, JSON.stringify({ missing, weak: weak.map((b) => [b.name, b.edge.toFixed(2)]) }));
    };
    await page.goto(url, { waitUntil: "load" }); await page.waitForTimeout(1200);
    await seen("camp", ["btnInfo", "btnStart", "btnEcoShop", "diffbtn"]);
    await page.locator("[id^=dgs]:is(button),.dgs-btn").first().click(); await seen("settings", ["langbtn"]); await page.keyboard.press("Escape"); await page.waitForTimeout(150);
    await page.click('[data-diff="hell"]'); await seen("camp-hell", ["diffbtn"]); await page.click('[data-diff="normal"]');
    await page.click("#btnInfo"); await seen("info", ["btnCloseInfo"]); await page.click("#btnCloseInfo");
    await page.click("#btnEcoPacks"); await seen("packs", ["ecoBuy", "ecoOpen1", "ecoOpen10", "moreBtn", "btnCloseEco"]);
    await page.evaluate(() => { document.querySelector("#ecoPacks .moreBtn").click(); ES.packs.gen = 11; ECO_render(); }); await seen("packs-stocked", ["ecoOpen1", "moreBtn"]);
    await page.click("#ecoOpen1"); await seen("reveal", ["rvAll", "rvSkip"]);
    await page.click("#rvAll"); await page.waitForTimeout(2500); await seen("reveal-done", ["rvDone"]); await page.click("#rvDone"); await page.click("#btnCloseEco");
    await page.click("#btnEcoColl"); await seen("collection", ["btnCloseEco"]); await page.click("#btnCloseEco");
    await page.click("#btnEcoShop"); await page.click("[data-more=starter]"); await page.evaluate(() => document.querySelectorAll("#ecoShop .moreBtn").forEach((_, i) => document.querySelectorAll("#ecoShop .moreBtn")[i].click())); await seen("shop", ["pr", "buyStarter"]); await page.click("#btnCloseEco");
    await page.click("#btnEcoDeck"); await seen("deck", ["btnCloseEco"]);
    await page.evaluate(() => document.querySelectorAll("#ecoDeck .moreBtn").forEach((_, i) => document.querySelectorAll("#ecoDeck .moreBtn")[i].click())); await seen("deck-more", ["deckReset"]); await page.click("#btnCloseEco");
    await page.click("#btnStart"); await page.waitForTimeout(900); await seen("combat", ["intentBox", "btnDeck", "btnEnd"]);
    for (let i = 1; i < 4; i++) { await page.evaluate((n) => { S.intentIdx = n; renderAll(""); }, i); await seen(`combat-intent-${i}`, ["intentBox"]); }
    await page.evaluate(() => { S.intentIdx = 0; renderAll(""); el("atkBar").classList.add("on"); }); await seen("combat-attack", ["btnAtkYes", "btnAtkNo"]); await page.evaluate(() => el("atkBar").classList.remove("on"));
    await page.evaluate(() => { handOpen = true; renderHand(); }); await seen("combat-hand", ["btnCollapseHand"]); await page.evaluate(() => { handOpen = false; renderHand(); });
    await page.click("#btnDeck"); await seen("combat-deck", ["btnCloseDeck"]); await page.click("#btnCloseDeck");
    await page.click("#intentBox"); await seen("foe", ["btnCloseFoe"]); await page.click("#btnCloseFoe");
    await page.evaluate(() => winDuel()); await page.waitForTimeout(3200); await seen("reward", ["btnSkipReward"]);
    await page.click("#choices .card"); await seen("card", ["btnDetailPlay", "btnCloseDetail"]); await page.click("#btnCloseDetail");
    await page.evaluate(() => { S.over = false; loseRun(1); }); await page.waitForTimeout(1100); await seen("end", ["btnEndInfo", "btnHome", "btnAgain"]);
    check(`${colorScheme}: no page errors`, !errors.length, errors.join(" | ")); await ctx.close();
  }));
} catch (e) {
  check("suite ran to the end", false, String((e && e.stack) || e));
} finally { await browser.close(); if (server) server.close(); }
if (opt("--dump")) fs.writeFileSync(opt("--dump"), JSON.stringify(dump));
console.log(fails.length ? `\nbuttons FAILED (${fails.length}): ${fails.slice(0, 12).join("; ")}` : "\nbuttons ok");
process.exit(fails.length ? 1 : 0);
