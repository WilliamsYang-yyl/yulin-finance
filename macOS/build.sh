#!/bin/bash
# Run from a clean checkout on a Mac with the Xcode Command Line Tools.
set -euo pipefail
umask 022
cd "$(dirname "$0")"

if [[ "$(uname -s)" != Darwin ]]; then
    printf '%s\n' '请在运行 macOS 13 或更高版本的 Mac 上构建。' >&2
    exit 1
fi
if ! /usr/bin/xcrun --find swiftc >/dev/null 2>&1; then
    printf '%s\n' '请先运行 xcode-select --install 安装开发者命令行工具。' >&2
    exit 1
fi
if [[ -L ../dist || -L ../web || -L ../bridge ]]; then
    printf '%s\n' '为防止意外混入其他文件，构建目录不能是符号链接。' >&2
    exit 1
fi
mkdir -p ../dist
output="../dist/Yulin Finance.app"
# Preserve any existing output. Never merge an older bundle into the fresh build.
if [[ -e "$output" || -L "$output" ]]; then
    printf '%s\n' 'dist 中已有 Yulin Finance.app，请先将上一版移走，再重新构建。' >&2
    exit 1
fi
stage="$(mktemp -d ../dist/.build.XXXXXXXX)"
trap 'rm -rf "$stage"' EXIT
app="$stage/Yulin Finance.app"
res="$app/Contents/Resources"
bin="$app/Contents/MacOS/YulinFinance"
mkdir -p "$app/Contents/MacOS" "$res/web"
copy_resource() {
    if [[ ! -f "$1" || -L "$1" ]]; then
        printf '构建缺少普通文件 %s\n' "$1" >&2
        exit 1
    fi
    # Copy bytes only. Do not inherit Finder metadata, resource forks or extended attributes.
    cat "$1" > "$2"
}

# Public resources are enumerated by name. Never copy a whole source or data directory.
copy_resource Info.plist "$app/Contents/Info.plist"
for asset in index.html app.js core.js styles.css echarts.min.js icon.svg; do
    copy_resource "../web/$asset" "$res/web/$asset"
done
for script in codex_review.py yulin_ledger.py verify_ledger.py; do
    copy_resource "../bridge/$script" "$res/$script"
done
/usr/bin/plutil -lint "$app/Contents/Info.plist"
printf '%s\n' '正在构建 Yulin Finance…'
compile_swift() {
    /usr/bin/xcrun swiftc -swift-version 5 -target "$(uname -m)-apple-macosx13.0" \
        -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -lsqlite3 \
        main.swift LedgerStore.swift LocalBridge.swift "$@"
}
# The test executable and all synthetic sentinels stay outside the release bundle.
compile_swift -Onone -D YULIN_SELF_TEST SelfTest.swift -o "$stage/test"
"$stage/test" --self-test
compile_swift -O -o "$bin"
/usr/bin/xcrun swift MakeIcon.swift "$res/AppIcon.icns"
/usr/bin/codesign --force --sign - --timestamp=none "$app"
/usr/bin/codesign --verify --strict "$app"

[[ ! -e "$output" && ! -L "$output" ]] || exit 1
mv "$app" "$output"
printf '%s\n' '构建和数据库自检完成，应用位于 dist/Yulin Finance.app。'
