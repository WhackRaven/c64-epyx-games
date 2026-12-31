#!/usr/bin/env python3
"""
Builds a 100% self-contained single-file HTML version of C64 Summer & Winter Games
with all ROM-extracted PNGs (base64), rom_data.json, CSS, and compiled JS inlined.
Requires zero external network requests or localhost server.
"""
import base64
import json
import os
import re

ROOT = "/home/antigravity/c64-games"
DIST = os.path.join(ROOT, "dist")
ASSETS = os.path.join(ROOT, "public", "assets")
OUT_FILE = os.path.join(ROOT, "dist-standalone", "c64_summer_games.html")


def main():
    os.makedirs(os.path.dirname(OUT_FILE), exist_ok=True)

    # Read compiled Vite index.html, CSS, and JS
    html = open(os.path.join(DIST, "index.html"), "r", encoding="utf-8").read()

    # Strip external Google Fonts links (blocked by strict artifact CSP; canvas uses real ROM bitmap font!)
    html = re.sub(r'<link[^>]+fonts\.googleapis\.com[^>]*>\s*', '', html)
    html = re.sub(r'<link[^>]+fonts\.gstatic\.com[^>]*>\s*', '', html)

    # Inline CSS bundle
    def inline_css(m):
        href = m.group(1).lstrip("/")
        css = open(os.path.join(DIST, href), "r", encoding="utf-8").read()
        return f"<style>\n{css}\n</style>"

    html = re.sub(r'<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>', inline_css, html)

    # Read JS bundle
    js_match = re.search(r'<script[^>]+src="([^"]+)"[^>]*></script>', html)
    if not js_match:
        raise RuntimeError("Could not find Vite JS bundle script tag in dist/index.html")
    js_path = os.path.join(DIST, js_match.group(1).lstrip("/"))
    js_code = open(js_path, "r", encoding="utf-8").read()

    # Pack all ROM-extracted PNGs as base64 data URIs + minified rom_data.json
    images_map = {}
    for dirpath, _, filenames in os.walk(ASSETS):
        for fn in sorted(filenames):
            if fn.endswith(".png"):
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, ASSETS).replace(os.sep, "/")
                b64 = base64.b64encode(open(full, "rb").read()).decode("ascii")
                images_map[rel] = f"data:image/png;base64,{b64}"

    rom_data = json.load(open(os.path.join(ASSETS, "summer", "rom_data.json"), "r", encoding="utf-8"))
    lib_sids_path = os.path.join(ASSETS, "library", "library_sids.json")
    lib_sids = json.load(open(lib_sids_path, "r", encoding="utf-8")) if os.path.exists(lib_sids_path) else {}
    bundle = {"rom": rom_data, "librarySids": lib_sids, "images": images_map}
    bundle_json = json.dumps(bundle, separators=(",", ":"))

    # Inject inline bundle + classic IIFE script (works in all sandboxed iframes, srcdoc, Safari, and file://)
    safe_js = js_code.replace("</script", "<\\/script")
    safe_bundle = bundle_json.replace("</script", "<\\/script")
    inline_scripts = (
        f"<script>window.__C64_INLINE_ASSETS__={safe_bundle};</script>\n"
        f"<script>\n(function(){{\n{safe_js}\n}})();\n</script>"
    )
    html = re.sub(r'<script[^>]+src="[^"]+"[^>]*></script>', '', html)
    html = html.replace("</body>", inline_scripts + "\n</body>")

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"Built self-contained standalone HTML: {OUT_FILE} ({os.path.getsize(OUT_FILE):,} bytes)")


if __name__ == "__main__":
    main()
