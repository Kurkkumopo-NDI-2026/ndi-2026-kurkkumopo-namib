# greenskill-analyser

Skill Claude pour le défi « GreenSkill » (éco-conception) de la Nuit de l'Info 2026. Il détecte et corrige le code qui gaspille CPU, mémoire, I/O ou réseau, **avec des mesures à l'appui**.

## Ce qui le distingue

1. **Guidé par le profilage.** Il lance le code (`node --cpu-prof`) et ne corrige que les points chauds. Le code froid est laissé tel quel et signalé « ignoré, froid ».
2. **Mesuré avant et après.** Pour chaque correctif, `bench.sh` donne le temps CPU, le temps réel, le pic de RAM et une estimation énergie / CO₂e.
3. **Sûr.** `guard.sh` sauvegarde les fichiers, lance les tests et annule automatiquement le correctif s'ils échouent.
4. **Il apprend le projet.** Chaque correctif prouvé est ajouté à `references/project-patterns.md` et réutilisé la fois suivante.
5. **Sobre lui-même.** Un grep filtre avant toute lecture de code, et les sections du catalogue ne sont chargées qu'au besoin, pour économiser des tokens.

## Utilisation

Dans Claude Code, depuis ce repo :

- `/greenskill-analyser` (sur le diff en cours, sinon tout le repo)
- ou en clair : « réduis la consommation de backend/src/app.ts », "reduce the consumption of …"

Le rapport est écrit dans [`green-reports/`](../../../green-reports/).

## Preuves

- Démo : [green-reports/2026-12-03-demo-sample-app.md](../../../green-reports/2026-12-03-demo-sample-app.md). CPU −97 %, un correctif faux annulé par les tests, le code froid laissé tel quel.
- Vérification des scripts : `bash .claude/skills/greenskill-analyser/scripts/selftest.sh`
- Cas de test du déclenchement et du jugement, dont deux pièges où la bonne réponse est de ne rien changer : [evals/evals.json](evals/evals.json)

## Contenu

| Chemin | Rôle |
|---|---|
| `SKILL.md` | Déclencheurs et procédure lus par Claude (en anglais) |
| `references/patterns.md` | Catalogue d'anti-patterns (CPU, mémoire, I/O, front, infra) avec filtres grep |
| `references/project-patterns.md` | Patterns appris sur ce projet |
| `scripts/hotspots.sh` | Fonctions les plus coûteuses en CPU, à partir des fichiers `.cpuprofile` |
| `scripts/bench.sh` | Mesure avant/après et estimation d'énergie |
| `scripts/guard.sh` | Sauvegarde, tests, retour arrière automatique |
| `scripts/selftest.sh` | Vérifie les trois scripts |
| `evals/evals.json` | Prompts de test et comportement attendu |

Les scripts sont en bash + jq, sans JS : SonarCloud ne les compte donc pas comme du code non couvert.
Les chiffres d'énergie sont des estimations (temps CPU × 15 W par cœur × 50 gCO₂e/kWh, réglables avec `WATTS_PER_CORE` et `CARBON_G_PER_KWH`), pas des mesures matérielles.
