# Anti-pattern catalogue (TypeScript / Node / browser)

Each section: a `grep` pre-filter (run on the scope, `node_modules` and `dist` excluded), then the patterns.
A grep hit is a **candidate**, not a proof: check that it sits in a loop and in hot code.

Define first (a function, not a variable: works in bash and zsh; quotes are required in zsh):

```bash
G() { grep -rnE --include='*.ts' --include='*.tsx' --include='*.js' --include='*.mjs' --exclude-dir=node_modules --exclude-dir=dist "$@"; }
```

## CPU

`G '\b(for|while)\b|\.(forEach|map|filter|reduce)\(' <scope>` then read the loop bodies.

| Pattern | Why it costs | Fix |
|---|---|---|
| `arr.find/includes/indexOf/some` inside a loop over another array | O(n×m) | build a `Map`/`Set` once, O(n+m) |
| `new RegExp(...)` or a `g` regex literal recreated inside a loop | recompilation | regex as a module constant |
| `JSON.parse(JSON.stringify(x))` to copy | full serialisation | `structuredClone(x)` or targeted copy |
| `.filter(...).map(...).filter(...)` on a large hot array | N intermediate arrays | a single loop / `reduce` |
| `arr.sort()` repeated inside a loop | O(n log n) every turn | sort once, or keep a sorted structure |
| pure computation redone on every request with the same inputs | redundant work | memoise (bounded Map) |
| `str += ...` in a loop over many items | repeated copies | `parts.push()` then `join("")` |

## Memory

`G 'readFileSync|readFile\(|setInterval|addEventListener|new Array\(|\.concat\(' <scope>`

| Pattern | Why it costs | Fix |
|---|---|---|
| reading a large file whole (`readFile`) to iterate over it | memory peak = file size | `createReadStream` + `readline` |
| global `Map`/object cache that only grows | leak | max size / TTL |
| `setInterval` / `addEventListener` never cleaned up | leak + background CPU | `clearInterval` / `removeEventListener` / `AbortController` |
| `[...a, x]` or `concat` inside a loop | copy every turn, GC | `push` |
| `(garbage collector)` high in the profile | allocations in a hot loop | hoist allocations out of the loop |

## I/O and network (look even outside the CPU profile)

`G 'await .*(fetch|query|find|get|request)\(|Sync\(' <scope>` and spot those inside a loop.

| Pattern | Why it costs | Fix |
|---|---|---|
| `await fetch/db` inside a `for` | N sequential round trips | batched request (`IN (...)`, batch endpoint), else bounded `Promise.all` |
| ORM N+1 (1 list query + 1 per item) | N queries | join / `include` / batched loading |
| `*Sync` (fs, crypto) inside an HTTP handler | blocks the event loop | async version, or at startup |
| same resource re-read on every request (config, file, stable API response) | redundant I/O | read once / cache with TTL. Caution: the cache returns the same reference on every call; check that no caller mutates it (else `Object.freeze` or copy), and say so in the report |
| `SELECT *` / full API payload when 2 fields are read | bytes transferred | select fields, paginate |
| `ORDER BY … LIMIT n` (or `WHERE`) on a column without index | full table scan + sort on every call, grows with the table | `CREATE INDEX IF NOT EXISTS` matching the `ORDER BY`; prove it with `EXPLAIN QUERY PLAN` (no `SCAN` / `TEMP B-TREE`) |
| HTTP responses without compression or `Cache-Control`/ETag | network | `compress` middleware, cache headers (Hono: `hono/compress`, `hono/etag`) |
| tight polling (`setInterval` + fetch) | useless requests | SSE/WebSocket, or backoff |
| verbose logs (`console.log` of objects) on a hot path | I/O + serialisation | levelled logger, nothing on hot paths |

## Front (browser)

`grep -rnE '<img|import .* from|setInterval|requestAnimationFrame|querySelector' frontend/src frontend/index.html`

| Pattern | Why it costs | Fix |
|---|---|---|
| `<img>` without `loading="lazy"`, without dimensions, heavy PNG/JPEG | bytes + reflow | `loading="lazy"`, `width/height`, WebP/AVIF |
| importing a whole library for one function | bundle size | targeted import or native API |
| alternating DOM reads and writes in a loop | layout thrashing | read everything, then write everything |
| repeated `querySelector` in a loop/animation | DOM lookup | keep the reference in a variable |
| JS animation running while the tab is hidden | CPU/GPU | `requestAnimationFrame`, stop on `visibilitychange` |
| several web fonts / not subset | bytes | system font or subset `woff2` |
| static server without compression or cache headers (e.g. default nginx: `#gzip on;`) | every visit downloads everything raw | `gzip on` + `gzip_types`, long `Cache-Control: immutable` on hashed assets, `no-cache` + ETag elsewhere |
| text, `hidden` or `className` rewritten into the DOM every frame (`textContent`, CSS variables on `body`) even when unchanged | a DOM mutation + style invalidation per write, every frame | write only when the value changes (measure in the browser first) |

Front measurement: build size (`du -sh frontend/dist`, `ls -l frontend/dist/assets`) before/after, and bytes actually served: `curl -s -o /dev/null -w '%{size_download}' -H 'Accept-Encoding: gzip' <url>` on the running image, summed over the page and its assets.

DOM work per frame (a CPU profile in Node does not see it): open the dev server in a browser and run in the page console:

```js
const n = { childList: 0, attributes: 0, characterData: 0 }; let frames = 0;
const o = new MutationObserver((rs) => rs.forEach((r) => n[r.type]++));
o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
const t0 = performance.now();
await new Promise((ok) => { const f = () => (frames++, performance.now() - t0 < 5000 ? requestAnimationFrame(f) : ok()); requestAnimationFrame(f); });
o.disconnect(); ({ frames, ...n });
```

Compare mutations **per frame** before/after, in the same game state (frame rate varies with the tab's visibility).

## Infra / build

| Pattern | Why it costs | Fix |
|---|---|---|
| full Docker image (`node:XX`) | bytes stored/transferred on every deploy | `node:XX-alpine` or distroless, multi-stage |
| `devDependencies` in the final image | size | `npm ci --omit=dev` in the final stage |
| CI reinstalling everything in every job | CI CPU | npm cache (`actions/setup-node` `cache: npm`) |

Measurement: `docker image ls` (size) before/after.
