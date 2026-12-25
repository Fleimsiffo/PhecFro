#!/usr/bin/env python3
"""Build PhecFro's offline-first static PWA into app/dist.

Run from app/ with:  python build.py
Only the explicitly listed production files are copied. Paths stay relative
so the same dist works at a domain root or below a GitHub Pages subpath.
"""

from __future__ import annotations

import base64
import hashlib
import json
import re
import shutil
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
FILES = [
    "index.html",
    "styles.css",
    "sw.js",
    "version.json",
    "manifest.webmanifest",
    "src/engine/cycleAnalyticsEngine.js",
    "src/engine/cycleAnalyticsEngine.test.js",
    "src/ui/analytics-dashboard.js",
    "src/platform/platform.js",
    "src/storage/cycleRepository.js",
    "src/engine/latexGenerator.js",
    "src/engine/clinicalReport.js",
    "src/ui/app.js",
    "icons/icon-180.png",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
    "screenshots/screenshot-wide.png",
    "screenshots/narrow.png",
]


def fail(message: str) -> None:
    print(f"build failed: {message}", file=sys.stderr)
    raise SystemExit(1)


def png_dimensions(path: Path) -> tuple[int, int]:
    with path.open("rb") as fh:
        header = fh.read(24)
    if len(header) < 24 or header[:8] != b"\x89PNG\r\n\x1a\n" or header[12:16] != b"IHDR":
        fail(f"not a PNG file: {path.relative_to(DIST)}")
    return struct.unpack(">II", header[16:24])


def declared_size(value: str, where: str) -> tuple[int, int]:
    match = re.fullmatch(r"(\d+)x(\d+)", value or "")
    if not match:
        fail(f"invalid sizes {value!r} in {where}")
    return int(match.group(1)), int(match.group(2))


def local_rel(src: str) -> str:
    return src[2:] if src.startswith("./") else src


def validate() -> None:
    errors: list[str] = []
    actual_files = {path.relative_to(DIST).as_posix() for path in DIST.rglob("*") if path.is_file()}
    if actual_files != set(FILES):
        errors.append("dist/ contains missing or non-production files")

    manifest_web = json.loads((DIST / "manifest.webmanifest").read_text(encoding="utf-8"))

    if manifest_web.get("start_url") != "./" or manifest_web.get("scope") != "./":
        errors.append("manifest start_url/scope must stay relative ('./')")

    square_icon = False
    for kind in ("icons", "screenshots"):
        for entry in manifest_web.get(kind, []):
            src = entry.get("src", "")
            if not src.startswith("./"):
                errors.append(f"{kind} src is not relative: {src!r}")
                continue
            target = DIST / local_rel(src)
            if not target.is_file():
                errors.append(f"manifest {kind} missing from dist: {src}")
                continue
            actual = png_dimensions(target)
            expected = declared_size(entry.get("sizes", ""), src)
            if actual != expected:
                errors.append(f"{src}: PNG is {actual[0]}x{actual[1]}, declared {expected[0]}x{expected[1]}")
            if kind == "icons" and actual[0] == actual[1]:
                square_icon = True

    if not square_icon:
        errors.append("manifest has no square icon")
    shot_entries = {(s.get("sizes"), s.get("form_factor")) for s in manifest_web.get("screenshots", [])}
    if shot_entries != {("1280x720", "wide"), ("390x844", "narrow")}:
        errors.append("manifest must declare one 1280x720 wide and one 390x844 narrow screenshot")

    icon_entries = {(i.get("sizes"), i.get("purpose", "any")) for i in manifest_web.get("icons", [])}
    if ("192x192", "any") not in icon_entries or ("512x512", "any") not in icon_entries:
        errors.append("manifest needs square purpose=any icons at 192x192 and 512x512")
    if ("512x512", "maskable") not in icon_entries:
        errors.append("manifest needs a maskable 512x512 icon")

    index_text = (DIST / "index.html").read_text(encoding="utf-8")
    refs = re.findall(r'(?:src|href)="([^"]+)"', index_text)
    asset_suffixes = {".js", ".css", ".png", ".json", ".webmanifest"}
    for ref in refs:
        if ref.startswith(("http://", "https://", "data:", "#", "mailto:")):
            continue
        rel = local_rel(ref)
        if Path(rel).suffix.lower() in asset_suffixes and not (DIST / rel).is_file():
            errors.append(f"index.html references missing dist file: {ref}")
    scripts = re.findall(r'<script src="([^"]+)"', index_text)
    expected_scripts = [
        "src/engine/cycleAnalyticsEngine.js", "src/ui/analytics-dashboard.js",
        "src/platform/platform.js", "src/storage/cycleRepository.js",
        "src/engine/latexGenerator.js", "src/engine/clinicalReport.js",
        "src/ui/app.js",
    ]
    if scripts != expected_scripts:
        errors.append("index.html script tags are missing or out of dependency order")
    if r"features\/|platform\/|login" not in index_text:
        errors.append("inline base script route regex must use single-escaped slashes")

    csp_match = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)"', index_text)
    script_match = re.search(r"<script>(.*?)</script>", index_text, re.DOTALL)
    if not csp_match or not script_match:
        errors.append("index.html needs its CSP and inline base script")
    else:
        csp = csp_match.group(1)
        script_src = re.search(r"(?:^|;)\s*script-src\s+([^;]+)", csp)
        script_hash = "sha256-" + base64.b64encode(
            hashlib.sha256(script_match.group(1).encode("utf-8")).digest()
        ).decode("ascii")
        if "default-src 'none'" not in csp:
            errors.append("CSP must keep default-src 'none'")
        if not script_src or "'unsafe-inline'" in script_src.group(1):
            errors.append("CSP script-src must not allow unsafe-inline")
        elif "'" + script_hash + "'" not in script_src.group(1):
            errors.append("CSP SHA-256 does not match the inline base script")

    sw_text = (DIST / "sw.js").read_text(encoding="utf-8")
    shell_match = re.search(r"var SHELL\s*=\s*\[(.*?)\];", sw_text, re.DOTALL)
    if not shell_match:
        fail("could not find SHELL array in sw.js")
    shell = re.findall(r'"([^"]+)"', shell_match.group(1))
    expected_shell = {
        "./", "./index.html", "./styles.css", "./manifest.webmanifest",
        "./src/engine/cycleAnalyticsEngine.js", "./src/engine/cycleAnalyticsEngine.test.js",
        "./src/ui/analytics-dashboard.js",
        "./src/platform/platform.js", "./src/storage/cycleRepository.js",
        "./src/engine/latexGenerator.js", "./src/engine/clinicalReport.js",
        "./src/ui/app.js", "./icons/icon-180.png", "./icons/icon-192.png",
        "./icons/icon-512.png", "./icons/icon-maskable-512.png",
    }
    if len(shell) != len(set(shell)) or set(shell) != expected_shell:
        errors.append("sw.js SHELL must contain only the unique runtime files")
    for entry in shell:
        if entry == "./":
            continue
        if not (DIST / local_rel(entry)).is_file():
            errors.append(f"sw.js SHELL missing from dist: {entry}")
    for entry in manifest_web.get("icons", []):
        if entry.get("src") not in shell:
            errors.append(f"sw.js SHELL does not precache manifest icon: {entry.get('src')}")
    if "./manifest.webmanifest" not in shell:
        errors.append("sw.js SHELL does not precache ./manifest.webmanifest")
    if any("screenshot" in entry.lower() or "manifest.json" in entry for entry in shell):
        errors.append("sw.js SHELL must not contain screenshots or duplicate manifests")

    # In-app update coherence: src/ui/app.js == version.json == sw.js.
    try:
        version_data = json.loads((DIST / "version.json").read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        fail(f"version.json unreadable: {exc}")
    file_version = version_data.get("version")
    app_js = (DIST / "src/ui/app.js").read_text(encoding="utf-8")
    app_match = re.search(r'APP_VERSION\s*=\s*"([^"]+)"', app_js)
    if not app_match:
        errors.append("src/ui/app.js has no APP_VERSION constant")
    elif app_match.group(1) != file_version:
        errors.append(
            f"APP_VERSION {app_match.group(1)!r} != version.json {file_version!r}"
        )
    sw_match = re.search(r'APP_VERSION\s*=\s*"([^"]+)"', sw_text)
    if not sw_match:
        errors.append("sw.js has no APP_VERSION constant")
    elif sw_match.group(1) != file_version:
        errors.append(
            f"sw.js APP_VERSION {sw_match.group(1)!r} != version.json {file_version!r}"
        )
    if '"app-v" + APP_VERSION' not in sw_text:
        errors.append('sw.js CACHE_VERSION must derive from APP_VERSION ("app-v" + APP_VERSION)')
    if "SKIP_WAITING" not in sw_text:
        errors.append("sw.js misses the SKIP_WAITING listener")
    if "./version.json" in shell:
        errors.append("version.json must NOT be precached (network-only in the fetch handler)")
    if '"no-store"' not in sw_text:
        errors.append("sw.js fetch handler must bypass cache for version.json/sw.js (no-store)")
    index_text = (DIST / "index.html").read_text(encoding="utf-8")
    if file_version and f"versione {file_version}</summary>" not in index_text:
        errors.append("index.html update report must name the current version")

    if errors:
        fail("; ".join(errors))


def main() -> int:
    missing = [rel for rel in FILES if not (ROOT / rel).is_file()]
    if missing:
        fail("missing source files: " + ", ".join(missing))

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)

    copied: set[str] = set()
    for rel in FILES:
        src = ROOT / rel
        dst = DIST / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        copied.add(rel)

    validate()
    dist_bytes = sum(path.stat().st_size for path in DIST.rglob("*") if path.is_file())
    shell_match = re.search(r"var SHELL\s*=\s*\[(.*?)\];", (DIST / "sw.js").read_text(encoding="utf-8"), re.DOTALL)
    shell = re.findall(r'"([^"]+)"', shell_match.group(1))
    precache_bytes = sum((DIST / ("index.html" if entry == "./" else local_rel(entry))).stat().st_size for entry in shell)
    print(f"built dist/ ({len(copied)} files, {dist_bytes} bytes; SW precache {precache_bytes} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
