---
name: greenskill-analyser
description: Eco-design for code. Detects and fixes code structures that waste CPU, memory, I/O or network, measuring before and after. Use when asked to "reduce the consumption / energy / resource usage of …", "make this code greener / leaner", "eco-design", "green code", or in French « réduis la consommation de … », « optimise l'impact écologique », « éco-conception », « rends ce code plus sobre », or via /greenskill-analyser.
---

# greenskill-analyser

Principle: **measure before acting, prove after**. Only fix what really costs.
Cold code (rarely executed) is not optimised: report it as "skipped, cold" and keep it readable.

Scripts live in `scripts/` (bash + jq, nothing to install). `SKILL_DIR` = the folder of this file.

## 1. Scope

- Scope = the code the user named; otherwise the current diff (`git diff --name-only`); otherwise the whole repo.
- Read `references/project-patterns.md` (patterns already learned on this project) first.
- Follow the repo rules (AGENT.md / CLAUDE.md): no commit unless asked, tests green, untouchable files stay untouched.

## 2. Measure: find the hot spots

A CPU profile shows where time goes. It needs a scenario that exercises the code:

- prefer a scenario script written **in the scratchpad, never in the repo**, that runs the real hot path many times (e.g. a game loop: every frame of a whole game; a Hono API: `npm run build`, then import `dist/app.js` and call `app.request("/api/...")` in a loop). TypeScript sources with extension-less imports: bundle the scenario first with the project's bundler, e.g. `npx rolldown scenario.ts --platform node --format esm -o scenario.mjs`. Run it with `node --cpu-prof --cpu-prof-dir=$PROF scenario.mjs`;
- profiling the test suite (`NODE_OPTIONS="--cpu-prof ..." npm test`) mostly shows the test tooling (vite, rolldown, npm): Vitest workers do not write their profile. Use it only as a last resort.

Then: `bash $SKILL_DIR/scripts/hotspots.sh $PROF 15`
→ functions sorted by self CPU time. `(garbage collector)` near the top = memory churn (allocations in a loop).

Shell scripts you write for measurements: run them with `bash`. zsh does not split `$var` into words, so `for u in $urls` loops once.

Caution: a CPU profile does not see I/O or network wait. Look for I/O patterns (step 3) everywhere in scope, hot or not: a network call in a loop also costs on the remote server.

## 3. Detect

Read only the hot files plus the I/O scope. From `references/patterns.md` load only the section you need (CPU, Memory, I/O, Front, Infra). Each section gives a `grep` pre-filter: run it before reading code, to save tokens.

For each candidate, decide:

| Situation | Decision |
|---|---|
| hot (top of the profile), or I/O/network multiplied by a loop | fix |
| cold, negligible gain | **do not fix**, list as "skipped, cold" |
| fix hurts readability for < 5 % gain | do not fix, explain why |

## 4. Fix, with a safety net

For each fix kept:

1. Bench before: `bash $SKILL_DIR/scripts/bench.sh -n 5 -- <scenario command>`
2. Snapshot: `bash $SKILL_DIR/scripts/guard.sh snapshot <files to edit>`
3. Smallest diff that fixes it, same observable behaviour.
4. Tests: `bash $SKILL_DIR/scripts/guard.sh check -- npm test` (in the right folder). Failure ⇒ files restored automatically; drop this fix and note it.
5. Bench after, same command, same `-n`.

## 5. Learn

Fix accepted and proven ⇒ append an entry to `references/project-patterns.md` (format at the top of the file). The next analysis reuses it: the skill grows with the project.

## 6. Report

Write the report to `green-reports/<YYYY-MM-DD>-<scope>.md` at the repo root (versioned proof), with the applied diff, and give the user its path. Three-line summary in the chat.

```markdown
## Greenskill report — <scope>

Scenario: `<command>` · profile: top 3 = <functions>

| File:line | Problem | Resource | Fix | Before → After |
|---|---|---|---|---|
| src/x.ts:42 | find() inside a loop (O(n²)) | CPU | indexed Map | cpu 1.20 s → 0.08 s |

Skipped (cold / negligible gain): …
Dropped (tests red): …
Estimated energy: X Wh → Y Wh per scenario run (estimate, see bench.sh assumptions).
```

Always say that energy is an **estimate** (CPU time × assumed power), not a hardware measurement.
