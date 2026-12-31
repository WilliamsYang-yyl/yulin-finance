#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
/bin/bash ./build.sh
/usr/bin/open -R "../dist/Yulin Finance.app"
