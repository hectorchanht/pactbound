// Pactbound — what the player is told, and the buttons no suite pressed (coverage gap pass, 2026-12-29).
// tests/coverage.mjs showed this code never ran in any suite. Break it and the rules still pass while the player is misled:
//   (O) the keeper's next move, in all 3 difficulties: the number on the sign is what the move then does; break, foxfire
//       and the burn that follows each show their own sign and sentence
//   (P) the attack bar: cancel spends nothing and a later confirm does nothing; a beast that is gone cannot attack
//   (Q) reading: Escape closes one sheet at a time, a press beside the open hand folds it, the end screen's reason opens,
//       a keeper beast and a shop card open their words, a hidden beast wears its sign
//   (R) shop taps: ten-pull (short and paid), a full legendary from the bundle turns into 玉屑, the redeem button
//   (S) analytics when the browser refuses sendBeacon: same events by fetch, once, none after opt-out; real Error scrubbed
// Findings print as "BUG?" and do not fail.
//
// Usage: node tests/player-told.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
import { suite } from "./lib/harness.mjs";

const { open, check, finding, run } = await suite("player-told");
const j = JSON.stringify;

await run(async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => {
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.still = async () => { while (animLock || resolving) await wait(20); };
    window.fresh = (duel, intentIdx = 0, diff = "normal") => {
      DIFF = diff; newRun(); S.over = false; startDuel(duel);
      Object.assign(S, { hand: [], energy: 99, pBeasts: [], eBeasts: [], eBlk: 0, pBlk: 0, pBurn: 0, pHp: 500, intentIdx, lastElem: null, shengChain: 0, eLastElem: null, eShengChain: 0, dmgCapLeft: null });
      renderAll("");
    };
    window.put = (side, id, o) => {
      const c = CARDS[id], b = { id, atk: c.atk, hp: c.hp, maxHp: c.hp, bornTurn: S.turn - 1, actTurn: -1, actCount: 0, actedTurn: -1, bc: c.bc || null, dr: c.dr || null };
      for (const k of ["taunt", "rush", "charge", "jade", "leech", "poison", "reborn", "windfury", "stealth"]) b[k] = !!c[k];
      Object.assign(b, o); (side === "player" ? S.pBeasts : S.eBeasts).push(b); renderAll(""); return b;
    };
    window.wears = (n, sign, size) => { const d = document.createElement("div"); d.innerHTML = G(sign, size); return d.innerHTML.length > 0 && n.innerHTML.includes(d.innerHTML); };
    window.nums = (id) => [...el(id).querySelectorAll(".num")].map((n) => parseInt(n.textContent, 10));
  });

  // ================= (O) the sign says what the move does =================
  const moves = await page.evaluate(async () => {
    const out = [];
    for (const diff of DIFF_ORDER) for (const duel of [0, 1, 2]) for (let i = 0; i < ENEMIES[duel].pattern.length; i++) {
      fresh(duel, i, diff);
      const k = intent().k, burn = !!intent().burn, shown = nums("intentBox"), r = { diff, duel, i, k, burn, shown };
      endTurn(); await still();
      r.lost = 500 - S.pHp; r.blk = S.eBlk; r.board = S.eBeasts.map((b) => [b.atk, b.hp]).flat(); r.bc = r.board.length && S.eBeasts[0].bc ? S.eBeasts[0].bc.v : 0;
      out.push(r);
    }
    return out;
  });
  const wrong = moves.filter((m) => m.k === "sum" ? !(j(m.shown) === j(m.board) && m.lost === m.bc) : m.k === "grd" ? !(m.shown.length === 1 && m.shown[0] === m.blk && m.lost === 0)
    : !(m.shown.length === (m.burn ? 2 : 1) && m.shown.reduce((a, b) => a + b, 0) === m.lost));
  check(`(O) every keeper move in every difficulty does the number its sign shows (${moves.length} moves)`, moves.length === 48 && new Set(moves.map((m) => m.k)).size === 5 && moves.some((m) => m.burn) && !wrong.length, j(wrong));

  const told = await page.evaluate(async () => {
    const o = {}, label = () => el("intentBox").getAttribute("aria-label"), t = T();
    const at = (k, burn) => ENEMIES[2].pattern.findIndex((p) => p.k === k && !!p.burn === burn);
    fresh(2, at("brk", false)); put("player", "stone_beast");
    o.brk = { sign: wears(el("intentBox"), "crit", 22), atk: el("intentBox").classList.contains("atk"), words: label().includes(plain(t.intentPierce)) && el("intentText").textContent.includes(plain(t.intentPierce)), shield: wears(el("intentBox"), "aegis", 18) };
    S.intentIdx = at("sp", false); renderAll(""); o.sp = { shield: wears(el("intentBox"), "aegis", 18), words: label().includes(plain(rep(t.intentBlocked, cardName("stone_beast")))) };
    fresh(2, at("sp", true)); o.fox = { sign: wears(el("intentBox"), "elem-fire", 18), words: label().includes(plain(t.iFox(intent().v, intent().burn))) };
    S.pBurn = 3; renderAll(""); o.burning = { mark: nums("pHp").join(), words: el("statText").textContent.includes(plain(rep(t.foxTick, 3))) };
    S.pBurn = 0; renderAll(""); o.after = { mark: nums("pHp").length, words: el("statText").textContent === t.noStatus };
    return o;
  });
  check("(O) break: its own sign, says it goes past a 鎮守, shows no shield", told.brk.sign && told.brk.atk && told.brk.words && !told.brk.shield, j(told.brk));
  check("(O) any other hit into your 鎮守 shows the shield and names the beast", told.sp.shield && told.sp.words, j(told.sp));
  check("(O) foxfire: the flame sign and both numbers in words", told.fox.sign && told.fox.words, j(told.fox));
  check("(O) while you burn, your 🩸 carries the number and the sheet says it; both go away after", told.burning.mark.endsWith(",3") && told.burning.words && told.after.mark === 1 && told.after.words, j([told.burning, told.after]));

  // ================= (P) the attack bar =================
  const pick = async () => { await page.click("#spriteBox .playerRow .beast"); await page.click("#eFighter"); };
  await page.evaluate(() => { fresh(1, 2); put("player", "oni_beast"); });
  await pick();
  const asked = await page.evaluate(() => ({ on: el("atkBar").classList.contains("on"), hp: S.eHp }));
  await page.click("#btnAtkNo");
  const no = await page.evaluate(async () => { const on = el("atkBar").classList.contains("on"); el("btnAtkYes").click(); await wait(600); return { on, hp: S.eHp, used: attacksUsed(S.pBeasts[0]) }; });
  check("(P) cancel closes the bar and spends nothing; a confirm after it does nothing", asked.on && !no.on && no.hp === asked.hp && no.used === 0, j([asked, no]));
  if (!(await page.evaluate(() => selBeast >= 0))) await page.click("#spriteBox .playerRow .beast");
  await page.click("#eFighter"); await page.click("#btnAtkYes");
  const yes = await page.evaluate(async () => { await wait(600); return { hp: S.eHp, used: attacksUsed(S.pBeasts[0]) }; });
  check("(P) the same beast can still attack after a cancel", yes.hp === asked.hp - 4 && yes.used === 1, j([asked, yes]));
  const gone = await page.evaluate(async () => {
    fresh(1, 2); put("player", "oni_beast"); selectBeast(0); previewAttack({ kind: "keeper" }); const hp = S.eHp; S.pBeasts = []; executeAttack(); await wait(600);
    return { same: S.eHp === hp, on: el("atkBar").classList.contains("on"), busy: animLock || resolving };
  });
  check("(P) a beast that left the board before the confirm does not attack, and the game is not stuck", gone.same && !gone.on && !gone.busy, j(gone));

  // ================= (Q) reading =================
  await page.evaluate(() => { fresh(1, 2); put("enemy", "neko_beast"); });
  await page.click("#spriteBox .beast[data-side=enemy]");
  const foeCard = await page.evaluate(() => ({ on: el("cardOverlay").classList.contains("on"), named: el("cardOverlay").textContent.includes(cardName("neko_beast")), hp: S.eBeasts[0].hp }));
  check("(Q) a tap on a keeper beast with none of yours chosen opens its card", foeCard.on && foeCard.named && foeCard.hp === 2, j(foeCard));
  await page.evaluate(() => { openSheet("foeOverlay"); openSheet("deckOverlay"); openInfo("x", "y"); });
  const steps = [];
  for (let i = 0; i < 5; i++) { steps.push(await page.evaluate(() => ["cardOverlay", "infoOverlay", "foeOverlay", "deckOverlay"].filter((id) => el(id).classList.contains("on")).length)); await page.keyboard.press("Escape"); }
  check("(Q) Escape closes the open sheets one at a time, then does nothing", steps.join() === "4,3,2,1,0", steps.join());
  const shopEsc = await page.evaluate(() => { ECO_open("shop"); return el("ecoOverlay").classList.contains("on"); });
  await page.keyboard.press("Escape");
  finding("Escape closes every sheet except the shop / packs / collection / deck one (ecoOverlay is not in the keydown list)", shopEsc && await page.evaluate(() => el("ecoOverlay").classList.contains("on")), "still open after Escape");
  await page.evaluate(() => el("btnCloseEco").click());

  await page.evaluate(() => { fresh(1, 2); S.hand = ["oni_claw", "kappa_shot"]; renderAll(""); expandHand(0); });
  const unfolded = await page.evaluate(() => handOpen); await page.mouse.click(160, 60);
  const folded = await page.evaluate(() => ({ open: handOpen, cards: S.hand.length, energy: S.energy, shade: el("handBackdrop").classList.contains("on") }));
  check("(Q) a press beside the open hand folds it and plays nothing", unfolded && !folded.open && folded.cards === 2 && folded.energy === 99 && !folded.shade, j([unfolded, folded]));

  const hidden = await page.evaluate(() => {
    const look = () => { const n = document.querySelector("#spriteBox .playerRow .beast"); return [wears(n, "fog", 14), (n.getAttribute("aria-label") || "").includes(plain(T().stealthTag))]; };
    fresh(1, 2); const b = put("player", "kappa_beast", { stealth: true, bornTurn: S.turn }); // not the 隱跡 card: its name holds the word
    const on = look(); b.revealed = true; renderAll(""); return { on, off: look() };
  });
  check("(Q) a hidden beast wears the fog sign and says so; both go once it is revealed", j(hidden) === '{"on":[true,true],"off":[false,false]}', j(hidden));

  await page.evaluate(() => { fresh(1, 0); loseRun(1); });
  const why = [];
  for (let i = 0; i < 3; i++) { why.push(await page.evaluate(() => [!el("endText").hidden && el("endText").textContent.length > 0, el("btnEndInfo").getAttribute("aria-expanded")])); await page.click("#btnEndInfo"); }
  check("(Q) the end screen's reason opens and closes on its button", j(why) === '[[false,"false"],[true,"true"],[false,"false"]]', j(why));

  // ================= (R) shop taps =================
  await page.evaluate(() => { S = null; show("scr-start"); ES = ECO_defaultSave(); ES.packs.gen = 9; ES.gild.oni_claw = 1; ECO_save(); window.saved = () => JSON.parse(localStorage.getItem(ECO_KEY)); ECOselType = "gen"; ECO_open("packs"); });
  const cards = () => page.evaluate(() => { const s = saved(); return { packs: s.packs.gen, total: s.totalPacks, reveal: RV ? RV.packs.length : 0, got: RV ? RV.packs.reduce((n, p) => n + p.cards.length, 0) : 0 }; });
  await page.click("#ecoOpen10"); const nine = await cards();
  await page.evaluate(() => { ES.packs.gen = 11; ECO_save(); }); await page.click("#ecoOpen10"); const ten = await cards();
  check("(R) ten-pull with 9 packs opens nothing", j(nine) === '{"packs":9,"total":0,"reveal":0,"got":0}', j(nine));
  check("(R) ten-pull takes 10 packs, gives 50 cards, and is saved at once", j(ten) === '{"packs":1,"total":10,"reveal":10,"got":50}', j(ten));

  await page.evaluate(() => { RV = null; ECO_open("coll"); });
  await page.click('#ecoColl [data-see="oni_claw"]');
  const seen = await page.evaluate(() => { const o = [el("cardOverlay").classList.contains("on") && el("cardOverlay").textContent.includes(cardName("oni_claw")), !!document.querySelector('[data-see="oni_claw"]').closest(".collCell").querySelector(".gild")]; el("cardOverlay").classList.remove("on"); return o; });
  check("(R) a collection card opens its words; a gilded one wears the sun sign", seen[0] && seen[1], j(seen));

  const full = await page.evaluate(() => {
    ES = ECO_defaultSave(); const leg = ECO_pool("legendary", null)[0]; ES.col[leg] = 1; ECO_save(); ECO_open("shop"); el("buyAdvanced").click(); document.querySelector(`[data-advleg="${leg}"]`).click();
    const s = saved(); return { copies: s.col[leg], shards: s.shards === ECOCFG.disen.legendary, packs: s.packs.gen - 3, once: s.bundles.advanced, said: el("ecoShop").textContent.includes(plain(E().cardDupNote(ECOCFG.disen.legendary))) };
  });
  check("(R) the bundle's legendary, already owned: no 2nd copy, 玉屑 instead, and the player is told", full.copies === 1 && full.shards && full.packs === 10 && full.once && full.said, j(full));

  // the code is read from the page, so this public repo does not print it a second time
  const code = await page.evaluate(() => { localStorage.removeItem(TU_KEY); MORE.redeem = true; ECO_render(); return (TU_applyCode.toString().match(/v==="([^"]+)"/) || [])[1]; });
  const redeem = async (v) => { await page.fill("#tuCode", v); await page.click("#tuApply"); return page.evaluate(() => ({ on: TU_unlocked(), said: el("tuMsg").textContent === (TU_ok ? E().redeemOk : E().redeemBad), ok: TU_ok })); };
  const bad = await redeem("nope"), good = await redeem(` ${String(code).toLowerCase()} `);
  check("(R) the redeem button: a wrong code is refused, the right one works in any case and with spaces, and says so", !!code && !bad.on && !bad.ok && bad.said && good.on && good.ok && good.said, j([bad, good]));

  const five = await page.evaluate(() => {
    const got = [], real = DA.track; DA.track = (e, p) => { got.push(p && p.milestone_id); return real(e, p); }; localStorage.removeItem("pactbound-an-ms-v1");
    ES = ECO_defaultSave(); ES.wins = 3; const n = () => got.filter((x) => x === "duel_5_win").length, o = []; for (let i = 0; i < 3; i++) { fresh(1, 0); winDuel(); o.push(n()); } DA.track = real; return o;
  });
  check("(R) the 5th win is recorded once, not the 4th or 6th", five.join() === "0,1,1", five.join());
  await ctx.close();

  // ================= (S) analytics without sendBeacon =================
  for (const how of ["missing", "refuses", "throws"]) {
    const v = await open({ arg: how, init: (how) => {
      window.__posts = [];
      Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: how === "missing" ? undefined : () => { if (how === "throws") throw new Error("blocked"); return false; } });
      window.fetch = (u, o) => { window.__posts.push({ u: String(u), body: JSON.parse(o.body), keep: o.keepalive }); return Promise.reject(new Error("offline")); };
    } });
    const s = await v.page.evaluate(async () => {
      const all = () => window.__posts.flatMap((p) => p.body.batch); DA.track("probe", { ok: 1 }); DA.flush(); DA.flush();
      const o = { n: all().filter((e) => e.event === "probe").length, start: all().filter((e) => e.event === "session_start").length, keep: window.__posts.every((p) => p.keep && /\/batch\/$/.test(p.u)), ip: all().every((e) => e.properties.$ip === "0.0.0.0") };
      const err = new TypeError('no "my note" for joe@mail.com 1234567'); window.dispatchEvent(new ErrorEvent("error", { message: "Uncaught x", error: err, filename: "https://cdn.test/lib.js?key=abc", lineno: 3 })); window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise: Promise.resolve(), reason: err }));
      o.err = all().filter((e) => e.event === "error").map((e) => [e.properties.message, e.properties.source]);
      el("anOptToggle").click(); const n = window.__posts.length; DA.track("later"); newRun(); DA.flush(); o.after = window.__posts.length - n; o.last = all().at(-1).event;
      await new Promise((r) => setTimeout(r, 50)); return o;
    });
    check(`(S) sendBeacon ${how}: each event goes out once by fetch with the same guardrails, none after opt-out`, s.n === 1 && s.start === 1 && s.keep && s.ip && s.after === 0 && s.last === "analytics_optout", j(s));
    if (how === "missing") check("(S) a real Error is scrubbed like plain text, and another site's file loses its query", j(s.err) === j([['TypeError: no "..." for [email] #', "https://cdn.test/lib.js"], ['TypeError: no "..." for [email] #', ""]]), j(s.err));
    await v.ctx.close();
  }
});
