---
name: greenskill-analyser
description: Éco-conception du code. Détecte et corrige les structures qui surconsomment CPU, mémoire, I/O ou réseau, en mesurant avant et après. À utiliser quand on demande « réduis la consommation de … », « optimise l'impact écologique », « éco-conception », « green code », « rends ce code plus sobre », « reduce resource usage / energy of … », ou via /greenskill-analyser.
---

# greenskill-analyser

Principe : **mesurer avant d'agir, prouver après**. On ne corrige que ce qui coûte vraiment.
Un code froid (exécuté rarement) n'est pas optimisé : on le signale comme « ignoré, froid » et on le laisse lisible.

Scripts dans `scripts/` (bash + jq, rien à installer). `SKILL_DIR` = dossier de ce fichier.

## 1. Cadrer

- Portée = la portion de code nommée par l'utilisateur ; sinon le diff courant (`git diff --name-only`) ; sinon tout le repo.
- Lire `references/project-patterns.md` (patterns déjà appris sur ce projet) avant tout.
- Respecter les règles du repo (AGENT.md / CLAUDE.md) : pas de commit sans demande, tests verts, fichiers intouchables.

## 2. Mesurer : trouver les points chauds

Le profil CPU dit où le temps passe. Il faut un scénario qui exerce le code :

- les tests existants : `NODE_OPTIONS="--cpu-prof --cpu-prof-dir=$PROF" npm test` ;
- ou un script de scénario écrit **dans le scratchpad, pas dans le repo** (ex. pour une API Hono : `npm run build`, puis importer `dist/app.js` et appeler `app.request("/api/...")` en boucle) lancé avec `node --cpu-prof --cpu-prof-dir=$PROF scenario.mjs`.

Puis : `bash $SKILL_DIR/scripts/hotspots.sh $PROF 15`
→ fonctions triées par temps CPU propre. `(garbage collector)` haut placé = churn mémoire (allocations en boucle).

Attention : le profil CPU ne voit pas l'attente I/O/réseau. Les patterns I/O (étape 3) se cherchent partout dans la portée, chauds ou non : un appel réseau en boucle coûte côté serveur distant aussi.

## 3. Détecter

Lire seulement les fichiers chauds + la portée I/O. Charger de `references/patterns.md` uniquement la section utile (CPU, Mémoire, I/O, Front, Infra). Chaque section donne une commande `grep` de pré-filtrage : la lancer avant de lire du code, pour économiser des tokens.

Pour chaque candidat, décider :

| Situation | Décision |
|---|---|
| chaud (dans le top du profil) ou I/O/réseau multiplié par une boucle | corriger |
| froid, gain négligeable | **ne pas corriger**, lister en « ignoré, froid » |
| correctif qui dégrade la lisibilité pour < 5 % de gain | ne pas corriger, l'expliquer |

## 4. Corriger, avec filet

Pour chaque correctif retenu :

1. Bench avant : `bash $SKILL_DIR/scripts/bench.sh -n 5 -- <commande du scénario>`
2. Snapshot : `bash $SKILL_DIR/scripts/guard.sh snapshot <fichiers modifiés>`
3. Plus petit diff qui corrige, même comportement observable.
4. Tests : `bash $SKILL_DIR/scripts/guard.sh check -- npm test` (dans le bon dossier). Échec ⇒ fichiers restaurés automatiquement ; on abandonne ce correctif et on le note.
5. Bench après, même commande, même `-n`.

## 5. Apprendre

Correctif accepté et prouvé ⇒ ajouter une entrée dans `references/project-patterns.md` (format en tête du fichier). La prochaine analyse la réutilise : la compétence grandit avec le projet.

## 6. Rapport

```markdown
## Rapport greenskill — <portée>

Scénario : `<commande>` · profil : top 3 = <fonctions>

| Fichier:ligne | Problème | Ressource | Correctif | Avant → Après |
|---|---|---|---|---|
| src/x.ts:42 | find() dans une boucle (O(n²)) | CPU | Map indexée | cpu 1.20 s → 0.08 s |

Ignorés (froids / gain négligeable) : …
Abandonnés (tests rouges) : …
Énergie estimée : X Wh → Y Wh par exécution du scénario (estimation, voir hypothèses de bench.sh).
```

Toujours dire que l'énergie est une **estimation** (temps CPU × puissance supposée), pas une mesure matérielle.
