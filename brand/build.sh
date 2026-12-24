#!/bin/sh
# Redraws the icons and the link preview in public/ (macOS: needs rsvg-convert and Google Chrome).
set -e
cd "$(dirname "$0")"
OUT=../public
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

rsvg-convert -w 180 app-icon.svg -o $OUT/apple-touch-icon.png
rsvg-convert -w 192 app-icon.svg -o $OUT/icon-192.png
rsvg-convert -w 512 app-icon.svg -o $OUT/icon-512.png

for size in 16 32 48; do rsvg-convert -w $size $OUT/favicon.svg -o "$TMP/$size.png"; done
python3 - "$TMP" $OUT/favicon.ico <<'PY'
import struct, sys
folder, out = sys.argv[1:]
images = [(size, open(f"{folder}/{size}.png", "rb").read()) for size in (16, 32, 48)]
offset = 6 + 16 * len(images)
head, body = struct.pack("<HHH", 0, 1, len(images)), b""
for size, data in images:
    head += struct.pack("<BBBBHHII", size, size, 0, 0, 1, 32, len(data), offset + len(body))
    body += data
open(out, "wb").write(head + body)
PY

"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$TMP/chrome" \
  --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 \
  --virtual-time-budget=5000 --screenshot="$PWD/$OUT/og.png" "file://$PWD/og.html"
