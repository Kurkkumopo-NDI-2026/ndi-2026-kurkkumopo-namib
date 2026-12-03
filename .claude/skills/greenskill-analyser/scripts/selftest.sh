#!/usr/bin/env bash
# Self-check of the three scripts. Usage: bash selftest.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# hotspots: a named hot function must come out on top.
node --cpu-prof --cpu-prof-dir="$tmp/prof" -e '
  function hotSquareSum(n) { let s = 0; for (let i = 0; i < n; i++) s += Math.sqrt(i) * i; return s; }
  let x = 0; for (let k = 0; k < 40; k++) x += hotSquareSum(2e6); console.log(x > 0);' >/dev/null
bash "$here/hotspots.sh" "$tmp/prof" 3 | grep -q hotSquareSum
echo "ok hotspots"

# bench: summary line with every metric.
bash "$here/bench.sh" -n 2 -- node -e '1' | grep -qE '^runs=2 wall_s=[0-9.]+ cpu_s=[0-9.]+ peak_rss_mb=[0-9.]+ energy_wh=[0-9.]+ co2e_mg=[0-9.]+$'
echo "ok bench"

# guard: red tests restore the file, green tests keep the edit.
export GREENSKILL_GUARD_DIR="$tmp/guard"
cd "$tmp"
echo original > f.txt
bash "$here/guard.sh" snapshot f.txt 2>/dev/null
echo broken > f.txt
! bash "$here/guard.sh" check -- false 2>/dev/null
[[ $(cat f.txt) == original ]]
echo better > f.txt
bash "$here/guard.sh" check -- true 2>/dev/null
[[ $(cat f.txt) == better ]]
echo "ok guard"
