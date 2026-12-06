#!/usr/bin/env bash
# every: 60
# Hourly public track record (scripts/track.js): records new 1H/4H setups on the 25 busiest Gate perpetuals and scores
# open ones, then adds ONE commit on top of the track-data branch and pushes WITHOUT force, like
# .github/workflows/track.yml. Finished records are never edited. If the branch can't be read the job stops (it never
# starts the record over); if GitHub's job pushed in the meantime the push is refused and the next hour tries again.
set -euo pipefail
REPO="${RADAR_REPO:-git@github.com:876lab/futures-radar.git}"
W="$RADAR_STATE/track"; rm -rf "$W"
if ! git clone -q --depth 5 --branch track-data "$REPO" "$W"; then echo "track: could not read the track-data branch; stopping"; exit 1; fi
TRACK_EXISTING=1 node "$RADAR_APP/scripts/track.js" "$RADAR_APP/index.html" "$W/track.json"
cd "$W"
git add track.json
if git diff --cached --quiet; then echo "track: nothing changed"; exit 0; fi
git -c user.name="futures-radar server" -c user.email="server@futures-radar.invalid" commit -q -m "Track record $(date -u +%Y-%m-%dT%H:%MZ) (server)"
git push -q origin track-data
echo "track: pushed"
