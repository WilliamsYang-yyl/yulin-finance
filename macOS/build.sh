#!/bin/bash
# Run in a clean checkout with Xcode Command Line Tools on macOS 13+.
set -euo pipefail
umask 022
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != Darwin ]]; then
    printf '%s\n' '请在运行 macOS 13 或更高版本的 Mac 上构建。' >&2
    exit 1
fi
if ! /usr/bin/xcrun --find clang >/dev/null 2>&1; then
    printf '%s\n' '请先运行 xcode-select --install 安装开发者命令行工具。' >&2
    exit 1
fi
for directory in macOS bridge web scripts dist; do
    if [[ -L "$directory" ]]; then
        printf '构建目录不能是符号链接 %s\n' "$directory" >&2
        exit 1
    fi
done
mkdir -p dist
output="dist/岁余.app"
if [[ -e "$output" || -L "$output" || -L dist/Year-by-Year.html ]]; then
    printf '%s\n' '请移走 dist 下的旧版岁余.app 或 HTML 符号链接，再重新构建。' >&2
    exit 1
fi
stage="$(mktemp -d dist/.build.XXXXXXXX)"
trap 'rm -rf "$stage"' EXIT
app="$stage/岁余.app"
res="$app/Contents/Resources"
bin="$app/Contents/MacOS/YearByYear"
mkdir -p "$app/Contents/MacOS" "$res/web"
copy_resource() {
    if [[ ! -f "$1" || -L "$1" ]]; then
        printf '构建缺少普通文件 %s\n' "$1" >&2
        exit 1
    fi
    # Copy plain bytes, never resource forks or extended attributes.
    cat "$1" > "$2"
}

python3 -B scripts/build_web.py
copy_resource macOS/Info.plist "$app/Contents/Info.plist"
/usr/bin/plutil -lint "$app/Contents/Info.plist"
copy_resource dist/Year-by-Year.html "$res/web/index.html"
for file in LICENSE THIRD_PARTY_NOTICES.md; do
    copy_resource "$file" "$res/$file"
done
for file in YY.icns YY.svg YY-A.png YY-B.png YY-C.png YY-D.png; do
    copy_resource "macOS/$file" "$res/$file"
done
for file in codex_review.py yy_ledger.py verify_ledger.py; do
    copy_resource "bridge/$file" "$res/$file"
done

# Exercise the empty ledger, version check and automatic backup under a temporary home.
mkdir -p "$stage/test-home/Library"
/usr/bin/xcrun clang -ImacOS -x c - -lsqlite3 -o "$stage/test" <<'C'
#include "ledger.h"
int main(int argc, char **argv) {
    if (argc != 2 || !openLedger(argv[1])) return 1;
    if (revision(book) != 0 || number(book, "SELECT count(*) FROM transactions") != 0) return 2;
    const char *empty = "{\"adds\":[],\"changes\":{},\"rules\":[]}";
    if (commitLedger(0, empty, "[]") != 1 || !validDB(book)) return 3;
    if (commitLedger(0, empty, "[]") || revision(book) != 1) return 4;
    return sqlite3_close(book);
}
C
"$stage/test" "$stage/test-home"

/usr/bin/xcrun clang -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 \
    -O2 -fobjc-arc -fobjc-exceptions -fblocks macOS/main.m \
    -framework AppKit -framework Foundation -framework WebKit -lsqlite3 -o "$bin"
/usr/bin/codesign --force --sign - --timestamp=none "$app"
/usr/bin/codesign --verify --strict "$app"
[[ ! -e "$output" && ! -L "$output" ]] || exit 1
mv "$app" "$output"
printf '%s\n' '构建与数据库自检完成，应用位于 dist/岁余.app。'
