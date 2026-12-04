# Défi Éco-conception — skill `greenskill-analyser`

Nuit de l'Info 2026, équipe Kurkkumopo.

**Livrable** : un skill Claude qui détecte et corrige, dans le code, les structures qui surconsomment CPU, mémoire, I/O ou réseau. Chaque correction est **mesurée avant et après**. Le skill a été appliqué au code de notre réponse au sujet national, le jeu **MIRAGE** (`frontend/` + `backend/`).

- Le skill : [`.claude/skills/greenskill-analyser/`](../.claude/skills/greenskill-analyser/)
- Les preuves : [`green-reports/`](../green-reports/)

## 1. Résultats sur MIRAGE

Trois passages du skill, sur le frontend (jeu Three.js), le backend (API Hono + SQLite) et le terminal (le jeu en texte, joué avec `curl`). État final au 4 décembre 2026.

| # | Problème détecté | Ressource | Avant | Après | Gain |
|---|---|---|---|---|---|
| 1 | `shout()` (Unicode `normalize` + regex) recalculé à chaque image pour les 5 écrans du cockpit | CPU navigateur | 2,92 s | 1,89 s | **−35 %** du CPU de la logique, sur une partie entière |
| 2 | nginx servait le jeu sans compression ni cache HTTP | réseau | 3,87 Mo | 2,01 Mo | **−48 %** à la 1re visite ; ensuite bundle en cache, modèles en `304` |
| 3 | `frame()` réécrivait 22 textes/attributs identiques dans le DOM à chaque image | CPU navigateur (style) | 50 mutations par image | 0,07 | **−99,9 %** |
| 4 | Le record du camp triait toute la table SQLite (pas d'index) | CPU + disque backend | 5,27 s | 0,43 s | **−92 %** (2 000 lectures, 50 000 parties) |
| 5 | `cellsWithin` (cases révélées par le drone, à chaque pas) : `flatMap` + `Math.hypot` | CPU (jeu et terminal) | 1,19 s | 0,12 s | **−90 %** (200 000 appels) |
| 6 | Le terminal recréait sa grille avec un callback par case et copiait chaque chaîne | CPU + RAM serveur terminal | 0,88 s · 115 Mo | 0,69 s · 96 Mo | **−22 % CPU, −16 % RAM** (1 h de jeu `curl`, avec le n° 5) |
| 7 | Régression : écran de fin et nuit réécrivaient le DOM sans `put()` | CPU navigateur (style) | 4 mutations par image | 0 | **−100 %** |

Tous les tests restent verts après chaque correction. État final : frontend 1505/1505, backend 164/164. Les corrections de code sont couvertes par des tests : cache de `shout()`, branches de `put()`, plan de requête SQL, cases révélées, rendu du terminal.

Rapports détaillés, avec profils, diffs et mesures :

- [2026-12-03 — démo sur une appli piège](../green-reports/2026-12-03-demo-sample-app.md) : CPU −97 %. Une mauvaise correction est annulée automatiquement par les tests. Le code froid est laissé tel quel.
- [2026-12-04 — MIRAGE, 1er passage](../green-reports/2026-12-04-mirage.md) : corrections 1 et 2.
- [2026-12-04 — MIRAGE, 2e passage](../green-reports/2026-12-04-mirage-passe-2.md) : corrections 3 et 4.
- [2026-12-04 — MIRAGE, 3e passage](../green-reports/2026-12-04-mirage-passe-3.md) : corrections 5 à 7. La n° 7 a été trouvée grâce à la mémoire du skill (règle `put()` apprise au 2e passage).

**Ce que le skill a choisi de ne pas toucher**, et pourquoi (extrait) :

| Code | Décision |
|---|---|
| `powerBalance` (moteur du jeu) | ~µs par image : la réécriture nuirait à la lisibilité pour un gain minime |
| `INSERT` SQLite (1 `fsync` par partie) | 1 écriture toutes les ~20 min : code froid. Le mode WAL ferait risquer la dernière partie en cas de coupure |
| Modèles 3D, bundle three.js | Déjà optimisés (WebP ≤ 1024 px, imports nommés) |
| Un objet par caractère dans le `Canvas` du terminal | 5 % du scénario : deux tableaux parallèles seraient moins lisibles pour un gain faible |

Ne pas optimiser le code froid fait partie de la démarche : chaque ligne réécrite coûte en lisibilité et en maintenance.

## 2. Ce qui rend ce skill différent

1. **Guidé par la mesure.** Le skill lance le vrai code sous profileur (`node --cpu-prof`) sur un scénario réaliste, une partie entière ou une rafale de requêtes API. Il ne corrige que les points chauds. Un grep seul donne des candidats, pas des preuves.
2. **Preuve avant/après.** `bench.sh` mesure le temps CPU, le temps réel, la RAM max et donne une estimation d'énergie et de CO₂e. Côté navigateur, le skill compte les mutations DOM par image. Côté réseau, il compte les octets réellement servis.
3. **Filet de sécurité.** `guard.sh` sauvegarde les fichiers, lance les tests et **restaure automatiquement** si un test casse.
4. **Il apprend le projet.** Chaque correction prouvée est notée dans `references/project-patterns.md`, puis relue au passage suivant. Le 2e passage a ainsi ajouté au catalogue la mesure du DOM et le motif « `ORDER BY` sans index ». Au 3e passage, la règle `put()` relue en mémoire a fait trouver une régression introduite entre-temps par du nouveau code.
5. **Sobre lui-même.** Il filtre par grep avant de lire le code et charge seulement la section utile du catalogue, ce qui économise des tokens. Ses scripts sont en bash + jq : rien à installer, pas de JS non couvert pour SonarCloud.

## 3. Utilisation

Le skill vit dans le repo : Claude Code le charge tout seul dans ce dossier.

| Demande | Exemple |
|---|---|
| Commande explicite | `/greenskill-analyser` (diff en cours, sinon tout le repo) |
| Portée précise | `/greenskill-analyser backend/src/adapters` |
| Langage naturel (FR) | « réduis la consommation de `frontend/src/main.ts` », « rends ce code plus sobre », « éco-conception » |
| Langage naturel (EN) | "make this code greener", "reduce the resource usage of …" |

Pour l'installer sur un autre projet, copier le dossier `.claude/skills/greenskill-analyser/` dans le `.claude/skills/` du projet (ou dans `~/.claude/skills/` pour tous les projets). Seuls `bash` et `jq` sont requis.

### Ce que fait le skill, étape par étape

1. **Portée** : le code nommé, sinon le diff, sinon le repo. Il lit d'abord les motifs déjà appris sur ce projet.
2. **Mesure** : il écrit un scénario hors du repo, le profile, puis `hotspots.sh` classe les fonctions par temps CPU.
3. **Détection** : il croise le catalogue (CPU, mémoire, I/O, front, infra) avec les points chauds. Il cherche les I/O partout, car un profil CPU ne voit pas l'attente réseau.
4. **Correction** : bench avant, sauvegarde, plus petit diff, tests, bench après. Si un test casse, le fichier est restauré.
5. **Apprentissage** : il ajoute le motif prouvé à `project-patterns.md`.
6. **Rapport** : il écrit `green-reports/<date>-<portée>.md` avec le tableau avant/après, ce qui a été écarté et pourquoi, et le diff.

## 4. Contenu du skill

| Fichier | Rôle |
|---|---|
| `SKILL.md` | Déclencheurs (FR/EN, commande) et procédure suivie par Claude |
| `references/patterns.md` | Catalogue des anti-motifs avec filtre grep et correction type : boucles O(n²), regex recompilées, appels réseau en boucle, N+1, fichiers relus à chaque requête, `ORDER BY` sans index, DOM réécrit à chaque image, absence de gzip/cache, images Docker lourdes… |
| `references/project-patterns.md` | Mémoire du projet : motifs déjà corrigés et mesurés ici |
| `scripts/hotspots.sh` | Top des fonctions par temps CPU, depuis les `.cpuprofile` |
| `scripts/bench.sh` | Mesure répétée (médiane) : CPU, temps réel, RAM, énergie, CO₂e |
| `scripts/guard.sh` | Sauvegarde, tests, restauration automatique |
| `scripts/selftest.sh` | Auto-test des trois scripts |
| `evals/evals.json` | Cas de test du skill, dont 2 pièges où la bonne réponse est « ne rien changer » |

Vérifier les scripts :

```bash
bash .claude/skills/greenskill-analyser/scripts/selftest.sh
```

## 5. Limites, dites franchement

- **L'énergie est une estimation** : temps CPU × 15 W par cœur × 50 gCO₂e/kWh (réglables via `WATTS_PER_CORE` et `CARBON_G_PER_KWH`). Ce n'est pas une mesure au wattmètre. Les gains en temps CPU, octets et mutations, eux, sont mesurés.
- Le rendu WebGL, coût principal du jeu, n'est mesuré ni par le profil Node ni par le compteur de mutations. Il faudrait un enregistrement « Performance » du navigateur ou un relevé GPU.
- Les scénarios de mesure restent hors du repo pour ne pas ajouter de code non couvert, sanctionné par SonarCloud. Chaque rapport les décrit assez pour les refaire.
- Le catalogue vise TypeScript / Node / navigateur, la pile du projet. Les principes valent ailleurs, mais les filtres grep seraient à adapter.
