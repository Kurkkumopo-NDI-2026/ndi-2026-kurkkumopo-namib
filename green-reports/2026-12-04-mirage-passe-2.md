# Rapport greenskill — MIRAGE, 2e passage

Deuxième passage de `/greenskill-analyser` sur le jeu, branche `perf/greenskill-run` au commit `d067e75`.
Le 1er passage ([2026-12-04-mirage.md](2026-12-04-mirage.md)) avait corrigé `shout()` et nginx. Il avait laissé une piste ouverte, le DOM réécrit à chaque image, et n'avait pas profilé le backend (simple recherche par grep). Ce passage traite ces deux points.

## En bref

| Correctif | Ressource | Avant | Après | Gain |
|---|---|---|---|---|
| `frame()` n'écrit dans le DOM que ce qui change | CPU navigateur (style, layout) | 50 mutations DOM par image | 0,07 par image | **−99,9 %** |
| Index SQL pour le record du camp | CPU + I/O disque du backend | 5,27 s | 0,43 s | **−92 %** du CPU sur 2 000 lectures, table de 50 000 parties |

Tests : frontend 1066/1066, backend 162/162 (dont un nouveau test du plan de requête), typecheck OK des deux côtés. Les branches de `main.ts` restent couvertes à 100 %.

## 1. Frontend : le DOM réécrit à chaque image

### Mesure

Un profil CPU Node ne voit pas le navigateur. Le skill compte donc les mutations DOM dans la page qui tourne, avec un `MutationObserver` sur `body` pendant 5 s (protocole ajouté à `references/patterns.md`, section Front). Serveur Vite local, navigateur intégré.

Au repos (tutoriel affiché, rien ne bouge à l'écran) : **29 449 mutations en 601 images, soit 49 par image**, alors qu'aucun texte ne change. Détail sur une seconde :

| Élément | Écritures par seconde (120 images) |
|---|---|
| `className` des marques du guide (8 « à faire ») | 960 |
| 9 valeurs du HUD (`data-hud`) | 120 chacune |
| 9 étapes du tutoriel (texte + classe) | 240 chacune |
| menu pause : titre, son, 3 boutons | 120 chacun |
| `hidden` de `#pause`, `#proposal`, etc. | 120 chacun |

Cause : `frame()` et les fonctions `showTutorial`, `showPause`, `showRemote` assignent `textContent`, `hidden` et `className` à chaque image. Pour le navigateur, une affectation de même valeur n'est pas gratuite : `textContent` remplace le nœud texte et `hidden` réécrit l'attribut, donc chaque écriture déclenche une mutation et invalide le style.

### Correctif — `frontend/src/main.ts`

```diff
+/** Writes a property of the page only when it changes: an equal write still costs the browser a DOM mutation. */
+const put = <T, K extends keyof T>(target: T, key: K, value: T[K]): void => {
+  if (target[key] !== value) {
+    target[key] = value;
+  }
+};
 ...
-  aim.textContent = view.aim;
+  put(aim, "textContent", view.aim);
   const texts = hudReadouts(mission);
   for (const [field, element] of readouts) {
-    element.textContent = texts[field];
+    put(element, "textContent", texts[field]);
   }
```

Même remplacement pour les 22 écritures de la boucle d'image (tutoriel, pause, proposition de MIRA, écran de fin, record). Comportement visible inchangé : seule une écriture identique est sautée.

`--glitch` (`style.setProperty`) et `classList.toggle` sont laissés tels quels : la mesure montre 0 mutation pour eux, le navigateur ignore déjà une valeur identique.

### Mesure après

Même protocole, ancien et nouveau code, partie lancée (tutoriel passé, horloge qui tourne) :

| | Avant | Après |
|---|---|---|
| Mutations DOM en 5 s | 7 800 (156 images) | 19 (288 images) |
| **Par image** | **50** | **0,07** |

Les 19 mutations restantes sont de vrais changements (l'horloge passe une minute, etc.). On compare par image, car la fréquence d'images dépend de la visibilité de l'onglet.

## 2. Backend : le record du camp triait toute la table

### Mesure

Scénario (hors repo, dans le scratchpad) : `npm run build`, puis `createApp` avec un vrai `RunStore` SQLite et 5 000 fins de partie. Chacune fait `POST /api/runs` puis `GET /api/runs/best`, comme le jeu à la fin d'une mission.

Profil (`hotspots.sh`) :

```
1442.5ms  57.2%  (anonymous)  dist/adapters/database.js:29   <- run()  : INSERT
 809.2ms  32.1%  (anonymous)  dist/adapters/database.js:32   <- all()  : SELECT du record
  53.3ms   2.1%  (garbage collector)
```

La requête du record :

```sql
SELECT ... FROM runs ORDER BY score DESC, id ASC LIMIT ?
```

Aucun index sur `score` : SQLite lit toute la table et la trie (`SCAN runs` + `USE TEMP B-TREE FOR ORDER BY`) pour garder 10 lignes. Le coût grandit avec le nombre de parties jouées.

### Correctif — `backend/src/adapters/runs.ts`

```diff
   loss_reason TEXT
-)`;
+);
+CREATE INDEX IF NOT EXISTS runs_best ON runs (score DESC, id ASC)`;
```

- `IF NOT EXISTS` : une base déjà en production reçoit l'index à la prochaine ouverture, sans migration.
- Nouveau test dans `runs.test.ts` : `EXPLAIN QUERY PLAN` doit dire `USING INDEX runs_best` et ne plus contenir `TEMP B-TREE`. Une future modification de la requête qui casserait l'index fera échouer le test.

### Mesure après (`bench.sh -n 5`, médiane)

Lecture du record, 2 000 fois, sur une table de 50 000 parties :

| | Avant | Après |
|---|---|---|
| CPU | 5,270 s | 0,430 s |
| Temps réel | 5,180 s | 0,320 s |
| Énergie (estimation) | 0,0220 Wh | 0,0018 Wh |

Scénario complet (5 000 × POST + GET, table qui part de zéro) : CPU 2,74 s → 2,28 s (−17 %). Le reste est l'écriture des parties, voir ci-dessous.

## 3. Regardé, pas corrigé

| Quoi | Pourquoi |
|---|---|
| `INSERT` des parties, 57 % du scénario API | Un `fsync` par partie : c'est le prix de la durabilité. En vrai, il y a une écriture par partie finie (environ 20 min de jeu) : code froid. Passer SQLite en WAL + `synchronous=NORMAL` diviserait ce coût, mais une coupure de courant pourrait perdre la dernière partie. Pas justifié pour ce volume. |
| `prepare()` recompile la requête à chaque appel (`database.ts`) | Gain de quelques microsecondes par requête, pour deux requêtes par partie. Froid. |
| `--glitch` et `classList.toggle` dans `frame()` | Mesuré : 0 mutation, le navigateur ignore déjà une valeur identique. |
| Rendu WebGL | Le coût principal du jeu, mais ni le profil Node ni le compteur de mutations ne le mesurent. Les modèles sont déjà légers (voir 1er passage). |

## 4. Ce que le skill a appris

- `references/patterns.md` : protocole `MutationObserver` pour mesurer le DOM par image, et ligne « `ORDER BY … LIMIT` sans index » dans la section I/O.
- `references/project-patterns.md` : deux entrées (DOM par image, index du record), relues au prochain passage.

## Hypothèses

- Énergie = temps CPU × 15 W par cœur × 50 gCO₂e/kWh. C'est une **estimation**, pas une mesure matérielle.
- Mesures sur un MacBook (Apple Silicon), Node 26, Vite en dev, navigateur intégré à l'app Claude (Chromium).
- Les scripts de scénario sont restés hors du repo (règle du skill) : leur description ci-dessus suffit à les refaire.
