// Pactbound — analytics pins (coverage burn, 2026-12-21).
// The inlined Dawn Analytics module (v1.5.0) and the game's own event hooks had no test. A break here is silent: the game
// plays on while opted-out players are tracked, error messages carry personal text, or events stop arriving.
//   (L) consent: opt-out stops everything, survives a reload, Do Not Track = nothing sent or stored, the ⚙ toggle drives it
//   (M) privacy: no IP / geo / profile, $-props refused, error text scrubbed, one report per error, 5 per page
//   (N) game events: one run_start + one run_end per duel, quit only mid-duel, milestones once per save, shop + language events
// Nothing leaves the machine: sendBeacon is replaced before the page loads and the PostHog host is blocked.
//
// Usage: node tests/analytics.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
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

const browser = await chromium.launch();
const errors = [];
const HOUR = 3600e3;
// a fresh visitor: own storage, every beacon captured in window.__sent instead of sent
async function visitor({ dnt = false, storage = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await ctx.addInitScript(({ dnt, storage }) => {
    if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); for (const k in storage) localStorage.setItem(k, storage[k]); }
    if (dnt) Object.defineProperty(navigator, "doNotTrack", { value: "1" });
    window.__blobs = [];
    navigator.sendBeacon = (url, blob) => { window.__blobs.push({ url, blob }); return true; };
    window.__sent = async () => { DA.flush(); const out = []; for (const b of window.__blobs) { const j = JSON.parse(await b.blob.text()); j.batch.forEach((e) => out.push({ ...e, url: b.url })); } return out; };
    window.__names = async () => (await window.__sent()).map((e) => e.event);
  }, { dnt, storage });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!/__probe/.test(String(e))) errors.push(String(e)); });
  await page.goto(url, { waitUntil: "load" });
  return { ctx, page };
}

try {
  // ================= (L) consent =================
  {
    const { ctx, page } = await visitor();
    const first = await page.evaluate(async () => ({ sent: await __sent(), anon: localStorage.getItem("dawn-anon-id"), on: el("anOptToggle").checked }));
    const s0 = first.sent[0];
    check("(L) first visit: one session_start under the stored anonymous id, not returning",
      first.sent.filter((e) => e.event === "session_start").length === 1 && s0.event === "session_start" && !!first.anon && s0.distinct_id === first.anon && s0.properties.is_returning === false && first.on, JSON.stringify(s0));
    check("(M) every event carries the guardrails: no real IP, no geo, no person profile",
      first.sent.every((e) => e.properties.$ip === "0.0.0.0" && e.properties.$geoip_disable === true && e.properties.$process_person_profile === false && e.properties.game === "pactbound"));

    const reset = await page.evaluate(async () => { const old = DA._state.anonId; DA.track("before_reset"); const id = DA.resetId(); DA.track("after_reset"); const s = await __sent(); return { old, id, stored: localStorage.getItem("dawn-anon-id"), before: s.find((e) => e.event === "before_reset").distinct_id, after: s.find((e) => e.event === "after_reset").distinct_id }; });
    check("(L) resetId: pending events go out under the old id, later ones under a new stored id",
      reset.id !== reset.old && reset.stored === reset.id && reset.before === reset.old && reset.after === reset.id, JSON.stringify(reset));

    const off = await page.evaluate(async () => {
      el("anOptToggle").click(); await __sent(); const n = window.__blobs.length, names = await __names();
      DA.track("milestone", {}); newRun(); window.dispatchEvent(new Event("pagehide")); DA.flush();
      return { last: names[names.length - 1], extra: window.__blobs.length - n, queued: DA._state.queue.length, flag: localStorage.getItem("dawn-analytics-off"), anon: localStorage.getItem("dawn-anon-id"), reset: DA.resetId() };
    });
    check("(L) switching the ⚙ toggle off: analytics_optout is the last event, then nothing (not even on leaving); the id is deleted",
      off.last === "analytics_optout" && off.extra === 0 && off.queued === 0 && off.flag === "1" && off.anon === null && off.reset === "", JSON.stringify(off));

    await page.reload({ waitUntil: "load" });
    const kept = await page.evaluate(async () => { newRun(); DA.track("x"); return { sent: (await __sent()).length, on: el("anOptToggle").checked, anon: localStorage.getItem("dawn-anon-id") }; });
    check("(L) opt-out survives a reload: nothing sent, no new id, toggle shows off", kept.sent === 0 && kept.on === false && kept.anon === null, JSON.stringify(kept));

    await page.evaluate(() => el("anOptToggle").click());
    await page.reload({ waitUntil: "load" });
    const back = await page.evaluate(async () => ({ names: await __names(), on: el("anOptToggle").checked }));
    check("(L) opting back in works from the next load", back.names.includes("session_start") && back.on, JSON.stringify(back));
    await ctx.close();
  }
  {
    const { ctx, page } = await visitor({ dnt: true });
    const d = await page.evaluate(async () => { newRun(); return { sent: (await __sent()).length, anon: localStorage.getItem("dawn-anon-id"), last: localStorage.getItem("dawn-last-visit") }; });
    check("(L) Do Not Track: nothing sent, no id or visit time stored", d.sent === 0 && d.anon === null && d.last === null, JSON.stringify(d));
    await ctx.close();
  }
  {
    const { ctx, page } = await visitor({ storage: { "dawn-anon-id": "old-id", "dawn-last-visit": String(Date.now() - 49 * HOUR) } });
    const r = await page.evaluate(() => __sent());
    const rv = r.find((e) => e.event === "return_visit");
    check("(L) a returning visitor keeps the id and reports whole days since the last visit",
      !!rv && rv.distinct_id === "old-id" && rv.properties.days_since_last === 2 && rv.properties.is_returning === true, JSON.stringify(rv));
    await ctx.close();
  }

  // ================= (M) privacy =================
  {
    const { ctx, page } = await visitor();
    const p = await page.evaluate(async () => { DA.track("props", { ok: 1, $ip: "1.2.3.4", $set: { email: "a@b.co" }, $process_person_profile: true }); return (await __sent()).find((e) => e.event === "props").properties; });
    check("(M) callers cannot set $-properties", p.ok === 1 && p.$ip === "0.0.0.0" && !("$set" in p) && p.$process_person_profile === false, JSON.stringify(p));

    const err = await page.evaluate(async () => {
      const fire = (m, line) => window.dispatchEvent(new ErrorEvent("error", { message: m, filename: location.origin + "/game.js?token=abc#k", lineno: line, colno: 2 }));
      const text = 'Uncaught bad "my secret note" from joe@mail.com id 1234567 at https://x.test/p?key=zzz';
      fire(text, 1); fire(text, 1);
      window.dispatchEvent(new Event("error"));
      window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise: Promise.resolve(), reason: { password: "hunter2" } }));
      fire("L" + "o".repeat(400) + "ng", 2);
      for (let i = 0; i < 6; i++) fire("other " + i, 10 + i);
      return (await __sent()).filter((e) => e.event === "error").map((e) => e.properties);
    });
    const e0 = err[0] || {};
    check("(M) error text is scrubbed: quoted text, e-mail, long numbers, URL query",
      e0.message === 'bad "..." from [email] id # at https://x.test/p' && e0.source === "/game.js", JSON.stringify({ m: e0.message, s: e0.source }));
    check("(M) the same error is reported once; a resource error is not reported", err.filter((e) => e.line === 1).length === 1 && err[1] && err[1].error_kind === "rejection", JSON.stringify(err.map((e) => e.message.slice(0, 30))));
    check("(M) a rejection with an object never leaks its content", err[1].message === "non-error rejection", err[1].message);
    check("(M) error text is cut at 200 characters", err[2].message.length === 200, String(err[2].message.length));
    check("(M) at most 5 errors per page load", err.length === 5, String(err.length));
    await ctx.close();
  }

  // ================= (N) game events =================
  {
    const { ctx, page } = await visitor();
    const win = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      DIFF = "normal"; newRun(); S.eHp = 0; winDuel(); winDuel(); await wait(1000);
      const s = await __sent(); const n = (e) => s.filter((x) => x.event === e);
      return { starts: n("run_start").length, ends: n("run_end").map((e) => e.properties), ms: n("milestone").map((e) => e.properties.milestone_id), skip: n("tutorial_skip").length };
    });
    check("(N) a won duel: one run_start, one run_end(win) with a coarse duration", win.starts === 1 && win.ends.length === 1 && win.ends[0].result === "win" && win.ends[0].duration_s === "<60", JSON.stringify(win));
    check("(N) winning duel 1 without the tutorial: tutorial_skip + the tutorial_duel_win milestone", win.skip === 1 && win.ms.includes("tutorial_duel_win"), JSON.stringify(win.ms));

    // clocks moved back in the module instead of waiting: the page has been open 20 min, duel 2 takes seconds
    const dur = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      DA._state.startedAt = Date.now() - 20 * 60e3; nextDuel(); S.eHp = 0; winDuel(); await wait(1000);
      const s = await __sent(); const ends = s.filter((e) => e.event === "run_end");
      return { starts: s.filter((e) => e.event === "run_start").length, ends: ends.length, second: ends[1].properties.duration_s };
    });
    check("(N) every duel has its own run_start, so run_end times that duel and not the whole visit",
      dur.starts === 2 && dur.ends === 2 && dur.second === "<60", JSON.stringify(dur));

    const lose = await page.evaluate(async () => {
      const out = [];
      for (const d of [0, 1, 2]) { newRun(); S.over = false; startDuel(d); const n = (await __sent()).length; loseRun(1); loseRun(1); out.push((await __sent()).slice(n).filter((e) => /run_end|fail_point/.test(e.event)).map((e) => e.properties.result || e.properties.fail_context)); }
      return out;
    });
    check("(N) a loss: one run_end(lose) + where it happened, never doubled",
      JSON.stringify(lose) === JSON.stringify([["lose", "tutorial_duel"], ["lose", "duel_early"], ["lose", "duel_late"]]), JSON.stringify(lose));

    const again = await page.evaluate(async () => { const n = (await __sent()).length; AN_ms("tutorial_duel_win"); return (await __sent()).length - n; });
    check("(N) a milestone is sent once per save", again === 0, String(again));

    const shop = await page.evaluate(async () => {
      const take = async (f) => { const n = (await __sent()).length; f(); return (await __sent()).slice(n).map((e) => e.event + ":" + (e.properties.screen || e.properties.to_lang || e.properties.sku_class || "")); };
      return { view: await take(() => AN_ecoScreen("shop")), exit: await take(() => AN_shopLeave()), twice: await take(() => AN_shopLeave()),
        bought: await take(() => { AN_ecoScreen("shop"); AN_packIntent("gen"); AN_shopLeave(); }), lang: await take(() => { setLang("en"); setLang("en"); setLang("zh"); }) };
    });
    check("(N) shop: view, one shop_exit when leaving without intent, none after a pack tap",
      shop.view.join() === "screen_view:shop,shop_view:" && shop.exit.join() === "shop_exit:" && shop.twice.length === 0 && !shop.bought.some((x) => x.startsWith("shop_exit")) && shop.bought.includes("pack_intent:gen"), JSON.stringify(shop));
    check("(N) lang_change only on a real change; zh is sent as zh-Hant", shop.lang.join() === "lang_change:en,lang_change:zh-Hant", shop.lang.join());
    await ctx.close();
  }
  for (const mid of [true, false]) {
    const { ctx, page } = await visitor();
    const q = await page.evaluate(async (mid) => { newRun(); if (!mid) loseRun(1); await __sent(); const n = (await __sent()).length; window.dispatchEvent(new Event("pagehide")); return (await __sent()).slice(n).map((e) => e.event + ":" + (e.properties.result || "") + ":" + e.properties.duration_s); }, mid);
    const want = mid ? "run_end:quit:<60,session_end::<60" : "session_end::<60";
    check(mid ? "(N) leaving mid-duel sends run_end(quit), then session_end" : "(N) leaving after the run ended sends session_end only", q.join() === want, q.join());
    await ctx.close();
  }

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("suite ran to the end", false, String(e && e.stack || e));
} finally {
  await browser.close();
  if (server) server.close();
}

console.log(fails.length ? `\nanalytics FAILED (${fails.length}): ${fails.join("; ")}` : "\nanalytics ok");
process.exit(fails.length ? 1 : 0);
