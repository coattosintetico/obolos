#!/usr/bin/env bash
# Renders the dashboard at phone width with headless Firefox and prints the PNG path.
#
# Usage: test/screenshot.sh NAME [HEIGHT] [build.js options...]
#   e.g. test/screenshot.sh oct-dark 900 --theme dark --today 2026-10-18 --click '[data-day="2"]'
#
# Output goes to test/out/NAME.{html,png} (git-ignored).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
name=$1
height=${2:-2000}
shift $(($# >= 2 ? 2 : 1))

mkdir -p "$here/out"
node "$here/build.js" --out "$here/out/$name.html" "$@"

# A throwaway profile lets this run while a normal Firefox window is open
profile=$(mktemp -d)
trap 'rm -rf "$profile"' EXIT
timeout 60 firefox --headless --no-remote --profile "$profile" --window-size="400,$height" \
  --screenshot "$here/out/$name.png" "file://$here/out/$name.html" >/dev/null 2>&1
echo "$here/out/$name.png"
