#!/usr/bin/env bash
# every: 60
# Hourly market snapshot (Gate order-book depth, open interest, funding, liquidations for the 30 busiest perpetuals),
# published to the market-data branch: the same script and branch as .github/workflows/market.yml, whose schedule GitHub
# has been starting only every 6-24 hours. Rows are keyed by hour and market, so both writing does no harm.
# Safety: if the merged file would hold far fewer rows than the one on GitHub (the previous file couldn't be read),
# it is not published, so 90 days of history can never be wiped by one bad run.
set -euo pipefail
OUT="$RADAR_STATE/out"; mkdir -p "$OUT"
REPO="${RADAR_REPO:-git@github.com:876lab/futures-radar.git}"
python3 -I "$RADAR_APP/scripts/snapshot.py" "$OUT/market.json"
old=0
if git -C "$RADAR_APP" fetch -q --depth 1 "$REPO" market-data 2>/dev/null; then
  git -C "$RADAR_APP" show FETCH_HEAD:market.json >"$OUT/market.prev.json" 2>/dev/null || true
  old=$(python3 -I -c 'import json,sys
try: print(len(json.load(open(sys.argv[1])).get("rows") or []))
except Exception: print(0)' "$OUT/market.prev.json")
fi
new=$(python3 -I -c 'import json,sys; print(len(json.load(open(sys.argv[1]))["rows"]))' "$OUT/market.json")
if [ "$new" -lt $(( old * 9 / 10 )) ]; then echo "market: $new rows vs $old on GitHub, not published"; exit 1; fi
bash "$RADAR_APP/server/publish.sh" market-data "$OUT/market.json"
echo "market: published $new rows (GitHub had $old)"
