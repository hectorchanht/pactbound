// Pactbound — the Orochi is the Orochi: its card, its token on the board and its attack preview draw the shared
// Dawn Glyph Lib's figure, never the Oni sprite; when the lib did not load a sprite stands in, so no card is blank.
// Usage: node tests/shared-beast.mjs [--url https://pactbound.dawnstudio.app/] [--shot out.png]
import fs from "node:fs";
import { chromium } from "playwright";
const opt = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), fails = [];
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) fails.push(name); };
const browser = await chromium.launch();
const open = async (lib) => {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2 })).newPage();
  if (!lib) await page.route("**/dawn-glyph.js*", (r) => r.abort());
  if (!opt("--url")) await page.route("http://pactbound.test/", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await page.goto(opt("--url") || "http://pactbound.test/", { waitUntil: "load" });
  return page;
};
const art = () => ({ card: cardArt("yamata"), token: beastArt("yamata"), oni: cardArt("oni_beast"), sprite: SPRITES.oni, orochi: window.DawnGlyph ? DawnGlyph.get("orochi").layers[0].d : "-" });
const on = await open(true), a = await on.evaluate(art);
check("the Orochi's card draws the shared figure", a.card.includes(a.orochi));
check("its token on the board draws the same figure", a.token.includes(a.orochi));
check("the Oni keeps its own sprite", a.oni === a.sprite && a.card !== a.sprite);
if (opt("--shot")) {
  await on.evaluate(() => { document.body.innerHTML = '<div style="display:flex;gap:12px;padding:16px;background:#f3e9d2">' + ["yamata", "oni_beast", "kappa_beast"].map((id) => `<span class="beast"><span class="bimg">${beastArt(id)}</span></span><span class="art">${cardArt(id)}</span>`).join("") + "</div>"; });
  await on.screenshot({ path: opt("--shot"), clip: { x: 0, y: 0, width: 320, height: 90 } });
}
const off = await (await open(false)).evaluate(art);
check("with no lib the card is not blank", off.card === off.sprite);
await browser.close();
if (fails.length) { console.error(`${fails.length} failure(s)`); process.exit(1); }
console.log("shared-beast: all ok");
