#!/usr/bin/env bash
# Top functions by self CPU time from V8 .cpuprofile files (node --cpu-prof).
# Usage: hotspots.sh <profile-dir-or-file> [top=15]
set -euo pipefail

src=${1:?usage: hotspots.sh <profile-dir-or-file> [top]}
top=${2:-15}
command -v jq >/dev/null || { echo "jq is required" >&2; exit 2; }

if [[ -d $src ]]; then
  files=("$src"/*.cpuprofile)
else
  files=("$src")
fi
[[ -e ${files[0]} ]] || { echo "no .cpuprofile in $src" >&2; exit 1; }

# Several profiles (e.g. vitest workers) are merged by function+file+line.
jq -rs --argjson top "$top" --arg cwd "$PWD/" '
  [ .[] as $p
    | (($p.endTime - $p.startTime) / ([($p.samples | length), 1] | max)) as $us_per_sample
    | $p.nodes[]
    | select(.hitCount > 0)
    | .callFrame as $f
    | select($f.functionName | IN("(idle)", "(program)", "(root)") | not)
    | select(($f.url | startswith("node:")) | not)
    | { fn: (if $f.functionName == "" then "(anonymous)" else $f.functionName end),
        where: (if $f.url == "" then "-" else "\($f.url | sub("^file://"; "") | ltrimstr($cwd)):\($f.lineNumber + 1)" end),
        ms: (.hitCount * $us_per_sample / 1000) } ]
  | group_by(.fn + .where)
  | map({ fn: .[0].fn, where: .[0].where, ms: (map(.ms) | add) })
  | (map(.ms) | add) as $total
  | sort_by(-.ms)
  | .[:$top][]
  | "\(.ms * 10 | round / 10)ms\t\(.ms / $total * 1000 | round / 10)%\t\(.fn)\t\(.where)"
' "${files[@]}" | column -t -s $'\t'
