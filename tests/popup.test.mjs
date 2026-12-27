// Pactbound — popups close on an outside press (conv-679), at 320x640.
//   node tests/popup.test.mjs                                   the repo's index.html, served locally
//   node tests/popup.test.mjs --file other.html                 any other build (e.g. the pre-fix one, to prove it fails)
//   node tests/popup.test.mjs --url https://pactbound.dawnstudio.app/
// Fails if broken: a sheet that stays open on a press outside it, or closes on a press inside it or on a drag across its
// edge; an outside press that skips the close button's own work; a stray press that throws away the paid 尋契 pick.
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
console.log("target " + url);
const shots = opt("--shots");
const fails = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " — " + detail : ""}`); if (!ok) fails.push(name); };
const OUT = { x: 160, y: 6 }; // the backdrop above every sheet

const browser = await chromium.launch();
async function run(touch) {
  const tag = touch ? "touch" : "mouse";
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: touch, isMobile: touch });
  await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "load" });
  const press = (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
  const shown = (id) => page.evaluate((i) => el(i).classList.contains("on"), id);
  const onBackdrop = (id) => page.evaluate(([i, p]) => document.elementFromPoint(p.x, p.y) === el(i), [id, OUT]);
  // the sheet's own left padding, level with its heading: inside the box, on no control
  const inside = (id) => page.evaluate((i) => { const s = el(i).querySelector(".sheet").getBoundingClientRect(), h = el(i).querySelector("h2,h3").getBoundingClientRect(); return { x: s.left + 5, y: h.top + h.height / 2 }; }, id);
  const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y); await page.mouse.up(); };

  const leavable = async (name, id, open) => {
    await open();
    check(`${tag} ${name}: opens`, await shown(id));
    if (shots && touch) await page.screenshot({ path: path.join(shots, name.replace(/\W+/g, "-") + ".png") });
    await press(await inside(id));
    check(`${tag} ${name}: a press inside keeps it open`, await shown(id));
    if (!touch) for (const [way, a, b] of [["inside to outside", await inside(id), OUT], ["outside to inside", OUT, await inside(id)]]) {
      await drag(a, b);
      check(`${tag} ${name}: a drag from ${way} keeps it open`, await shown(id));
      if (!(await shown(id))) await open();
    }
    check(`${tag} ${name}: the press lands on its backdrop`, await onBackdrop(id));
    await press(OUT);
    check(`${tag} ${name}: a press outside closes it`, !(await shown(id)));
  };

  await leavable("info", "infoOverlay", () => page.click("#btnInfo"));
  await leavable("shop", "ecoOverlay", async () => { await page.click("#btnEcoShop"); await page.evaluate(() => { RV = {}; }); });
  check(`${tag} shop: a press outside clears the pack reveal, as its close button does`, await page.evaluate(() => RV === null));

  await page.click("#btnStart");
  await page.waitForSelector("#scr-battle.on");
  await page.waitForFunction(() => getComputedStyle(el("scr-battle")).transform === "none");
  await page.waitForTimeout(300);
  await leavable("keeper", "foeOverlay", () => page.click("#eFighter"));
  await leavable("deck", "deckOverlay", () => page.click("#btnDeck"));
  await leavable("card detail", "cardOverlay", () => page.evaluate(() => openDetail(0)));

  // 尋契: the card and its ⚡ are spent before the pick, so leaving would lose them
  await page.evaluate(() => { S.energy = 99; S.hand.push("discover_pact"); playCard("discover_pact"); });
  await page.waitForSelector("#discoverOverlay.on");
  await page.waitForTimeout(300);
  if (shots && touch) await page.screenshot({ path: path.join(shots, "discover.png") });
  check(`${tag} 尋契: says why it must be answered`, await page.evaluate(() => (el("discoverOverlay").getAttribute("data-must-answer") || "").trim().split(/\s+/).length >= 3));
  check(`${tag} 尋契: the press lands on its backdrop`, await onBackdrop("discoverOverlay"));
  await press(OUT);
  check(`${tag} 尋契: a press outside does not throw the pick away`, await shown("discoverOverlay"));
  await leavable("尋契 choice", "cardOverlay", () => page.click("#discoverChoices .card"));
  check(`${tag} 尋契: still there after its choice is read and left`, await shown("discoverOverlay"));
  const n = await page.evaluate(() => S.hand.length);
  await page.click("#discoverChoices .card");
  await page.click("#btnDetailPlay");
  check(`${tag} 尋契: taking a card closes it and fills the hand`, !(await shown("discoverOverlay")) && (await page.evaluate(() => S.hand.length)) === n + 1);
  await page.click("#btnDeck");
  check(`${tag} the page works again after`, await shown("deckOverlay"));
  check(`${tag} no page errors`, errors.length === 0, errors.join(" | "));
  await ctx.close();
}
try { await run(true); await run(false); } catch (e) { check("run completed", false, String((e && e.stack) || e)); }
await browser.close();
if (server) server.close();
console.log(fails.length ? `\n${fails.length} FAILING` : "\npopup ok");
process.exit(fails.length ? 1 : 0);
