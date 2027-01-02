// Pactbound — collection, packs tab, bundles and all-language text pins (coverage burn, 2026-12-21, second pass).
//   (W) collection: craft cost, cap, save
//   (X) packs tab, tabs, bundles through the real buttons, tester unlock
//   (Y) every text function, card and screen in every language: no undefined / NaN, same values as zh
//
// Usage: node tests/shop-text.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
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

try {
  await page.goto(url, { waitUntil: "load" });

  await page.evaluate(() => { window.__saved = () => JSON.parse(localStorage.getItem(ECO_KEY)).data; window.__reset = (o) => { S = null; ES = Object.assign(ECO_defaultSave(), o || {}); ECO_save(); }; });

  // ================= (W) collection: craft =================
  const c = await page.evaluate(() => {
    const o = {}, btn = (id) => document.querySelector(`#ecoColl [data-craft="${id}"]`); __reset({ shards: 0 });
    const ids = Object.keys(CARDS), rare = ids.find((id) => CARDS[id].rarity === "rare" && !ES.col[id]), leg = ids.find((id) => CARDS[id].rarity === "legendary" && !ES.col[id]);
    ECO_open("coll"); o.cells = document.querySelectorAll("#ecoColl .collCell").length === ids.length; o.poor = document.querySelectorAll("#ecoColl [data-craft]").length;
    ES.shards = 2 * ECOCFG.craft.rare + 5; ECO_renderColl(); o.legOff = !btn(leg); btn(rare).click(); o.one = [ES.shards, ES.col[rare], __saved().shards, __saved().col[rare]]; o.msg = el("collMsg").textContent.includes(cardName(rare));
    btn(rare).click(); o.two = [ES.shards, ES.col[rare]]; ES.shards = 9999; ECO_renderColl(); o.full = !btn(rare); o.legOn = !!btn(leg); btn(leg).click(); o.leg = [ES.shards, ES.col[leg], !btn(leg)]; o.cost = [ECOCFG.craft.rare, ECOCFG.craft.legendary]; return o;
  });
  check("(W) the collection shows every card and offers no craft without 玉屑", c.cells && c.poor === 0 && c.legOff, JSON.stringify(c));
  check("(W) a craft tap takes the printed cost once, adds one copy, and is saved", c.one[0] === c.cost[0] + 5 && c.one[1] === 1 && c.one[2] === c.one[0] && c.one[3] === 1 && c.msg, JSON.stringify(c));
  check("(W) craft stops at the cap (2 copies, 1 legendary)", c.two.join() === "5,2" && c.full && c.legOn && c.leg.join() === `${9999 - c.cost[1]},1,true`, JSON.stringify(c));

  // ================= (X) packs tab, tabs, bundles =================
  const k = await page.evaluate(() => {
    const o = {}; __reset({ gold: 150 }); ES.packs.fire = 0; ES.packs.gen = 0; ECOselType = "gen"; ECO_open("packs"); o.empty = el("ecoPacks").textContent.includes(E().noPack);
    document.querySelector('#ecoPacks [data-pt="fire"]').click(); o.sel = ECOselType; el("ecoBuy").click(); o.buy = [ES.gold, ES.packs.fire, ES.packs.gen, __saved().gold, __saved().packs.fire]; el("ecoBuy").click(); o.refused = [ES.gold, ES.packs.fire];
    el("ecoOpen1").click(); o.opened = [ES.packs.fire, !!RV]; el("btnCloseEco").click(); o.closed = !el("ecoOverlay").classList.contains("on") && RV === null; o.kept = __saved().totalPacks;
    ECO_open("packs"); o.tabs = ["coll", "shop", "deck", "packs"].every((n) => { document.querySelector(`#ecoTabs [data-tab="${n}"]`).click(); return ECOtab === n && [...document.querySelectorAll("#ecoPacks,#ecoColl,#ecoShop,#ecoDeck")].filter((x) => x.classList.contains("on")).map((x) => x.id.toLowerCase()).join() === "eco" + n; });
    return o;
  });
  check("(X) packs tab: gold buys a pack of the selected type, saved; refused when short", k.empty && k.sel === "fire" && k.buy.join() === "50,1,0,50,1" && k.refused.join() === "50,1", JSON.stringify(k));
  check("(X) closing mid-reveal loses nothing: the opened pack is already saved", k.opened.join() === "0,true" && k.closed && k.kept === 1, JSON.stringify(k));
  check("(X) each tab shows its own panel only", k.tabs, JSON.stringify(k));

  const b = await page.evaluate(() => {
    const o = {}, sc = ECO_BUNDLES.starterCard; __reset(); ES.col[sc] = 2; ECO_open("shop"); const sh = ES.shards; el("buyStarter").click();
    o.dup = [ES.col[sc], ES.shards - sh, ECO_BUNDLES.starterShards + ECOCFG.disen[CARDS[sc].rarity]]; o.gone = !el("buyStarter");
    el("buyAdvanced").click(); o.choices = document.querySelectorAll("#ecoShop [data-advleg]").length === ECO_pool("legendary", null).length; o.none = !ES.bundles.advanced;
    document.querySelector("[data-advcancel]").click(); o.cancel = !document.querySelector("[data-advleg]") && !ES.bundles.advanced && !!el("buyAdvanced"); const p0 = ES.packs.gen;
    el("buyAdvanced").click(); const lb = document.querySelector("[data-advleg]"), leg = lb.dataset.advleg; lb.click(); o.adv = [ES.packs.gen - p0, ES.col[leg], __saved().bundles.advanced, !el("buyAdvanced")]; return o;
  });
  check("(X) starter bundle with its card already full: no 3rd copy, the card turns into 玉屑", b.dup[0] === 2 && b.dup[1] === b.dup[2] && b.gone, JSON.stringify(b));
  check("(X) advanced bundle: choosing and cancelling grants nothing; picking a legendary grants once", b.choices && b.none && b.cancel && b.adv.join() === "10,1,true,true", JSON.stringify(b));

  const tu = await page.evaluate(() => {
    const o = {}; localStorage.removeItem(TU_KEY); __reset(); ECO_open("shop"); const before = JSON.stringify(ES), lab = () => el("buyStarter").textContent;
    o.demo = lab() === E().buyDemo("0.99"); el("tuCode").value = "nope"; el("tuCode").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); o.bad = !TU_unlocked() && el("tuMsg").textContent === E().redeemBad;
    localStorage.setItem(TU_KEY, "1"); ECO_render(); o.on = lab() === E().testBuy("0.99") && !el("tuCode"); el("tuClear").click(); o.off = !TU_unlocked() && lab() === E().buyDemo("0.99") && !!el("tuCode") && !el("tuMsg"); o.same = JSON.stringify(ES) === before; return o;
  });
  check("(X) tester unlock only changes button labels, clears again, and never touches the save", tu.demo && tu.bad && tu.on && tu.off && tu.same, JSON.stringify(tu));

  // ================= (Y) every text function, in every language =================
  const tx = await page.evaluate(() => {
    const bad = [], prev = LANG, junk = /undefined|NaN|null|\[object|\{[a-z]\}/; let n = 0;
    S = null; ES = ECO_defaultSave();
    // zh is the reference: a value zh prints must be printed by every other language too
    const scan = (name, tbl) => { for (const key of Object.keys(tbl.zh)) { if (typeof tbl.zh[key] !== "function") continue; const src = tbl.zh[key]; if (/^function\((c|o)\)/.test(src.toString())) continue;
      const args = Array.from({ length: src.length }, (_, i) => `<<${i}>>`), used = (s) => args.filter((a) => s.includes(a)).join(); const ref = used(String(src(...args)));
      for (const l of Object.keys(tbl)) { n++; let out; try { out = String(tbl[l][key](...args)); } catch (e) { bad.push(`${name}.${l}.${key}: ${e}`); continue; } if (junk.test(out)) bad.push(`${name}.${l}.${key}: ${out}`); if (used(out) !== ref) bad.push(`${name}.${l}.${key}: prints ${used(out)}, zh prints ${ref}`); } } };
    scan("STR", STR); scan("ECO_STR", ECO_STR);
    const pills = (id) => { const d = document.createElement("div"); d.innerHTML = cardFace(id, CARDS[id]); return [...d.querySelectorAll(".pill")].map((x) => x.textContent).sort().join("|"); };
    for (const id of Object.keys(CARDS)) { LANG = "zh"; const ref = pills(id); for (const l of Object.keys(STR)) { LANG = l; n++; const h = cardHTML(id); if (junk.test(h)) bad.push(`card ${l} ${id}: ${h}`); if (pills(id) !== ref) bad.push(`card ${l} ${id}: ${pills(id)} vs zh ${ref}`); } }
    // whole screens
    for (const l of Object.keys(STR)) { setLang(l); for (const t of ["packs", "coll", "shop", "deck"]) { n++; ECO_open(t); const x = el("ecoOverlay").innerText; if (junk.test(x)) bad.push(`screen ${l} ${t}: ${x.match(junk)}`); } el("btnCloseEco").click(); newRun(); for (const o of [() => {}, () => loseRun(1), () => { S.over = false; loseRun(2, 5); }, () => { S.over = false; loseRun(3); }, () => endRun(true)]) { n++; o(); const x = document.body.innerText; if (junk.test(x)) bad.push(`run ${l}: ${x.match(junk)}`); } }
    setLang(prev); return { n, bad };
  });
  check("(Y) every text function, card and screen renders in every language with the same values as zh", tx.bad.length === 0 && tx.n > 300, `${tx.n} rendered; ${tx.bad.slice(0, 8).join(" ;; ")}`);

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

if (findings.length) console.log(`\nfindings (reported, not failing):\n- ${findings.join("\n- ")}`);
console.log(fails.length ? `\nshop-text FAILED (${fails.length}): ${fails.join("; ")}` : "\nshop-text ok");
process.exit(fails.length ? 1 : 0);
