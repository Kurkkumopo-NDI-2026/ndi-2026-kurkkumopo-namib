# Patterns learned on this project

The skill appends an entry here after each accepted and measured fix. Read it at the start of every analysis.

Format:

```markdown
### <short name> — <date>
- Where: `path/file.ts:line` (and where to look for similar cases)
- Sign: <what gives it away in the code or the profile>
- Fix: <what was done>
- Measured gain: <before → after, bench command>
```

<!-- entries below -->

### Live monitors rebuild their pages every frame — 2026-12-04
- Where: `frontend/src/view/pages.ts` (`LIVE_PAGES`, called by `scene/liveMonitor.ts` on every frame); same shape in any `src/view/*` builder called from `main.ts` `frame()`
- Sign: `shout` (Unicode `normalize` + `\p{M}` regex) at 50 % of the frame logic in a whole-raid scenario
- Fix: bounded memo cache (1024 entries) in `shout`; strings are immutable, so no shared-reference risk
- Measured gain: whole raid at 60 fps, CPU 2.92 s → 1.89 s (`bench.sh -n 5 -- node scenario.mjs`)

### nginx served the game raw — 2026-12-04
- Where: `frontend/Dockerfile`, `frontend/nginx.conf`
- Sign: `curl -D -` on the image shows no `Content-Encoding` and no `Cache-Control`; `/etc/nginx/nginx.conf` has `#gzip on;`
- Fix: gzip for JS/CSS/JSON/SVG/.glb, `immutable` cache on `/assets/`, `no-cache` + ETag elsewhere
- Measured gain: first visit 3.87 MB → 2.01 MB (24 files); repeat visit: bundle from cache, unchanged models answer 304

### Frame loop rewrote unchanged text into the DOM — 2026-12-04
- Where: `frontend/src/main.ts` `frame()` and the `show*` painters it calls; any new per-frame DOM write must go through `put()`
- Sign: MutationObserver in the running page counts ~50 mutations per frame with the HUD standing still (`textContent`, `hidden`, `className` set to the same value)
- Fix: `put(target, key, value)` writes only when the value differs
- Measured gain: 50 → 0.07 DOM mutations per frame during a running mission (7 800 → 19 over 5 s); MutationObserver protocol in `patterns.md` › Front

### Best runs sorted the whole table — 2026-12-04
- Where: `backend/src/adapters/runs.ts` (`BEST`: `ORDER BY score DESC, id ASC LIMIT ?`); check any new query on `runs` with `EXPLAIN QUERY PLAN`
- Sign: `database.js` `all()` at 32 % of the API scenario CPU, growing with the number of runs
- Fix: `CREATE INDEX IF NOT EXISTS runs_best ON runs (score DESC, id ASC)` in `SCHEMA`; a test checks the query plan
- Measured gain: 2 000 reads of the record on 50 000 runs, CPU 5.27 s → 0.43 s (`bench.sh -n 5 -- node best.mjs`)

### Per-tick helpers allocated per cell — 2026-12-04
- Where: `frontend/src/game/exploration.ts` `cellsWithin` (called by `explore()` every tick while the survey drone flies); `frontend/src/terminal/canvas.ts` (a new `Canvas` per page and per live frame)
- Sign: `flatMap` / `Array.from` callbacks at the top of the terminal scenario profile; `Math.hypot` in a per-tick loop
- Fix: plain loop + `push` and squared distance in `cellsWithin`; `new Array(width).fill(BLANK)` for the grid; `for…of` over the string instead of `[...text]`
- Measured gain: `cellsWithin` 200 000 calls, CPU 1.19 s → 0.12 s; one curl player for an hour (1 800 pages + live frames), CPU 0.88 s → 0.69 s, RSS 115 → 96 MB (`bench.sh -n 5 -- node scenario.mjs`)

### New painters bypassed `put()` — 2026-12-04
- Where: `frontend/src/main.ts` `showEnding`, `showNightfall`; every pass, grep `\.(textContent|hidden|className) *=[^=]` in `main.ts`: it must return nothing
- Sign: MutationObserver counts `hidden` mutations on `#ending`, `#nightfall` and end buttons on every frame with nothing changing
- Fix: the 9 writes go through `put()`
- Measured gain: 4 → 0 DOM mutations per frame at rest (624 → 0 over 5 s)
