// Pactbound — publish gate pins (coverage burn, 2026-12-28).
// functions/_middleware.js + _routes.json decide what the public site serves; nothing in this repo tested them. A break is
// silent both ways: the game loses an icon, or tests / README / workflow files are served to anyone who asks.
//   (A) the allowlist: every entry is a real file, every same-site file the pages ask for is on it
//   (B) isPublic: published paths and the spellings Pages redirects pass, every other tracked file does not
//   (C) publish(): pass-through, 404 page for the rest (GET / HEAD, headers, no store), function paths of dawn-publish.json
// No browser, no network. Usage: node tests/publish-gate.test.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let fails = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " — " + detail : ""}`); if (!ok) fails++; };

// The bundler inlines the two JSON imports; plain Node refuses them without an import attribute, so inline them here too.
async function load(config = JSON.parse(read("dawn-publish.json"))) {
  const src = read("functions/_middleware.js");
  const out = src
    .replace(/^import routes from '\.\.\/_routes\.json';$/m, () => `const routes = ${read("_routes.json")};`)
    .replace(/^import config from '\.\.\/dawn-publish\.json';$/m, () => `const config = ${JSON.stringify(config)};`);
  if (/^import /m.test(out)) throw new Error("the middleware has an import this test does not inline");
  return import("data:text/javascript," + encodeURIComponent(out));
}
const mw = await load();
const routes = JSON.parse(read("_routes.json"));
const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);

// ---- (A) allowlist ----
const fileOf = (p) => (p === "/" ? "index.html" : p === "/404" ? "404.html" : p.slice(1));
const ghosts = routes.exclude.filter((p) => !tracked.includes(fileOf(p)));
check("(A) every allowlisted path is a tracked file", routes.exclude.length > 0 && !ghosts.length, ghosts.join(", "));
check("(A) no wildcard on the allowlist, and the function runs for everything else", !routes.exclude.some((p) => p.includes("*")) && routes.include.join() === "/*", JSON.stringify(routes.include));
check("(A) within the Cloudflare Pages limits (version 1, 100 rules)", routes.version === 1 && routes.include.length + routes.exclude.length <= 100);

const host = "https://" + JSON.parse(read("dawn-publish.json")).host;
const asked = new Set(["/", "/robots.txt", "/sitemap.xml"]);
const want = (u) => { const x = new URL(u, host + "/"); if (x.origin === host) asked.add(x.pathname); };
for (const f of ["index.html", "404.html"]) {
  const tags = read(f).match(/<(?:link|script|img|a|meta)\b[^>]*>/g) || [];
  for (const t of tags) {
    const m = /^<meta/.test(t) ? (/(?:og|twitter):image"/.test(t) ? t.match(/content="([^"]+)"/) : null) : t.match(/\s(?:href|src)="([^"#]+)"/);
    if (m && !/^(?:data|mailto|javascript):/.test(m[1])) want(m[1]);
  }
}
for (const i of JSON.parse(read("manifest.webmanifest")).icons) want(i.src);
const lost = [...asked].filter((p) => !mw.isPublic(p));
check(`(A) every same-site file the pages, the share card and the manifest ask for is published (${asked.size})`, asked.has("/og.png") && asked.has("/manifest.webmanifest") && asked.has("/icon-512-maskable.png") && !lost.length, lost.join(", "));

// ---- (B) isPublic ----
const spelled = ["/", "/index.html", "/index", "/404", "/404.html", "/404/", ...routes.exclude];
const refused = spelled.filter((p) => !mw.isPublic(p));
check("(B) published paths and their redirect spellings pass", !refused.length, refused.join(", "));
const published = new Set(routes.exclude.map(fileOf));
const repoOnly = tracked.filter((f) => !published.has(f));
const leaked = repoOnly.filter((f) => mw.isPublic("/" + f));
check(`(B) no repo-only tracked file is public (${repoOnly.length})`, repoOnly.includes("README.md") && repoOnly.includes("tests/package.json") && repoOnly.includes("functions/_middleware.js") && !leaked.length, leaked.join(", "));
const near = ["/tests", "/tests/", "/README", "/.git/config", "/.planning/", "/og.png.bak", "/xog.png", "/OG.png", "/sub/og.png", "/sub/index.html", "/logo", "/%2e%2e/README.md"];
const open = near.filter((p) => mw.isPublic(p));
check("(B) folders, near-miss names and other-case spellings are not public", !open.length, open.join(", "));

// ---- (C) publish() ----
const call = async (m, p, method = "GET") => {
  const log = { next: 0, assets: [] };
  const res = await m.onRequest({
    request: new Request(host + p, { method }),
    env: { ASSETS: { fetch: async (u) => { log.assets.push(String(u)); return new Response("NOT FOUND PAGE", { headers: { etag: "x", "cache-control": "public, max-age=99" } }); } } },
    next: () => { log.next++; return new Response("SITE"); },
  });
  return { ...log, status: res.status, body: await res.text(), h: res.headers };
};
const good = await call(mw, "/index.html?utm=1");
check("(C) a published path goes to the site, query string or not", good.next === 1 && good.body === "SITE" && !good.assets.length);
const bad = await call(mw, "/README.md?x=/og.png");
check("(C) a repo-only path answers 404 with the site's own page, never the file", bad.status === 404 && bad.next === 0 && bad.body === "NOT FOUND PAGE" && bad.assets.join() === host + "/404", JSON.stringify([bad.status, bad.next, bad.assets]));
check("(C) the 404 is html, not cached, not sniffed", /^text\/html/.test(bad.h.get("content-type")) && bad.h.get("cache-control") === "no-store" && bad.h.get("x-content-type-options") === "nosniff");
const head = await call(mw, "/tests/core-logic.mjs", "HEAD"), post = await call(mw, "/tests/core-logic.mjs", "POST");
check("(C) HEAD gets 404 with no body, POST gets 404 too", head.status === 404 && head.body === "" && post.status === 404 && post.next === 0);
const dots = await call(mw, "/og.png/../README.md");
check("(C) a dot-dot path is judged by where it lands", dots.status === 404 && dots.next === 0);
const fn = await load({ functions: ["/api/*", "/hook"], private: [], public: {} });
const api = await call(fn, "/api/x"), hook = await call(fn, "/hook"), hookish = await call(fn, "/hooks"), apiRoot = await call(fn, "/apix");
check("(C) function paths of dawn-publish.json pass, their neighbours do not", api.next === 1 && hook.next === 1 && hookish.status === 404 && apiRoot.status === 404);

if (fails) { console.error(`publish gate: ${fails} failure(s)`); process.exit(1); }
console.log("publish gate: all checks passed");
