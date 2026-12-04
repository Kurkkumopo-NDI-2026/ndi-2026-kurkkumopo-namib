# greenskill-analyser

Claude skill for the Nuit de l'Info 2026 "Eco-conception" challenge: detect and fix code that wastes CPU, memory, I/O or network, **with measured proof**.

## What makes it different

1. **Profile-guided.** It runs the code (`node --cpu-prof`) and fixes only hot spots. Cold code is left alone and reported as "skipped, cold".
2. **Measured before/after.** `bench.sh` gives CPU time, wall time, peak RAM and an energy/CO₂e estimate for each fix.
3. **Safe.** `guard.sh` snapshots files, runs the tests, and rolls back automatically if they fail.
4. **Learns the project.** Each proven fix is added to `references/project-patterns.md` and reused next time.
5. **Lean itself.** grep pre-filters before reading code, and reference sections are loaded only when needed, to save tokens.

## Use

In Claude Code, from this repo:

- `/greenskill-analyser` (on the current diff, or the whole repo)
- or plain words: "reduce the consumption of backend/src/app.ts", « réduis la consommation de … »

The report is written to [`green-reports/`](../../../green-reports/).

## Proof

- Demo run: [green-reports/2026-12-03-demo-sample-app.md](../../../green-reports/2026-12-03-demo-sample-app.md): CPU −97 %, one bad fix rolled back by the tests, cold code left alone.
- Script self-check: `bash .claude/skills/greenskill-analyser/scripts/selftest.sh`
- Trigger and judgement test cases (including two traps where the right answer is "change nothing"): [evals/evals.json](evals/evals.json)

## Layout

| Path | Role |
|---|---|
| `SKILL.md` | Triggers and procedure read by Claude |
| `references/patterns.md` | Anti-pattern catalogue (CPU, memory, I/O, front, infra) with grep pre-filters |
| `references/project-patterns.md` | Patterns learned on this project |
| `scripts/hotspots.sh` | Top functions by CPU time from `.cpuprofile` files |
| `scripts/bench.sh` | Before/after measurement + energy estimate |
| `scripts/guard.sh` | Snapshot, test, automatic rollback |
| `scripts/selftest.sh` | Checks the three scripts |
| `evals/evals.json` | Test prompts with expected behaviour |

Scripts are bash + jq (no JS) so SonarCloud does not count them as uncovered code.
Energy figures are estimates (CPU time × 15 W/core × 50 gCO₂e/kWh, overridable via `WATTS_PER_CORE` and `CARBON_G_PER_KWH`), not hardware measurements.
