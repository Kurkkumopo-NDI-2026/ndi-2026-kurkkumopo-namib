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
