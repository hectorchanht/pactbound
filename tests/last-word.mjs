// Pactbound — the last hit and the words after an exchange (coverage gap pass, 2026-12-29: gaps G6 to G9).
// The rules here were tested or simple; what no suite ran was the moment they meet: a duel that ends off the usual path,
// and the sentence or sign that tells the player why a number is not the one they expected.
//   (A) a 戰吼 that lands the last hit wins the duel; one that the turn's cap cuts says how much was lost
//   (B) your attack into 玉甲 / 返生, and theirs in the hit back: the log says so, and never prints a hit that did not land
//   (C) end turn with the hand open; a 相生 burst that wins while the keeper's turn is already on its way
//   (D) packs: the ten-pull promise is told, a reveal survives a change of tab, a gilded card wears its sign
//
// Usage: node tests/last-word.mjs [--file other.html | --url https://pactbound.dawnstudio.app/]
import { suite } from "./lib/harness.mjs";

const { open, check, run } = await suite("last-word");
const j = JSON.stringify;

await run(async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => {
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.fresh = (duel = 1) => {
      DIFF = "normal"; newRun(); startDuel(duel);
      Object.assign(S, { hand: [], energy: 99, pBeasts: [], eBeasts: [], eBlk: 0, pBlk: 0, pBurn: 0, pHp: 30, intentIdx: 0, lastElem: null, shengChain: 0, eLastElem: null, eShengChain: 0, dmgCapLeft: null });
      renderAll("");
    };
    window.put = (side, id, o) => {
      const c = CARDS[id], b = { id, atk: c.atk, hp: c.hp, maxHp: c.hp, bornTurn: S.turn - 1, actTurn: -1, actCount: 0, actedTurn: -1, bc: c.bc || null, dr: c.dr || null };
      for (const k of ["taunt", "rush", "charge", "jade", "leech", "poison", "reborn", "windfury", "stealth"]) b[k] = !!c[k];
      Object.assign(b, o); (side === "player" ? S.pBeasts : S.eBeasts).push(b); renderAll(""); return b;
    };
    window.log = () => el("log").textContent;
    window.told = (...html) => html.every((h) => log().includes(plain(h)));
    window.play = async (id) => { S.hand.push(id); playCard(id); await wait(320); };
    // through the real taps: your beast, their beast, confirm
    window.hit = async () => {
      document.querySelector("#spriteBox .playerRow .beast").click(); document.querySelector("#spriteBox .enemyRow .beast").click();
      el("btnAtkYes").click(); await wait(620);
    };
  });

  // ================= (A) 戰吼 =================
  const cry = await page.evaluate(async () => {
    const o = {}, v = CARDS.oni_beast.bc.v;
    fresh(); S.eHp = v; await play("oni_beast"); o.last = { eHp: S.eHp, over: S.over, busy: resolving }; await wait(1100); o.last.reward = el("scr-reward").classList.contains("on");
    fresh(); S.dmgCapLeft = 1; const hp = S.eHp; await play("oni_beast"); o.cut = { lost: hp - S.eHp, says: told(rep(T().truncNote, v - 1)), over: S.over };
    fresh(); await play("oni_beast"); o.whole = { lost: 30 - S.eHp, says: told(rep(T().truncNote, v - 1)) };
    return { v, ...o };
  });
  check("(A) a 戰吼 that takes the keeper's last 🩸 wins the duel and opens the reward", cry.v === 2 && cry.last.eHp <= 0 && cry.last.over && !cry.last.busy && cry.last.reward, j(cry));
  check("(A) a 戰吼 past the turn's cap is cut to it, and the log says by how much", cry.cut.lost === 1 && cry.cut.says && !cry.cut.over, j(cry.cut));
  check("(A) a whole 戰吼 claims no cut", cry.whole.lost === 2 && !cry.whole.says, j(cry.whole));

  // ================= (B) words after an exchange =================
  const talk = await page.evaluate(async () => {
    const o = {}, t = T(), armour = t.jadeTag + "!", back = t.rebornWord, n = (id) => cardName(id);
    fresh(); let mine = put("player", "kappa_beast", { atk: 2, hp: 9 }), foeB = put("enemy", "jade_beast", { atk: 1, hp: 5 }); await hit();
    o.theirArmour = { hp: [mine.hp, foeB.hp], armour: told(armour), claimsHit: told(t.bAtk(n("kappa_beast"), n("jade_beast"), 2)) };
    fresh(); mine = put("player", "jade_beast", { atk: 2, hp: 5 }); foeB = put("enemy", "kappa_beast", { atk: 1, hp: 9 }); await hit();
    o.myArmour = { hp: [mine.hp, foeB.hp], armour: told(armour), hit: told(t.bAtk(n("jade_beast"), n("kappa_beast"), 2)) };
    fresh(); mine = put("player", "kappa_beast", { atk: 4, hp: 9 }); foeB = put("enemy", "reborn_beast", { atk: 1, hp: 2 }); await hit();
    o.theirReturn = { hp: [mine.hp, foeB.hp], on: S.eBeasts.length, back: told(back), dead: told(t.bDie(n("reborn_beast"))) };
    fresh(); mine = put("player", "reborn_beast", { atk: 2, hp: 2 }); foeB = put("enemy", "kappa_beast", { atk: 3, hp: 9 }); await hit();
    o.myReturn = { hp: [mine.hp, foeB.hp], on: S.pBeasts.length, back: told(back), dead: told(t.bDie(n("reborn_beast"))) };
    fresh(); mine = put("player", "kappa_beast", { atk: 4, hp: 2 }); foeB = put("enemy", "neko_beast", { atk: 4, hp: 2, dr: null }); await hit();
    o.bothFall = { on: [S.pBeasts.length, S.eBeasts.length], dead: told(t.bDie(n("kappa_beast")), t.bDie(n("neko_beast"))), armour: told(armour), back: told(back) };
    return o;
  });
  check("(B) their 玉甲: the log names the armour and claims no hit; yours is still hit back", j(talk.theirArmour) === '{"hp":[8,5],"armour":true,"claimsHit":false}', j(talk.theirArmour));
  check("(B) your 玉甲 stops the hit back: the log says your hit and the armour", j(talk.myArmour) === '{"hp":[5,7],"armour":true,"hit":true}', j(talk.myArmour));
  check("(B) their 返生: it stays at 1 🩸, the log says it came back, not that it fell", j(talk.theirReturn) === '{"hp":[8,1],"on":1,"back":true,"dead":false}', j(talk.theirReturn));
  check("(B) your 返生 in the hit back: the same", j(talk.myReturn) === '{"hp":[1,7],"on":1,"back":true,"dead":false}', j(talk.myReturn));
  check("(B) both fall: the log names both, and neither keyword", j(talk.bothFall) === '{"on":[0,0],"dead":true,"armour":false,"back":false}', j(talk.bothFall));

  // ================= (C) end turn off the usual path =================
  const end = await page.evaluate(async () => {
    const o = {};
    fresh(); S.hand = ["oni_claw", "kappa_wall"]; renderAll(""); document.querySelector("#hand .card").click(); const was = handOpen, turn = S.turn;
    el("btnEnd").click(); const now = { open: handOpen, focus: focusIdx, shade: el("handBackdrop").classList.contains("on") }; await wait(800);
    o.open = { was, now, turn: S.turn - turn, hand: S.hand.length, kept: ["oni_claw", "kappa_wall"].every((id) => S.discard.includes(id)), after: handOpen };
    // the burst fires 0.7 s after the card, the keeper acts 0.43 s after the button: press in between, the burst comes first
    fresh(); S.eHp = 3; S.lastElem = "fire"; S.shengChain = 2; const wins = ECO_load().wins || 0, t0 = S.turn, i0 = S.intentIdx;
    S.hand.push("stone_armor"); playCard("stone_armor"); await wait(330); const pressed = !resolving && !S.over; el("btnEnd").click(); const locked = animLock;
    await wait(900); o.burst = { pressed, locked, eHp: S.eHp, over: S.over, pHp: S.pHp, turn: S.turn - t0, intent: S.intentIdx - i0, lock: animLock, wins: ES.wins - wins };
    await wait(500); el("btnSkipReward").click(); await wait(100); o.next = { duel: S.duel, over: S.over, lock: animLock };
    return o;
  });
  check("(C) end turn with the hand open folds it at once, discards it and deals the next one", end.open.was && j(end.open.now) === '{"open":false,"focus":-1,"shade":false}' && end.open.turn === 1 && end.open.hand === 4 && end.open.kept && !end.open.after, j(end.open));
  check("(C) a 相生 burst that wins after you pressed end turn: one win, the dead keeper does not strike", j(end.burst) === '{"pressed":true,"locked":true,"eHp":0,"over":true,"pHp":30,"turn":0,"intent":0,"lock":false,"wins":1}', j(end.burst));
  check("(C) the next duel then starts with the board free", end.next.duel === 2 && !end.next.over && !end.next.lock, j(end.next));

  // ================= (D) packs =================
  const packs = await page.evaluate(async () => {
    const o = {}; S = null; show("scr-start"); ECO_load(); const box = () => plain(el("ecoPacks").querySelector("[data-morebox='pity']").innerHTML), e = E();
    const tab = (k) => el("ecoTabs").querySelector(`[data-tab="${k}"]`).click();
    ES.packs.gen = 3; ES.tenPromise = false; ECO_open("packs"); o.plain = [box().includes(plain(e.tenPromise)), box().includes(plain(e.tenOk))];
    ES.tenPromise = true; ECO_render(); o.promised = [box().includes(plain(e.tenPromise)), box().includes(plain(e.tenOk))]; ES.tenPromise = false;
    el("ecoOpen1").click(); document.querySelector("#rvArea [data-flip]").click(); document.querySelector("#rvArea [data-flip]").click();
    const face = () => [...document.querySelectorAll("#rvArea .card")].map((c) => c.dataset.card).join();
    const up = face(), left = ES.packs.gen; tab("coll"); tab("packs");
    o.tab = { same: face() === up, up: up.split(",").length, down: document.querySelectorAll("#rvArea [data-flip]").length, left: [left, ES.packs.gen] };
    // a fixed pack: gilded new card, plain new card, gilded card over the cap
    const c = (id, x) => ({ id, rarity: CARDS[id].rarity || "common", gilded: false, isNew: false, excess: false, sh: 0, ...x });
    RV = { packs: [{ cards: [c("oni_claw", { gilded: true, isNew: true }), c("oni_claw", { isNew: true }), c("oni_claw", { gilded: true, excess: true, sh: 40 })] }], idx: 0, flipped: 3, tot: { nw: 2, dp: 1, sh: 40 }, done: false };
    ECO_renderReveal();
    o.gild = [0, 1, 2].map((i) => { const cell = document.querySelector(`#rvArea [data-cell="${i}"]`), cap = cell.querySelector(".cap"); return [cell.querySelector(".card").classList.contains("gilded"), [...cap.children].map((n) => n.getAttribute("aria-label") === plain(e.gildTag) ? "gild" : n.getAttribute("aria-label") === plain(e.newTag) ? "new" : n.getAttribute("aria-label") === plain(e.dupTag(40)) ? "dup" : "?").join("+")]; });
    return o;
  });
  check("(D) the ten-pull promise is told while it holds, the plain rule when it does not", j([packs.plain, packs.promised]) === "[[false,true],[true,false]]", j([packs.plain, packs.promised]));
  check("(D) a change of tab in the middle of a reveal keeps the same cards up and opens no second pack", j(packs.tab) === '{"same":true,"up":2,"down":3,"left":[2,2]}', j(packs.tab));
  check("(D) a gilded card wears its frame and sign; over the cap it says what it turned into", j(packs.gild) === '[[true,"new+gild"],[false,"new"],[true,"dup"]]', j(packs.gild));
  await ctx.close();
});
