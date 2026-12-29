// Series label gate (Hector 2026-11-30, 系列總名定案; commit 42a2c34): the series name comes first, the game name after it.
//   JadeFall 系列 — 千契 Pactbound
// index.html is replaced whole on every artifact export, so an old export can silently bring the old title back.
// Pure fs checks, no deps: node tests/series-label.test.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const SERIES = "JadeFall 系列", LABEL = SERIES + " — 千契 Pactbound";
let fails = 0;
const ok = (cond, msg, got) => { console.log((cond ? "ok   " : "FAIL ") + msg + (cond ? "" : ` — got ${JSON.stringify(got)}`)); if (!cond) fails++; };
const only = (list, want) => list.length === 1 && list[0] === want;

const html = read("index.html");
const head = html.slice(0, html.indexOf("</head>"));
const titles = [...head.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
ok(only(titles, LABEL), `<title> is "${LABEL}"`, titles);
const metas = head.match(/<meta\b[^>]*>/g) || [];
for (const key of ["og:title", "twitter:title"]) {
  const got = metas.filter((t) => t.includes(`"${key}"`)).map((t) => (t.match(/content="([^"]*)"/) || [])[1]);
  ok(only(got, LABEL), `${key} is "${LABEL}"`, got);
}
// applyLang() rewrites the tab title on load and on each language change: every write must keep the series first.
const writes = [...html.matchAll(/document\.title\s*=(?!=)\s*([^;]*)/g)].map((m) => m[1]);
ok(writes.length > 0 && writes.every((w) => w.startsWith(`"${SERIES} — "+`)), `every document.title write starts with "${SERIES} — "`, writes);

const manifest = JSON.parse(read("manifest.webmanifest"));
ok(manifest.name === LABEL, `manifest name is "${LABEL}"`, manifest.name);
ok(String(manifest.description).startsWith(SERIES), `manifest description starts with "${SERIES}"`, manifest.description);

for (const f of ["README.md", "README.en.md"]) {
  const intro = read(f).split(/^## /m)[0];
  const line = intro.split("\n").find((l) => l.startsWith("**JadeFall series"));
  ok(!!line && line.includes("`" + LABEL + "`"), `${f} intro has the JadeFall series line with the label`, line);
}

if (fails) { console.error(`series label gate: ${fails} failure(s)`); process.exit(1); }
console.log("series label gate: all checks passed");
