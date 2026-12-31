#!/usr/bin/env python3
"""Build a deterministic, enumerated source distribution. No repository history or local files."""
import argparse
from pathlib import Path
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
FILES = """
.github/workflows/build.yml
.gitignore
LICENSE
README.md
THIRD_PARTY_NOTICES.md
bridge/codex_review.py
bridge/verify_ledger.py
bridge/yulin_ledger.py
macOS/Build.command
macOS/Info.plist
macOS/LedgerStore.swift
macOS/LocalBridge.swift
macOS/MakeIcon.swift
macOS/SelfTest.swift
macOS/build.sh
macOS/main.swift
scripts/build_web.py
scripts/release.py
tests/test_bridge.py
tests/test_web.py
web/app.js
web/core.js
web/echarts.min.js
web/icon.svg
web/index.html
web/styles.css
""".split()
EXECUTABLES = {'macOS/Build.command', 'macOS/build.sh'}
CHECKS = {
    "secret": rb"(?i)(?:sk-(?:proj-)?[a-z0-9_-]{25,}|gh[pousr]_[a-z0-9]{24,}|github_pat_[a-z0-9_]{32,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)",
    "private path": rb"/(?:Users|home)/[A-Za-z0-9_.-]+/|libfile_[a-z0-9_]+",
    "embedded ledger": rb'["\x27]adds["\x27]\s*:\s*\[\s*\[\s*\d{8,}|SQLite format 3\x00',
    "embedded image or archive": rb'(?i)base64,[0-9a-z+/]{100,}',
    "transaction key": rb'["\x27][01a][a-z0-9]{13}["\x27]',
}


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def collect():
    contents = {}
    for name in FILES:
        path = ROOT / name
        require(path.is_file() and path.resolve() == path and path.stat().st_nlink == 1,
                f"Missing file, link, or unexpected path for {name}")
        data = path.read_bytes()
        data.decode("utf-8")
        require(b"\0" not in data, f"Binary data in {name}")
        for kind, pattern in CHECKS.items():
            require(not re.search(pattern, data), f"Review {kind} in {name}")
        contents[name] = data
    js = contents["web/app.js"]
    require(b"db={adds:[],changes:{},rules:[]," in js, "Verify empty initial state")
    require(js.count(b"localStorage.getItem(") == 1 and b"localStorage.getItem(cache)" in js
            and b"cache='yulin-open-v1'" in js, "Verify local storage isolation")
    require(b"connect-src 'none'" in contents["web/index.html"], "Verify web network policy")
    require(not re.search(rb'\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(',
                          js + contents["web/core.js"]), "Review web requests")
    if (ROOT / ".git").exists():
        listing = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
        names = {item.decode() for item in listing.split(b"\0") if item}
        require(names == set(FILES), "Review Git tracked files against the distribution list")
    return contents


def pack(contents):
    dist = ROOT / "dist"
    require(not dist.is_symlink(), "Invalid build directory")
    dist.mkdir(exist_ok=True)
    path = dist / "Yulin-Finance-Open-Source.zip"
    require(not path.is_symlink() and not path.exists(), "Move the previous source archive first")
    with ZipFile(path, "x") as bundle:
        for name, data in contents.items():
            info = ZipInfo("Yulin-Finance/" + name, (2000, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if name in EXECUTABLES else 0o100644) << 16
            bundle.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(path) as bundle:
        require(bundle.testzip() is None, "Corrupt archive")
        require(bundle.namelist() == ["Yulin-Finance/" + n for n in FILES], "Unexpected files")
        for name, data in contents.items():
            require(bundle.read("Yulin-Finance/" + name) == data, f"Content mismatch in {name}")
    print(f"Built dist/{path.name}")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true", help="inspect files without writing")
    args = cli.parse_args()
    files = collect()
    print(f"{len(files)} public files checked. Always review changes before publication.")
    if not args.check:
        pack(files)
