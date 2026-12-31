#!/usr/bin/env python3
"""Build one offline HTML file from the six public web assets. Python 3.9+."""
import base64
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def asset(name):
    path = WEB / name
    if WEB.is_symlink() or path.is_symlink() or not path.is_file():
        raise ValueError(f"Invalid web asset {name}")
    return path.read_text(encoding="utf-8")


def standalone():
    html = asset("index.html")
    svg = base64.b64encode(asset("icon.svg").encode()).decode("ascii")
    icon = "data:image/svg+xml;base64," + svg
    html = html.replace('href="icon.svg"', f'href="{icon}"')
    html = html.replace('<link rel="stylesheet" href="styles.css">',
                        "<style>\n" + asset("styles.css") + "</style>")
    hashes = []
    for name in ("echarts.min.js", "core.js", "app.js"):
        js = asset(name).replace('src="icon.svg"', f'src="{icon}"')
        if re.search(r"</script", js, re.I):
            raise ValueError(f"Unexpected closing tag in {name}")
        digest = base64.b64encode(hashlib.sha256(js.encode()).digest()).decode("ascii")
        hashes.append(f"'sha256-{digest}'")
        tag = f'<script src="{name}"></script>'
        if html.count(tag) != 1:
            raise ValueError(f"Unexpected script tag count for {name}")
        html = html.replace(tag, "<script>" + js + "</script>")
    if "script-src 'self';" not in html or 'src="icon.svg"' in html:
        raise ValueError("Unexpected HTML template")
    return html.replace("script-src 'self';", "script-src " + " ".join(hashes) + ";").encode()


if __name__ == "__main__":
    dist = ROOT / "dist"
    if dist.is_symlink():
        raise ValueError("Invalid output directory")
    dist.mkdir(exist_ok=True)
    output = dist / "Yulin-Finance-Open.html"
    if output.is_symlink():
        raise ValueError("Invalid destination")
    content = standalone()
    with output.open("xb") as dest:
        dest.write(content)
    print(f"Built dist/{output.name} ({len(content)} bytes)")
