#!/bin/bash
# The start dialog's preview pictures: render them from the 3D stage, then make them small.
#   tools/previews/make.sh            all of them
#   tools/previews/make.sh "Theatre"  one (a -g pattern)
# Needs nothing running on 5218/8241 (it starts its own dev server and fake box there).
set -e
cd "$(dirname "$0")/../.."
mkdir -p tools/previews/out src/assets/previews
for s in $(ss -ltnp | grep -E ":5218|:8241" | grep -oP 'pid=\K\d+'); do kill $s; done; sleep 1
PW_PORT=5218 FAKE_PORT=8241 WAIT=${WAIT:-14000} nice -n 19 npx playwright test -c tools/previews ${1:+-g "$1"}
# (a dim one, house lights or a slow look: lifted a little, so it reads on a small card)
for f in tools/previews/out/*.png; do
  lift=$(magick "$f" -colorspace gray -format '%[fx:mean<0.05]' info:)
  magick "$f" $([ "$lift" = 1 ] && echo -level 0%,55% -modulate 100,110) -resize 800x450 -quality 72 "src/assets/previews/$(basename "${f%.png}").webp"
done
ls -la src/assets/previews
