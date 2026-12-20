#!/usr/bin/env python3
"""Build a single-file Claude artifact from the tracker sources.

Inlines styles.css, dishes.js, run.js, body.js and app.js into
 dist/claude-artifact.html so the
whole app can be pasted/hosted as one Claude artifact. The result has no
external local references and needs no build step or backend; inside Claude it
persists per-user data through Claude's artifact storage (window.storage),
and anywhere else it falls back to browser localStorage.

Usage:  python3 tools/build-claude-artifact.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "claude-artifact.html"


def read(name: str) -> str:
    return (ROOT / name).read_text(encoding="utf-8")


def main() -> int:
    index = read("index.html")
    css = read("styles.css")
    dishes = read("dishes.js")
    run = read("run.js")
    body = read("body.js")
    app = read("app.js")

    # dishes.js / run.js / body.js are ES modules in the repo; inline them
    # as classic scripts (factory names land in scope for app.js).
    dishes = re.sub(r"^export\s+", "", dishes, flags=re.MULTILINE)
    run = re.sub(r"^export\s+", "", run, flags=re.MULTILINE)
    body = re.sub(r"^export\s+", "", body, flags=re.MULTILINE)
    # app.js imports from the modules above; names are already in scope.
    app = re.sub(r'^import\s+\{[^}]*\}\s+from\s+"\./(dishes|run|body)\.js";\s*$', "",
                 app, flags=re.MULTILINE)

    for name, text in [("styles.css", css), ("dishes.js", dishes),
                       ("run.js", run), ("body.js", body), ("app.js", app)]:
        if "</script" in text.lower() or "</style" in text.lower():
            print(f"error: {name} contains a closing tag that breaks inlining",
                  file=sys.stderr)
            return 1
    if any(marker in (index + css + dishes + run + body + app).lower()
           for marker in ("createclient", "signinwith", "service_role")):
        print("error: unexpected backend reference in sources", file=sys.stderr)
        return 1

    html = index.replace(
        '<link rel="stylesheet" href="styles.css">',
        "<style>\n" + css + "\n</style>")
    html = html.replace(
        '<script type="module" src="app.js"></script>',
        "<script>\n" + dishes + "\n</script>\n<script>\n" + run
        + "\n</script>\n<script>\n" + body + "\n</script>\n<script>\n"
        + app + "\n</script>")

    leftovers = re.findall(r'(?:src|href)="(?!data:|https?://|#)[^"]+"', html)
    if leftovers:
        print(f"error: external local references remain: {leftovers}",
              file=sys.stderr)
        return 1

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes, self-contained)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
