#!/usr/bin/env bash
# Run a command N times; report median wall/CPU time, peak RSS and an energy ESTIMATE.
# Usage: bench.sh [-n runs] -- <command> [args...]
# Energy hypotheses (override via env): WATTS_PER_CORE=15 (CPU power per busy core),
# CARBON_G_PER_KWH=50 (order of magnitude of the French grid; check the RTE/ADEME figure of the year).
set -euo pipefail

runs=5
if [[ ${1:-} == -n ]]; then runs=$2; shift 2; fi
if [[ ${1:-} == -- ]]; then shift; fi
[[ $# -gt 0 ]] || { echo "usage: bench.sh [-n runs] -- <command>" >&2; exit 2; }
watts=${WATTS_PER_CORE:-15}
carbon=${CARBON_G_PER_KWH:-50}

# BSD time (macOS) uses -l, GNU time (Linux) uses -v.
if /usr/bin/time -l true >/dev/null 2>&1; then tflag=-l; else tflag=-v; fi

out=$(mktemp)
trap 'rm -f "$out"' EXIT
results=""
for ((i = 0; i < runs; i++)); do
  /usr/bin/time "$tflag" "$@" >/dev/null 2>"$out" || { cat "$out" >&2; echo "command failed" >&2; exit 1; }
  # One line per run: wall_s cpu_s rss_mb
  results+=$(awk '
    / real .* user .* sys/ { wall = $1; cpu = $3 + $5 }                        # BSD
    /maximum resident set size/ && !/kbytes/ { rss = $1 / 1048576 }             # BSD, bytes
    /User time \(seconds\)/ { cpu += $NF }                                     # GNU
    /System time \(seconds\)/ { cpu += $NF }
    /Elapsed \(wall clock\)/ { n = split($NF, t, ":"); wall = t[n] + (n > 1 ? t[n-1] * 60 : 0) + (n > 2 ? t[n-2] * 3600 : 0) }
    /Maximum resident set size \(kbytes\)/ { rss = $NF / 1024 }
    END { printf "%.3f %.3f %.1f\n", wall, cpu, rss }' "$out")$'\n'
done

printf '%s' "$results" | awk -v runs="$runs" -v w="$watts" -v c="$carbon" '
  { wall[NR] = $1; cpu[NR] = $2; if ($3 > rss) rss = $3 }
  function median(a, n,   i, j, t) {
    for (i = 2; i <= n; i++) for (j = i; j > 1 && a[j-1] > a[j]; j--) { t = a[j]; a[j] = a[j-1]; a[j-1] = t }
    return n % 2 ? a[(n+1)/2] : (a[n/2] + a[n/2+1]) / 2
  }
  END {
    mc = median(cpu, NR); mw = median(wall, NR); wh = mc * w / 3600
    printf "runs=%d wall_s=%.3f cpu_s=%.3f peak_rss_mb=%.1f energy_wh=%.6f co2e_mg=%.3f\n", runs, mw, mc, rss, wh, wh * c
    printf "(estimate: cpu_s x %s W/core, %s gCO2e/kWh)\n", w, c
  }'
