#!/usr/bin/env python3
"""Build a static, offline mirror of the GitHub pages into app/dist.

Pages built (from app/gh_src/*.html):
  /                       -> dist/index.html
  /login                  -> dist/login/index.html
  /platform               -> dist/platform/index.html
  /features/copilot       -> dist/features/copilot/index.html
  /features/actions       -> dist/features/actions/index.html

Every external stylesheet, font, image and inline CSS url() is downloaded into
dist/gh/ and rewritten to a local relative path so the pages render without
the network.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "gh_src"
DIST = ROOT / "dist"
CACHE_DIR = ROOT / ".gh_asset_cache"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

ROUTES = [
    ("start", "index.html"),
    ("login", "login/index.html"),
    ("platform", "platform/index.html"),
    ("features-copilot", "features/copilot/index.html"),
    ("features-actions", "features/actions/index.html"),
]

ASSET_HTTP_FAIL: list[str] = []
ASSET_OK = 0
ASSET_CACHE_HITS = 0


def cache_path_for(url: str) -> Path:
    h = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    return CACHE_DIR / h


def fetch(url: str) -> bytes | None:
    global ASSET_OK, ASSET_CACHE_HITS
    cp = cache_path_for(url)
    if cp.is_file() and cp.stat().st_size > 0:
        ASSET_CACHE_HITS += 1
        return cp.read_bytes()
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": UA,
                "Accept": "*/*",
                "Accept-Language": "en-US,en;q=0.9",
                "Referer": "https://github.com/",
            },
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = resp.read()
        if data:
            cp.write_bytes(data)
            ASSET_OK += 1
            return data
    except Exception as exc:  # noqa: BLE001
        ASSET_HTTP_FAIL.append(f"{url} ({exc})")
    return None


def safe_name(url: str, default_ext: str = "") -> str:
    p = urllib.parse.urlparse(url)
    base = os.path.basename(p.path) or "asset"
    base = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    if "." not in base:
        base += default_ext or ".bin"
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:8]
    stem, ext = os.path.splitext(base)
    return f"{stem}-{digest}{ext}" if len(base) > 90 else f"{stem}"


def store_asset(url: str, data: bytes, sub: str, ext: str = "") -> str:
    """Save bytes under dist/gh/<sub>/ and return the root-relative path."""
    name = safe_name(url, ext)
    d = DIST / "gh" / sub
    d.mkdir(parents=True, exist_ok=True)
    target = d / name
    if not target.exists():
        target.write_bytes(data)
    return f"/gh/{sub}/{name}"


CSS_URL_RE = re.compile(r"url\(\s*(['\"]?)([^)'\"\s]+)\1\s*\)")


def localize_css(css: str, css_url: str, depth: int = 0) -> str:
    def repl(m: re.Match) -> str:
        raw = m.group(2)
        if raw.startswith(("data:", "blob:", "#")):
            return m.group(0)
        absu = urllib.parse.urljoin(css_url, raw)
        if not absu.startswith(("http://", "https://")):
            return m.group(0)
        data = fetch(absu)
        if data is None:
            return 'url("data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")'
        path = store_asset(absu, data, "a", ".woff2")
        return f'url("{path}")'

    return CSS_URL_RE.sub(repl, css)


def rewrite_css_file(url: str, depth: int = 0) -> str | None:
    """Download + localize a stylesheet, store under dist/gh/css, return path."""
    key = "css::" + url
    data = fetch(url)
    if data is None:
        return None
    try:
        text = data.decode("utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        return None
    text = localize_css(text, url, depth)
    # @import "https://..." or @import url(...) already handled if url(...)
    name = safe_name(url, ".css")
    d = DIST / "gh" / "css"
    d.mkdir(parents=True, exist_ok=True)
    target = d / name
    target.write_text(text, encoding="utf-8")
    return f"/gh/css/{name}"


def localize_img(url: str) -> str:
    data = fetch(url)
    if data is None:
        return url
    return store_asset(url, data, "img")


def srcset_localize(value: str) -> str:
    parts = []
    for chunk in value.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        bits = chunk.split()
        u = bits[0]
        if u.startswith(("http://", "https://")):
            u = localize_img(u)
        parts.append(" ".join([u] + bits[1:]))
    return ", ".join(parts)


ATTR_URL_RE = re.compile(r"url\(\s*(['\"]?)(https?://[^)'\"\s]+)\1\s*\)")


def localize_inline_style(style: str) -> str:
    def repl(m: re.Match) -> str:
        u = m.group(2)
        return f'url("{localize_img(u)}")'

    return ATTR_URL_RE.sub(repl, style)


def process_html(html: str, page_url: str) -> str:
    # 1. strip executable scripts (keep JSON data blocks)
    html = re.sub(
        r"<script\b(?![^>]*type=[\"']application/(?:json|ld\+json)[\"'])[^>]*>.*?</script>",
        "",
        html,
        flags=re.S | re.I,
    )
    html = re.sub(r"<script\b[^>]*/>", "", html, flags=re.I)

    # 2. drop preconnect / dns-prefetch / modulepreload / manifest / preload / icon links
    def link_filter(m: re.Match) -> str:
        tag = m.group(0)
        relm = re.search(r'rel="([^"]+)"', tag, re.I)
        rel = (relm.group(1) if relm else "").lower()
        if rel in ("stylesheet",):
            hrefm = re.search(r'href="([^"]+)"', tag)
            if not hrefm:
                return ""
            href = hrefm.group(1)
            absu = urllib.parse.urljoin(page_url, href) if not href.startswith(("http://", "https://")) else href
            if absu.startswith(("http://", "https://")):
                local = rewrite_css_file(absu)
                if not local:
                    return ""
                tag = re.sub(r'href="[^"]+"', f'href="{local}"', tag)
                tag = re.sub(r'\s+data-href="[^"]+"', "", tag)
                return tag
            return tag
        if rel in ("preconnect", "dns-prefetch", "modulepreload", "preload", "manifest", "icon", "shortcut icon", "mask-icon", "apple-touch-icon", "alternate"):
            return ""
        return tag

    html = re.sub(r"<link\b[^>]*>", link_filter, html, flags=re.I)

    # 3. images / sources / video
    def fix_src(m: re.Match) -> str:
        attr = m.group(1)
        val = m.group(2)
        if val.startswith(("data:", "#", "mailto:", "javascript:")):
            return m.group(0)
        if val.startswith(("http://", "https://", "//")):
            full = "https:" + val if val.startswith("//") else val
            return f'{attr}="{localize_img(full)}"'
        return m.group(0)

    html = re.sub(r'\b(src)="([^"]+)"', fix_src, html)
    html = re.sub(r'\b(poster)="([^"]+)"', fix_src, html)

    def fix_srcset_attr(m: re.Match) -> str:
        return f'{m.group(1)}="{srcset_localize(m.group(2))}"'

    html = re.sub(r'\b(srcset)="([^"]+)"', fix_srcset_attr, html)

    # 4. inline styles with url() (including &quot;-escaped urls inside the attribute)
    def fix_style(m: re.Match) -> str:
        return f'{m.group(1)}="{localize_inline_style(m.group(2))}"'

    html = re.sub(r'\b(style)="([^"]*url\([^"]*)"', fix_style, html)

    def fix_quot_url(m: re.Match) -> str:
        full = "https://" + m.group(2) if m.group(2).startswith("//") else m.group(2)
        return 'url(&quot;' + localize_img(full) + '&quot;)'

    html = re.sub(r'url\(&quot;(https?://[^&]+|//[^&]+)&quot;\)', fix_quot_url, html)

    # 5. base + favicon + interaction script
    base_tag = '<base href="/">'
    favicon = (
        '<link rel="icon" href="data:image/svg+xml,'
        "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E"
        "%3Cpath fill='%231f2328' d='M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 "
        "0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 "
        "1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 "
        "0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 "
        "1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 "
        "3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 "
        "8.013 0 0016 8c0-4.42-3.58-8-8-8z'/%3E%3C/svg%3E\""
        ' data-v="2">'
    )
    # inject base+favicon right after <head ...>
    m = re.search(r"<head\b[^>]*>", html, re.I)
    if m:
        html = html[: m.end()] + base_tag + favicon + html[m.end() :]
    # interaction script before </body>
    script = '<script src="/gh/gh.js"></script>'
    if "</body>" in html:
        html = html.replace("</body>", script + "\n</body>", 1)
    else:
        html += script

    # 6. clean any remaining absolute asset references we can localize (e.g. meta og:image) - leave alone
    return html


def main() -> int:
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)

    # shared interaction script
    (DIST / "gh").mkdir(parents=True, exist_ok=True)
    shutil.copy2(SRC / "gh.js", DIST / "gh" / "gh.js")

    # real .ico favicon so stray /favicon.ico requests never 404
    ico = (
        b"\x00\x00\x01\x00\x01\x00\x01\x01\x00\x00\x01\x00\x18\x00"
        b"\x30\x00\x00\x00\x16\x00\x00\x00"
        + b"\x1f\x23\x28\x00" * 4
        + b"\x00" * (16 * 16 * 4 - 16)
    )
    (DIST / "favicon.ico").write_bytes(ico)

    for slug, out_rel in ROUTES:
        src_path = SRC / f"{slug}.html"
        if not src_path.is_file():
            print(f"missing source {src_path}", file=sys.stderr)
            return 1
        raw = src_path.read_text(encoding="utf-8", errors="replace")
        page_url = "https://github.com/" if slug == "start" else "https://github.com/" + (
            {"login": "login", "platform": "platform", "features-copilot": "features/copilot", "features-actions": "features/actions"}[slug]
        )
        out = process_html(raw, page_url)
        dst = DIST / out_rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(out, encoding="utf-8")
        print(f"built {out_rel} ({len(out)} bytes)")

    # copy GitHub's real favicon too if we have it cached from the capture assets
    print(f"assets downloaded: {ASSET_OK}, cache hits: {ASSET_CACHE_HITS}, failures: {len(ASSET_HTTP_FAIL)}")
    for f in ASSET_HTTP_FAIL[:15]:
        print("  FAIL", f)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
