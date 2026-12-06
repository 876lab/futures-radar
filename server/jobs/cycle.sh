#!/usr/bin/env bash
# every: 60
# Crypto cycle gauge, halving clock and Bitcoin bottom conditions (scripts/cycle.js), hourly, published to the cycle-data
# branch (the same script and branch as .github/workflows/cycle.yml, which runs once a day). From the server the funding
# check can include Binance and Bybit, which refuse GitHub's servers.
set -euo pipefail
OUT="$RADAR_STATE/out"; mkdir -p "$OUT"
node "$RADAR_APP/scripts/cycle.js" "$RADAR_APP/index.html" "$OUT/cycle.json"
bash "$RADAR_APP/server/publish.sh" cycle-data "$OUT/cycle.json"
