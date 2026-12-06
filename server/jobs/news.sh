#!/usr/bin/env bash
# every: 15
# News feed (headlines, Fear & Greed, VIX, economic calendar, delisting notices) every 15 minutes, published to the
# news-data branch: the same script and branch as .github/workflows/news.yml, whose schedule GitHub has been starting only
# every 6-24 hours since late Nov 2026 (the red health check). Both may publish for now; each replaces the branch with a
# complete file, so the newest one wins. A thin run (under 20 headlines) is not published, so a bad fetch here never
# replaces a good file.
set -euo pipefail
OUT="$RADAR_STATE/out"; mkdir -p "$OUT"
python3 -I "$RADAR_APP/scripts/fetch_news.py" "$OUT/news.json"
n=$(python3 -I -c 'import json,sys; print(len(json.load(open(sys.argv[1])).get("items") or []))' "$OUT/news.json")
if [ "$n" -lt 20 ]; then echo "news: only $n headlines, not published"; exit 1; fi
bash "$RADAR_APP/server/publish.sh" news-data "$OUT/news.json"
