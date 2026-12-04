# MIRAGE · équipe Kurkkumopo

Nuit de l'Info 2026.

MIRAGE est un jeu dans le navigateur. Stéphane est seul dans le désert du Namib pour un raid de quatre jours. Depuis un cockpit 3D, on le suit à travers un mur d'écrans, le flux du drone, une carte et un Minitel. On gère l'énergie et l'eau du camp, les robots et les crises (tempête de sable, serpent…), avec l'aide de **MIRA**, l'assistante IA du cockpit.

## Architecture

```
 navigateur (frontend, three.js)
   │  ├─ HTTP /api/session, /api/mira ─▶ backend ──▶ modèle compatible OpenAI (facultatif)
   │  └─ WebSocket /api/link ◀─────────▶ backend ◀── HTTP /api/mcp ── IA externe (client MCP)
```

| Dossier | Contenu |
|---|---|
| [`frontend/`](frontend/) | Le jeu : TypeScript, Vite, three.js. Logique de partie dans `src/game/`, scène 3D dans `src/scene/`, écrans et HUD dans `src/view/`, MIRA scriptée dans `src/mira/`. |
| [`backend/`](backend/) | API Hono sans état de partie : passerelle IA de MIRA et serveur MCP. Voir [backend/README.md](backend/README.md). |
| [`assets/`](assets/) | Sources Blender des modèles 3D et crédits. Voir [assets/README.md](assets/README.md). |
| [`.claude/skills/greenskill-analyser/`](.claude/skills/greenskill-analyser/) | Le skill d'éco-conception (défi GreenSkill). |
| [`green-reports/`](green-reports/) | Rapports du skill : mesures avant/après. |
| [`AGENT.md`](AGENT.md) | Règles de travail pour les humains et les IA du repo. |

## Lancer

Prérequis : Node 26.

```sh
# backend, sur :8080
cd backend && npm ci && npm run build && npm start

# frontend, serveur de dev Vite
cd frontend && npm ci && npm run dev
```

Sans variable d'environnement, le backend démarre et MIRA reste scriptée. Pour brancher un modèle, voir [`backend/.env.example`](backend/.env.example).

Images Docker : `docker build backend` et `docker build frontend` (Node 26 alpine et nginx non-root, port 8080). Sur `main`, la CI les publie sur GHCR.

## Tests et qualité

```sh
cd backend && npm test && npm run typecheck
cd frontend && npm test && npm run typecheck
```

Tests Vitest à côté de chaque fichier (`*.test.ts`), couverture LCOV analysée par SonarCloud.

## Défis

| Défi | Statut | Où |
|---|---|---|
| [Développez façon TPS](#développez-façon-tps) | ✅ en place | CI, SonarCloud, [`AGENT.md`](AGENT.md) |
| [GreenSkill](#greenskill) | ✅ en place | [`.claude/skills/greenskill-analyser/`](.claude/skills/greenskill-analyser/), [`green-reports/`](green-reports/) |
| [IA qu'à demander](#ia-quà-demander) | ✅ en place | [docs/mcp.md](docs/mcp.md), [`backend/src/adapters/mcp.ts`](backend/src/adapters/mcp.ts), [`backend/src/domain/tools.ts`](backend/src/domain/tools.ts) |
| [curl-moi ça](#curl-moi-ça) | 🚧 en cours | [`frontend/src/terminal/`](frontend/src/terminal/) |
| [Un café, deux sucres, trois erreurs dans les logs](#un-café-deux-sucres-trois-erreurs-dans-les-logs) | 🚧 en cours | [`backend/src/logger.ts`](backend/src/logger.ts), [backend/README.md](backend/README.md#journaux) |

### Développez façon TPS

[Page du défi](https://www.nuitdelinfo.com/defis/01a22d66-47a5-78af-bc8f-61b1e59273e3) · Toyota Motor Manufacturing France

Construire le projet comme une usine du Toyota Production System : Quality Gate vert, tests, couverture, commits réguliers, amélioration continue.

- [`.github/workflows/appeler-tps-challenge.yml`](.github/workflows/appeler-tps-challenge.yml) appelle l'usine qualité Toyota à chaque push sur `main`. Le fichier n'est jamais modifié.
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) : typecheck des deux apps et build des images Docker, sur chaque PR.
- `main` protégée : on ne merge pas avec un Quality Gate rouge.
- Pas d'exclusion SonarCloud : tout le code est scanné.
- [`AGENT.md`](AGENT.md) fixe les règles : petits commits Conventional Commits, tests livrés avec le code, Jidoka (on répare un Quality Gate rouge avant toute autre chose), actions GitHub épinglées par SHA, images non-root.
- Classement : [haingue.github.io/nuitdelinfo2026](https://haingue.github.io/nuitdelinfo2026/).

### GreenSkill

[Page du défi](https://www.nuitdelinfo.com/defis/01a21f23-42c9-7c60-89c8-11ec0c8b6ee4) · Salvia Développement

Un skill Claude qui détecte et corrige le code qui surconsomme CPU, mémoire, I/O ou réseau.

- Dans Claude Code : `/greenskill-analyser`, ou « réduis la consommation de … ».
- Il profile le code (`node --cpu-prof`) et ne corrige que les points chauds. Il mesure avant et après, et annule automatiquement un correctif qui casse les tests.
- Détails : [README du skill](.claude/skills/greenskill-analyser/README.md). Résultats : [`green-reports/`](green-reports/).

### IA qu'à demander

[Page du défi](https://www.nuitdelinfo.com/defis/01a21d6c-59ac-7989-829e-9b1e89e6bf0b) · Cyberg

Un serveur MCP branché sur le jeu : une IA externe (assistant de bureau, éditeur) suit Stéphane depuis le « QG » avec les sept outils de MIRAGE, et lui propose des ordres qu'il valide dans le jeu.

**Documentation complète : [docs/mcp.md](docs/mcp.md)** (brancher un client, outils, sécurité, scénario de démonstration, dépannage).

| Outil | Type |
|---|---|
| `lire_etat_mission` | lecture |
| `lister_alertes` | lecture |
| `etat_robots` | lecture |
| `lire_vigilance` | lecture |
| `projeter` | lecture : simule la journée avec et sans un ordre, sans le donner |
| `envoyer_ordre` | action |
| `basculer_veille` | action |

**Brancher un client MCP**

1. Ouvrir le jeu et taper `CODE` sur le Minitel (ou ouvrir le menu de pause) : le code d'appairage de l'onglet s'affiche. Sans le jeu, `npm run fake-game` dans `backend/` lance un faux onglet qui affiche aussi un code.
2. Déclarer le serveur dans le client, par exemple `mcp.json` :

   ```json
   {
     "mcpServers": {
       "mirage": {
         "type": "http",
         "url": "https://kurkkumopo.info/api/mcp",
         "headers": { "Authorization": "Bearer <CODE-D-APPAIRAGE>" }
       }
     }
   }
   ```

   En local : `http://localhost:8080/api/mcp`.
3. Demander par exemple « Comment va Stéphane ? », « Que gagnerait-il à couper le labo ? » ou « Replie les panneaux ».

Sécurité :
- Chaque requête doit porter le code d'appairage de l'onglet.
- Les arguments sont validés par un schéma zod strict avant d'atteindre le jeu.
- Une action n'est qu'une proposition : Stéphane la valide ou la refuse dans le jeu.
- Les appels du QG ne passent que si la liaison satellite tient : antenne allumée, pas de tempête de sable.

### curl-moi ça

[Page du défi](https://www.nuitdelinfo.com/defis/01a22bfb-7700-71ba-8812-1cc70aa7f82b) · Othila Academy

Une version terminal du site : `curl -sL https://<site>` doit rendre du texte sur 80 colonnes, pas du HTML. Il faut au moins 3 écrans, une action qui modifie l'état, et un peu de style ANSI.

Fait :
- [`frontend/src/terminal/canvas.ts`](frontend/src/terminal/canvas.ts) : une grille de caractères (80 colonnes pour le défi) où l'on écrit du texte à une position, avec un style ANSI par caractère. Elle se rend en texte brut ou en couleurs ANSI, sans espaces en fin de ligne, et chaque ligne colorée se termine par un retour au style normal.

Reste à faire : une route côté serveur qui reconnaît curl (en-têtes `User-Agent` et `Accept`) et répond en `text/plain`, l'accueil, au moins 3 écrans, et une action visible à la fois dans le terminal et dans le jeu.

### Un café, deux sucres, trois erreurs dans les logs

[Page du défi](https://www.nuitdelinfo.com/defis/01a20815-a15b-7ef3-a499-50a07046966a) · Campus la Futaie

Journaliser les erreurs à plusieurs niveaux du projet, et pouvoir retrouver celles des derniers jours avec la date, le composant et un message utile.

Fait, à plusieurs niveaux du projet :
- **Format commun** : une ligne JSON par événement, avec `time`, `level` (`info`, `warn`, `error`), `component`, `msg` et des champs utiles. Les erreurs vont sur stderr, le reste sur stdout.
- **API** (`component: "api"`) : chaque requête avec sa méthode, son chemin, son statut et sa durée, en `warn` pour un 4xx et en `error` pour un 5xx. Une exception non gérée est journalisée avec sa pile et renvoie un `500` générique au client.
- **Base de données** (`db`) : base SQLite impossible à ouvrir, requête SQL en échec avec son code d'erreur. Les valeurs envoyées ne sont jamais journalisées.
- **Modèle de MIRA** (`inference`) : appel au modèle en échec.
- **Navigateur** (`frontend`) : le jeu remonte ses erreurs JavaScript (message, page, fichier, ligne, pile) via `POST /api/client-errors`, avec un quota par adresse IP.

Détail des composants : [backend/README.md](backend/README.md#journaux).

Reste à faire : pouvoir rechercher les erreurs des derniers jours.

## Équipe

Kurkkumopo.
