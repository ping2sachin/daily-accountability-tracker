#!/usr/bin/env python3
"""Build a single-file Claude artifact from the modular MVC sources.

Bundles src/ modules in dependency order into dist/claude-artifact.html:
imports/exports are stripped and factories land in one classic-script scope,
so the result has no external local references and needs no build step or
backend. Inside Claude it persists per-user data through Claude's artifact
storage (window.storage); elsewhere it falls back to browser localStorage.

Usage:  python3 tools/build-claude-artifact.py
"""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "claude-artifact.html"
# Dependency order: interfaces -> models -> services -> views -> controllers -> main
MODULES = [
    "src/interfaces/contracts.js", "src/models/constants.js", "src/models/dishes.js",
    "src/models/supplements.js", "src/models/bloodwork.js",
    "src/models/supplement-suggestions.js", "src/models/photos.js",
    "src/models/activities.js",
    "src/models/state.js", "src/services/utils.js", "src/models/day.js",
    "src/services/dish-repository.js", "src/services/scoring.js",
    "src/services/nutrition.js", "src/services/storage.js",
    "src/views/dashboard.js", "src/views/analyse.js", "src/views/today.js",
    "src/services/summary.js", "src/controllers/settings.js",
    "src/controllers/photo.js", "src/controllers/bloodwork.js",
    "src/controllers/run.js", "src/controllers/body.js",
    "src/services/health.js", "src/main.js",
]
def strip_module_syntax(text):
    # Imports may span multiple lines (e.g. src/controllers/photo.js);
    # match from the import keyword to its terminating semicolon.
    text = re.sub(r'^import\b.*?;\s*$', "", text,
                  flags=re.MULTILINE | re.DOTALL)
    text = re.sub(r'^export\s+', "", text, flags=re.MULTILINE)
    return text
def main():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    parts = []
    for name in MODULES:
        text = strip_module_syntax((ROOT / name).read_text(encoding="utf-8"))
        if "</script" in text.lower():
            print(f"error: {name} contains closing script tag", file=sys.stderr); return 1
        parts.append(f"// ---- {name} ----\n" + text)
    bundle = "\n".join(parts)
    leftover = re.findall(r'^(?:import|export)\b.*$', bundle, flags=re.MULTILINE)
    if leftover:
        print(f"error: module syntax left in bundle: {leftover[:3]}",
              file=sys.stderr); return 1
    if any(m in (index + css + bundle).lower() for m in ("createclient", "signinwith", "service_role")):
        print("error: unexpected backend reference", file=sys.stderr); return 1
    html = index.replace('<link rel="stylesheet" href="styles.css">',
                         "<style>\n" + css + "\n</style>")
    html = html.replace('<script type="module" src="app.js"></script>',
                        "<script>\n" + bundle + "\n</script>")
    # Dynamic template hrefs (href="${...}", e.g. researched product links
    # sanitised to https in supplement-suggestions.js) are not local files.
    leftovers = re.findall(r'(?:src|href)="(?!data:|https?://|#|\$\{)[^"]+"', html)
    if leftovers:
        print(f"error: external local references remain: {leftovers}", file=sys.stderr); return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes, self-contained)")
    return 0
if __name__ == "__main__":
    raise SystemExit(main())
