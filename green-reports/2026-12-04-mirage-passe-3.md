# Rapport greenskill — MIRAGE, 3e passage

Troisième et dernier passage de `/greenskill-analyser`, branche `green/passe-3`, à partir du commit `90502bb`.
Portée : le code ajouté depuis le 2e passage ([2026-12-04-mirage-passe-2.md](2026-12-04-mirage-passe-2.md)), soit 46 commits. Le gros morceau est le nouveau **terminal** (`frontend/src/terminal/`) : le jeu servi en texte par HTTP, à jouer avec `curl`. S'y ajoutent la nuit, le récapitulatif de fin et la cartographie du canyon.

Le skill a d'abord relu `references/project-patterns.md`. La règle « toute écriture DOM dans la boucle d'image passe par `put()` » l'a conduit à vérifier le nouveau code de `main.ts`, et il y a trouvé une régression.

## En bref

| Correctif | Ressource | Avant | Après | Gain |
|---|---|---|---|---|
| `cellsWithin` : boucle simple et distance au carré | CPU (jeu navigateur et terminal) | 1,19 s | 0,12 s | **−90 %** sur 200 000 appels |
| `Canvas` du terminal : grille par `fill()`, `write` sans copie de la chaîne | CPU + mémoire du serveur terminal | voir scénario | voir scénario | voir ci-dessous |
| Écran de fin et nuit repassent par `put()` (régression) | CPU navigateur (style) | 4 mutations DOM par image | 0 | **−100 %** |
| **Scénario terminal complet** (les 3 correctifs) | CPU + RAM | CPU 0,88 s, RAM 115 Mo | CPU 0,69 s, RAM 96 Mo | **−22 % CPU, −16 % RAM** |

Tests : frontend 1505/1505, backend 164/164, sous `guard.sh` (restauration automatique si un test casse). Aucun correctif n'a été annulé.

## 1. Mesure : un joueur `curl` pendant une heure

Scénario (hors repo, dans le scratchpad, mis en bundle avec rolldown) : un seul joueur, une page toutes les 2 s de temps réel pendant une heure (1 800 requêtes). Il fait le tour des 11 routes (`/`, `/aide` et les 9 écrans), en couleur. Toutes les minutes, il regarde aussi le flux du drone en direct (12 images). Chaque requête fait avancer la partie (`Sessions.gameOf` → `Game.run`), puis la page est dessinée (`respond`, `liveFrame`). C'est le travail réel du serveur, sans le réseau.

Profil avant (`hotspots.sh`), lignes du bundle ramenées aux sources :

```
117.9ms  18.7%  Array.from callback   terminal/canvas.ts   constructor : 1 callback par case, 80 × 18+ cases par page
 68.8ms  10.9%  flatMap callback      game/exploration.ts  cellsWithin
 30.7ms   4.9%  (garbage collector)
 22.1ms   3.5%  cellsWithin           game/exploration.ts
 20.9ms   3.3%  write                 terminal/canvas.ts   [...text] copie chaque chaîne en tableau
```

Ordre de grandeur : 0,35 ms de CPU par requête. Le serveur n'est pas en danger, mais ce coût se paie à chaque page et pour chaque joueur, et `cellsWithin` tourne aussi dans le jeu navigateur.

## 2. Correctifs

### `cellsWithin` — `frontend/src/game/exploration.ts`

Appelée par `explore()` à chaque pas de la partie tant que le drone de reconnaissance vole, pour savoir quelles cases du territoire sa caméra révèle. L'ancienne version parcourait les 256 cases avec `flatMap`, ce qui crée un tableau par case (`[index]` ou `[]`), et calculait `Math.hypot`, lent dans V8.

```diff
 export function cellsWithin(x: number, z: number, radius: number): number[] {
-  return TERRITORY_CELLS.flatMap((cell, index) => (Math.hypot(cell.x - x, cell.z - z) <= radius ? [index] : []));
+  // A plain loop: the survey drone asks on every tick, flatMap built one array per cell and Math.hypot is slow.
+  const cells: number[] = [];
+  const reach = radius * radius;
+  TERRITORY_CELLS.forEach((cell, index) => {
+    if ((cell.x - x) ** 2 + (cell.z - z) ** 2 <= reach) {
+      cells.push(index);
+    }
+  });
+  return cells;
 }
```

Micro-mesure (`bench.sh -n 5`, 200 000 appels, positions et rayons variés) : **CPU 1,19 s → 0,12 s**. Le script compare aussi le résultat à l'ancienne version sur un appel sur 997 : identique partout.

### `Canvas` du terminal — `frontend/src/terminal/canvas.ts`

Chaque page et chaque image du direct crée un `Canvas` neuf (80 colonnes et plus).

```diff
-    this.rows = Array.from({ length: height }, () => Array.from({ length: width }, () => BLANK));
+    // fill() instead of Array.from with a callback: a new canvas comes with every page and every live frame.
+    this.rows = Array.from({ length: height }, () => new Array<Cell>(width).fill(BLANK));
 ...
-    [...text].forEach((char, index) => {
-      const column = x + index;
+    // Iterates the string itself: spreading it into an array cost one copy per write, thousands per page.
+    let column = x;
+    for (const char of text) {
       if (column >= 0 && column < this.width) {
         row[column] = { char, style };
       }
-    });
+      column += 1;
+    }
```

`for…of` parcourt la chaîne par points de code, comme `[...text]` : les accents et les caractères de dessin (`┏`, `●`) restent sur une seule case.

### Régression DOM — `frontend/src/main.ts`

`showEnding` et `showNightfall`, ajoutées depuis le 2e passage et appelées à chaque image par `frame()`, écrivaient `hidden` et `textContent` sans passer par `put()`.

Mesure dans la page qui tourne (protocole `MutationObserver` de `patterns.md`, serveur Vite local, navigateur intégré), au repos sur l'écran d'accueil :

| | Avant | Après |
|---|---|---|
| Mutations en 5 s | 624 (156 images) | 0 (199 images) |
| **Par image** | **4** : `hidden` de `#ending`, `#nightfall` et de 2 boutons | **0** |

Correctif : les 9 écritures passent par `put()`, qui n'écrit que si la valeur change. Pendant la nuit et sur l'écran de fin, les textes non vides auraient coûté en plus une mutation `childList` par champ et par image.

### Scénario complet, après (`bench.sh -n 5`, médiane)

| | Avant | Après |
|---|---|---|
| CPU | 0,880 s | 0,690 s |
| Temps réel | 0,660 s | 0,490 s |
| RAM max | 114,9 Mo | 96,0 Mo |
| Énergie (estimation) | 0,0037 Wh | 0,0029 Wh |

## 3. Regardé, pas corrigé

| Quoi | Pourquoi |
|---|---|
| `Canvas.write` crée un objet `{ char, style }` par caractère | Reste 5 % du scénario. Les supprimer obligerait à tenir deux tableaux parallèles (caractères et styles) : moins lisible pour un gain faible. |
| `Sessions.gameOf` rattrape le temps écoulé pas à pas (0,25 s) | Un joueur qui revient après 29 min fait jouer environ 7 000 pas d'un coup, soit quelques ms une fois. Les pas fixes gardent la partie identique à celle du navigateur. |
| `powerBalance`, `placeOnPath` (moteur du jeu) | 4 % chacun : déjà regardés au 1er passage, toujours froids. |
| `CANYON_CELLS` (`cartography.ts`) appelle `cellsWithin` en boucle | Calculé une seule fois au chargement du module. Profite quand même du correctif. |
| `typecheck` du frontend en local | Échoue déjà avant ce passage (`Cannot find type definition file for 'node'`, `node_modules` local). Sans lien avec les correctifs. |

## 4. Ce que le skill a appris

- `references/project-patterns.md` : deux entrées. La première porte sur `cellsWithin` et la grille du `Canvas` : pas de `flatMap`, de `Array.from` avec callback ni de `Math.hypot` dans un chemin appelé à chaque pas. La seconde rappelle la régression `put()` : à chaque passage, il faut relancer le grep des écritures DOM brutes dans `main.ts`.

## Hypothèses

- Énergie = temps CPU × 15 W par cœur × 50 gCO₂e/kWh. C'est une **estimation**, pas une mesure matérielle.
- Mesures sur un MacBook (Apple Silicon), Node 26, Vite en dev, navigateur intégré à l'app Claude (Chromium).
- Les scripts de scénario sont restés hors du repo (règle du skill) : leur description ci-dessus suffit à les refaire.
