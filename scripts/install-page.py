#!/usr/bin/env python3
"""Render the four Siraj Munir downloads, or check a deployed page's links."""

import re
import sys
from html.parser import HTMLParser
from pathlib import Path

RELEASES = "https://github.com/mhassan9021/Siraj-Munir/releases"
ASSET = r"sirajmunir(?:_[0-9.]+_all\.ipk|-tizen-[0-9.]+\.wgt|-android\.apk|-windows-64bit-folder\.zip)"
DOWNLOAD = rf"{re.escape(RELEASES)}/(?:latest/download|download/[^/\"\s]+)/({ASSET})"
PILL = r'(<div class="pill">)[0-9.]+( · preview</div>)'


class InstallLinks(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.links = []
        self.feed(page)

    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href") or ""
        if tag == "a" and href.startswith((RELEASES + "/download/", RELEASES + "/latest/download/")):
            self.links.append(href)


def main(mode, version, tag, path):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", tag):
        raise ValueError("invalid release version or tag")
    prefix = f"{RELEASES}/download/{tag}/"
    names = [f"sirajmunir_{version}_all.ipk", f"sirajmunir-tizen-{version}.wgt",
             "sirajmunir-android.apk", "sirajmunir-windows-64bit-folder.zip"]
    expected = [prefix + name for name in names]
    page = Path(path).read_text(encoding="utf-8")
    if mode == "render":
        page, replaced = re.subn(PILL, rf"\g<1>{version}\2", page)
        if replaced != 1:
            raise ValueError("expected one install page version badge")
        page = re.sub(r"sirajmunir_[0-9.]+_all\.ipk", names[0], page)
        page = re.sub(r"sirajmunir-tizen-[0-9.]+\.wgt", names[1], page)
        page = re.sub(DOWNLOAD, lambda m: prefix + m[1], page)
    if not re.search(rf'<div class="pill">{re.escape(version)} · preview</div>', page):
        raise ValueError(f"version badge is not {version}")
    if sorted(InstallLinks(page).links) != sorted(expected):
        raise ValueError(f"expected exactly four install links, all pinned to {tag}")
    sys.stdout.write(page if mode == "render" else "\n".join(expected) + "\n")


if __name__ == "__main__":
    if len(sys.argv) != 5 or sys.argv[1] not in {"render", "links"}:
        sys.exit("usage: install-page.py {render|links} VERSION TAG HTML")
    try:
        main(*sys.argv[1:])
    except (OSError, ValueError) as exc:
        sys.exit(f"install page: {exc}")
