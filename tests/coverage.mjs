// Pactbound — which code in index.html does no suite run? (coverage gap pass, 2026-12-29)
// Runs every suite of `test:all` with Chromium's own JS coverage on, merges the runs, and lists the functions no suite
// called and the lines with code no suite reached. A line that runs is not proof that a check would notice it breaking.
// The "code reached" line is the baseline; the last one is written down in .planning/audits/coverage-*.md.
//
// Usage: node tests/coverage.mjs [--only run-flow,shop-text] [--out report.txt]     (exit 1 if a suite fails)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url), here = path.dirname(self), dir = process.env.PACT_COV_DIR;

if (dir) {
  // ---- preloaded into a suite: record every page the suite opens, save when its page, context or browser closes ----
  const { chromium } = await import("playwright");
  const launch = chromium.launch.bind(chromium);
  let n = 0;
  chromium.launch = async (...a) => {
    const browser = await launch(...a), open = new Map();
    const dump = async (page) => {
      const got = await page.coverage.stopJSCoverage();
      fs.writeFileSync(path.join(dir, `${process.pid}-${n++}.json`), JSON.stringify(got.filter((e) => e.source && e.source.length > 2000).map((e) => ({ source: e.source, functions: e.functions }))));
    };
    const save = async (page) => { if (open.has(page)) { open.delete(page); await dump(page); } };
    const watch = (ctx) => {
      const newPage = ctx.newPage.bind(ctx), close = ctx.close.bind(ctx);
      ctx.newPage = async () => {
        const page = await newPage(), shut = page.close.bind(page);
        await page.coverage.startJSCoverage({ resetOnNavigation: false });
        open.set(page, ctx);
        // V8 forgets a page's scripts once it navigates away, so save what ran before each reload
        for (const k of ["goto", "reload"]) { const go = page[k].bind(page); page[k] = async (...b) => { await dump(page); await page.coverage.startJSCoverage({ resetOnNavigation: false }); return go(...b); }; }
        page.close = async (...b) => { await save(page); return shut(...b); };
        return page;
      };
      ctx.close = async (...b) => { for (const [p, c] of [...open]) if (c === ctx) await save(p); return close(...b); };
      return ctx;
    };
    const newContext = browser.newContext.bind(browser), close = browser.close.bind(browser);
    browser.newContext = async (...b) => watch(await newContext(...b));
    browser.newPage = async (...b) => (await browser.newContext(...b)).newPage();
    browser.close = async (...b) => { for (const p of [...open.keys()]) await save(p); return close(...b); };
    return browser;
  };
} else {
  const opt = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
  const all = [...JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8")).scripts["test:all"].matchAll(/node ([\w.-]+\.mjs)/g)].map((m) => m[1]);
  const only = opt("--only"), suites = only ? all.filter((s) => only.split(",").some((o) => s.startsWith(o))) : all;
  if (!suites.length) { console.error("no suite matches --only"); process.exit(1); }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pact-cov-")), failed = [], runs = [];
  let oks = 0, bugs = 0;
  for (const s of suites) {
    const r = spawnSync(process.execPath, ["--import", self, s], { cwd: here, env: { ...process.env, PACT_COV_DIR: tmp }, encoding: "utf8", maxBuffer: 1 << 28 });
    const o = (r.stdout || "").split("\n"), ok = o.filter((l) => /^\s*ok\b/.test(l)).length, bug = o.filter((l) => l.startsWith("BUG?")).length;
    oks += ok; bugs += bug;
    runs.push(`${r.status === 0 ? "pass" : "FAIL"} ${s}: ${ok} ok${bug ? `, ${bug} BUG?` : ""}`);
    console.error(runs.at(-1));
    if (r.status !== 0) { failed.push(s); console.error([...o.filter((l) => /FAIL/.test(l)), (r.stderr || "").trim()].join("\n")); }
  }

  const html = fs.readFileSync(path.join(here, "..", "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => ({ at: m.index + m[0].indexOf(">") + 1, src: m[1] })).filter((s) => s.src.length > 2000);
  const hit = scripts.map((s) => new Uint8Array(s.src.length)), called = scripts.map(() => new Map());
  for (const f of fs.readdirSync(tmp)) for (const e of JSON.parse(fs.readFileSync(path.join(tmp, f), "utf8"))) {
    const i = scripts.findIndex((s) => s.src === e.source);
    if (i < 0) continue; // a shared Dawn lib, or a page a suite changed on purpose
    const seen = new Uint8Array(e.source.length);
    // V8 gives nested ranges, outer first: the innermost range that holds a character decides its count
    const ranges = e.functions.flatMap((fn) => fn.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
    for (const r of ranges) seen.fill(r.count ? 1 : 0, r.startOffset, r.endOffset);
    for (let k = 0; k < seen.length; k++) hit[i][k] |= seen[k];
    for (const fn of e.functions) {
      if (!fn.functionName) continue;
      const key = fn.ranges[0].startOffset, was = called[i].get(key);
      called[i].set(key, { name: fn.functionName, n: (was ? was.n : 0) + fn.ranges[0].count });
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });

  const lineOf = (pos) => html.slice(0, pos).split("\n").length;
  let total = 0, ran = 0, fns = 0; const never = [], gaps = [];
  scripts.forEach((s, i) => {
    for (const [at, f] of called[i]) { fns++; if (!f.n) never.push(`${f.name}:${lineOf(s.at + at)}`); }
    for (let k = 0; k < s.src.length; k++) if (/\S/.test(s.src[k])) { total++; ran += hit[i][k]; }
    for (let k = 0; k < s.src.length; k++) {
      if (hit[i][k]) continue;
      let e = k; while (e < s.src.length && !hit[i][e]) e++;
      const text = s.src.slice(k, e).trim();
      if (text.length > 8) gaps.push(`index.html:${lineOf(s.at + k + s.src.slice(k, e).search(/\S/))} (${text.length}) ${text.replace(/\s+/g, " ").slice(0, 150)}`);
      k = e;
    }
  });
  const report = [...runs, "", `suites ${suites.length}, failed ${failed.length}, ok ${oks}, BUG? ${bugs}`,
    `code reached ${(100 * ran / total).toFixed(2)}% (${ran}/${total} non-space characters), functions called ${fns - never.length}/${fns}`,
    "", `functions no suite calls (${never.length}): ${never.join(" ") || "-"}`, "", `code no suite reaches (${gaps.length}):`, ...gaps].join("\n");
  if (opt("--out")) fs.writeFileSync(opt("--out"), report + "\n");
  console.log(report);
  process.exit(failed.length ? 1 : 0);
}
