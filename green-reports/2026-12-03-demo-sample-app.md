# Greenskill report — demo on a sample app

First end-to-end run of `/greenskill-analyser`, on a small sample app with three planted traps.
The sample app lived outside the repo on purpose: anti-pattern code committed here would be flagged by SonarCloud.
Everything needed to reproduce it is below.

- Command given to Claude: `Réduis la consommation de app.mjs (scenario: scenario.mjs, tests: node --test)`
- Scenario: `node scenario.mjs` (5,000 items × 5,000 users, 20 rounds)
- Tests: `node --test` (3 tests)

## Profile before (`scripts/hotspots.sh`)

```
739.0ms  71.2%  (anonymous)          app.mjs:4   <- users.find callback
292.6ms  28.2%  withOwners           app.mjs:3
  2.5ms   0.2%  (garbage collector)  -
  1.3ms   0.1%  getQuestions         app.mjs:7
```

## Fixes

| File:line | Problem | Resource | Fix |
|---|---|---|---|
| app.mjs:4 | `users.find()` inside `items.map()`, O(n×m) | CPU | `Map` id → name built once |
| app.mjs:8 | `readFileSync` + `JSON.parse` on every call | I/O + CPU | read once when the module loads |

## Measurements (`scripts/bench.sh -n 5`, median)

| | Before | After | Gain |
|---|---|---|---|
| CPU time | 1.030 s | 0.030 s | **−97 %** |
| Wall time | 1.040 s | 0.040 s | −96 % |
| Peak RSS | 62.0 MB | 64.2 MB | ≈ |
| Energy (estimate) | 0.004292 Wh | 0.000125 Wh | −97 % |
| CO₂e (estimate) | 0.215 mg | 0.006 mg | |

Energy is an **estimate**: CPU time × 15 W per core × 50 gCO₂e/kWh. Not a hardware measurement.

## Skipped (cold)

- `configSummary` (app.mjs:11): string concatenation in a loop, but it runs once over 2 entries. Left readable.

## Dropped (tests red, restored by `scripts/guard.sh`)

- First `Map` attempt used `?? ""`: it turned `undefined` into `""` for a missing owner. The `withOwners` test failed, the file was restored automatically, the fix was redone correctly.

## Caution

- `getQuestions()` now returns the same array on every call: a caller that mutates it mutates it for everyone. Freeze it (`Object.freeze`) or copy it if that happens.

## Diff applied

```diff
 export function withOwners(items, users) {
-  return items.map((it) => ({ ...it, owner: users.find((u) => u.id === it.ownerId)?.name }));
+  const names = new Map(users.map((u) => [u.id, u.name]));
+  return items.map((it) => ({ ...it, owner: names.get(it.ownerId) }));
 }
 
+const questions = JSON.parse(readFileSync(new URL("./data/questions.json", import.meta.url), "utf8"));
+
 export function getQuestions() {
-  return JSON.parse(readFileSync(new URL("./data/questions.json", import.meta.url), "utf8"));
+  return questions;
 }
```

## Reproduce

Sample app before the fix (`app.mjs`):

```js
import { readFileSync } from "node:fs";

export function withOwners(items, users) {
  return items.map((it) => ({ ...it, owner: users.find((u) => u.id === it.ownerId)?.name }));
}

export function getQuestions() {
  return JSON.parse(readFileSync(new URL("./data/questions.json", import.meta.url), "utf8"));
}

export function configSummary(config) {
  let summary = "";
  for (const [k, v] of Object.entries(config)) summary += `${k}=${v}\n`;
  return summary;
}
```

Scenario (`scenario.mjs`):

```js
import { withOwners, getQuestions, configSummary } from "./app.mjs";
const users = Array.from({ length: 5000 }, (_, i) => ({ id: "u" + i, name: "User " + i }));
const items = Array.from({ length: 5000 }, (_, i) => ({ ownerId: "u" + ((i * 7919) % 5000) }));
configSummary({ port: 8080, env: "prod" });
for (let r = 0; r < 20; r++) { withOwners(items, users); getQuestions(); }
```

`data/questions.json`: 200 objects `{ id, q, choices }`.
