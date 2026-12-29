#!/usr/bin/env python3
"""List dead-code candidates in index.html: names defined but never used. Read-only.

Usage: python3 tools/dead-code.py [file.html]   (default: the repo's index.html)
Runbook: .planning/audits/README.md

Every line is a candidate, not proof: a name built at run time (t["dp"+i+"d"], "rar-"+r) looks unused here.
"""
import re
import sys
from pathlib import Path

path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "index.html"
src = path.read_text(encoding="utf8")


def word(name):
    return r"(?<![\w$])" + re.escape(name) + r"(?![\w$])"


def show(title, names):
    print(f"{title} ({len(names)}): {' '.join(names) or '-'}")


names = set(re.findall(r"function ([A-Za-z_$][\w$]*)\(", src)) | set(re.findall(r"(?:^|;)var ([A-Za-z_$][\w$]*)=", src, re.M))
once = [n for n in sorted(names) if len(re.findall(word(n), src)) == 1]
show("functions and vars named once", [f"{n}:{src[:re.search(word(n), src).start()].count(chr(10)) + 1}" for n in once])

ids = set(re.findall(r"""id=\\?['"]([\w-]+)""", src))
show("el() ids with no literal id=", [i for i in sorted(set(re.findall(r"""\bel\(['"]([\w-]+)['"]\)""", src))) if i not in ids])

# Text tables: the lines that open with a language key, e.g. `zh:{title:"..."`, and the lines that continue them.
text = "\n".join(l for l in src.split("\n") if re.match(r"\s*(?:(?:zh|en|ja|ko):\{|\w+:(?:\"|function))", l))
keys = sorted(set(re.findall(r'(?:^\s*|[{,])([a-zA-Z]\w*):(?:"|function)', text, re.M)))
show("text keys never read as .key or [\"key\"]", [k for k in keys if not re.search(r"(?:\.|\[[\"'])" + k + r"\b", src)])
