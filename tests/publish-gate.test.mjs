// Pactbound — publish gate pins (coverage burn, 2026-12-28).
// functions/_middleware.js decides, on every request that is not a listed file, between "serve it" and the 404 page.
// Break it one way and repo-only files (tests, notes, workflow) go public; break it the other way and the site 404s.
//   (A) every path in the allowlist, and each spelling Pages redirects to one, goes through
//   (B) every other tracked file in this repo, and lookalike paths, get the 404 page and never reach the file
//   (C) the 404 answer: status, headers, empty body on HEAD, the page's own text on GET
//   (D) every local file the site points at (index.html, 404.html, manifest) exists and is on the allowlist
// No browser and no network: node tests/publish-gate.test.mjs
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const fails = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? " — " + detail : ""}`); if (!ok) fails.push(name); };

// Cloudflare's bundler takes a bare JSON import, Node does not: inline the two JSON files, keep every other byte.
let inlined = 0;
const source = read("functions/_middleware.js").replace(/^import (\w+) from '\.\.\/([\w.-]+\.json)';$/gm, (_, name, file) => { inlined++; return `const ${name} = ${read(file)};`; });
check("the two JSON imports were found", inlined === 2, String(inlined));
const { onRequest, isPublic } = await import("data:text/javascript," + encodeURIComponent(source));

const allow = JSON.parse(read("_routes.json")).exclude;
const ask = async (p, method = "GET") => {
  const seen = { next: 0, assets: [] };
  const res = await onRequest({
    request: new Request("https://pactbound.dawnstudio.app" + p, { method }),
    env: { ASSETS: { fetch: async (u) => { seen.assets.push(new URL(u).pathname); return new Response("THE 404 PAGE", { status: 200, headers: { "cache-control": "public, max-age=999" } }); } } },
    next: async () => { seen.next++; return new Response("SERVED", { status: 200 }); },
  });
  return { status: res.status, body: await res.text(), headers: res.headers, ...seen };
};
const served = (r) => r.status === 200 && r.next === 1 && !r.assets.length;
const refused = (r) => r.status === 404 && r.next === 0 && r.assets.join() === "/404";
const which = async (paths, want) => { const bad = []; for (const p of paths) if (!want(await ask(p))) bad.push(p); return bad; };

try {
  // (A)
  let bad = await which(allow, served);
  check(`(A) all ${allow.length} allowlisted paths are served`, allow.length > 0 && !bad.length, bad.join(", "));
  bad = await which(["/index.html", "/index", "/404.html", "/404/", "/?utm_source=x", "/index.html?a=1"], served);
  check("(A) spellings Pages redirects to a page are served; a query changes nothing", !bad.length, bad.join(", "));

  // (B)
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean).map((f) => "/" + f);
  const repoOnly = tracked.filter((f) => !allow.includes(f) && f !== "/index.html" && f !== "/404.html");
  bad = await which(repoOnly, refused);
  check(`(B) all ${repoOnly.length} tracked repo-only files answer 404`, repoOnly.length > 10 && !bad.length, bad.join(", "));
  bad = await which(["/README", "/tests/", "/tests/index.html", "/.git/config", "/.env", "/functions/", "/index.html.bak", "/logo.png.bak", "/logo", "/xlogo.png", "/LOGO.PNG", "/x/logo.png", "/no-such-page"], refused);
  check("(B) lookalike, dot-file and unknown paths answer 404", !bad.length, bad.join(", "));
  check("(B) isPublic agrees with the answers", isPublic("/") && isPublic("/index.html") && !isPublic("/README.md") && !isPublic("/tests/package.json"));

  // (C)
  const get = await ask("/README.md"), head = await ask("/README.md", "HEAD");
  check("(C) GET shows the site's own 404 page", get.body === "THE 404 PAGE", get.body);
  check("(C) HEAD answers 404 with no body", head.status === 404 && head.body === "", head.body);
  check("(C) a 404 is html, never cached, never sniffed", get.headers.get("content-type") === "text/html; charset=utf-8" && get.headers.get("cache-control") === "no-store" && get.headers.get("x-content-type-options") === "nosniff", JSON.stringify([...get.headers]));

  // (D)
  const refs = new Set(["/robots.txt", "/sitemap.xml"]);
  const add = (u) => { const url = new URL(u, "https://pactbound.dawnstudio.app/"); if (url.host === "pactbound.dawnstudio.app") refs.add(url.pathname); };
  for (const page of ["index.html", "404.html"])
    for (const tag of read(page).match(/<(?:link|script|img|meta|a)\b[^>]*>/g) || [])
      for (const m of tag.matchAll(/\b(?:href|src|content)="((?:https:\/\/pactbound\.dawnstudio\.app)?\/[^"]*|[\w.-]+\.(?:png|ico|svg|js|css|webmanifest|json))"/g)) add(m[1]);
  const manifest = JSON.parse(read("manifest.webmanifest"));
  for (const icon of manifest.icons) add(icon.src);
  if (manifest.start_url) add(manifest.start_url);
  bad = [...refs].filter((p) => !isPublic(p) || !existsSync(join(root, p === "/" ? "index.html" : p)));
  check(`(D) all ${refs.size} local files the site points at exist and are published`, refs.size >= 8 && !bad.length, bad.join(", "));
} catch (e) {
  check("suite ran to the end", false, String((e && e.stack) || e));
}
console.log(fails.length ? `\npublish-gate FAILED (${fails.length}): ${fails.join("; ")}` : "\npublish-gate ok");
process.exit(fails.length ? 1 : 0);
