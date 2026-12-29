// Shared parts of a browser suite: serve one build, open a page that cannot reach analytics, count checks and findings.
// A new suite imports this; the older suites still carry their own copy (.planning/todos/pending/drift-test-harness-clones).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const opt = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };

/** `--url <site>` or `--file <build.html>`; without either, the repo's own index.html. */
export async function suite(name) {
  let url = opt("--url"), server = null;
  if (!url) {
    const file = path.resolve(opt("--file") || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "index.html")), root = path.dirname(file);
    server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, "http://x").pathname), f = p === "/" ? file : path.join(root, p);
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
      fs.createReadStream(f).pipe(res);
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    url = `http://127.0.0.1:${server.address().port}/`;
  }
  const fails = [], findings = [], errors = [], browser = await chromium.launch();
  const check = (what, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !detail ? "" : " — " + detail}`); if (!ok) fails.push(what); };
  // a rule that looks wrong today: printed, never fails the run; "gone" once the product code changes
  const finding = (what, present, detail = "") => { if (present) { console.log(`BUG? ${what} — ${detail}`); findings.push(what); } else console.log(`gone ${what}`); };
  const open = async ({ init, arg, viewport = { width: 320, height: 640 } } = {}) => {
    const ctx = await browser.newContext({ viewport, reducedMotion: "reduce" });
    await ctx.route(/cloudflareinsights|posthog|fonts\.(googleapis|gstatic)/, (r) => r.abort());
    if (init) await ctx.addInitScript(init, arg);
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url, { waitUntil: "load" });
    return { ctx, page };
  };
  const run = async (body) => {
    try { await body(); } catch (e) { check("suite ran to the end", false, String((e && e.stack) || e)); }
    check("no page errors", !errors.length, errors.join(" | "));
    await browser.close(); if (server) server.close();
    if (findings.length) console.log(`\n${findings.length} finding(s) (product code not changed):\n- ` + findings.join("\n- "));
    console.log(fails.length ? `\n${name} FAILED (${fails.length}): ${fails.join("; ")}` : `\n${name} ok`);
    process.exit(fails.length ? 1 : 0);
  };
  return { open, check, finding, run };
}
