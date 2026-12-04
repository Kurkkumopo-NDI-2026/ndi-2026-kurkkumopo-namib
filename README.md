# MIRAGE · équipe Kurkkumopo

Nuit de l'Info 2026.

MIRAGE est un jeu dans le navigateur. Stéphane est seul dans le désert du Namib pour un raid de quatre jours. Depuis un cockpit 3D, on le suit à travers un mur d'écrans, le flux du drone, une carte et un Minitel. On gère l'énergie et l'eau du camp, les robots et les crises (tempête de sable, serpent…), avec l'aide de **MIRA**, l'assistante IA du cockpit.

Ce que le jeu répond à l'énoncé du sujet national, demande par demande : [docs/sujet-national.md](docs/sujet-national.md).

## Architecture

```
 navigateur (frontend, three.js)
   │  ├─ HTTP /api/session, /api/mira ─▶ backend ──▶ passerelle ai-gateway ──▶ modèles (facultatif)
   │  └─ WebSocket /api/link ◀─────────▶ backend ◀── HTTP /api/mcp ── IA externe (client MCP)

 curl ──▶ nginx du frontend ──▶ serveur terminal (texte sur 80 colonnes)
```

Le jeu et sa version terminal sont à la même adresse : nginx envoie au serveur terminal les requêtes qui n'acceptent pas le HTML (curl), sauf les fichiers du site.

| Dossier | Contenu |
|---|---|
| [`frontend/`](frontend/) | Le jeu : TypeScript, Vite, three.js. Logique de partie dans `src/game/`, scène 3D dans `src/scene/`, écrans et HUD dans `src/view/`, MIRA scriptée dans `src/mira/`, version terminal dans `src/terminal/`. |
| [`backend/`](backend/) | API Hono : passerelle IA de MIRA, serveur MCP, journal de mission SQLite (parties terminées, meilleurs scores) et remontée des erreurs du navigateur. Voir [backend/README.md](backend/README.md). |
| [`docs/observability/`](docs/observability/) | Journalisation et consultation des erreurs (défi « Un café, deux sucres, trois erreurs dans les logs »). |
| [`compose.yaml`](compose.yaml) | Services locaux : passerelle ai-gateway, backend, site et terminal. |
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

Avec Docker (`compose.yaml`) :

```sh
docker compose up -d                              # passerelle ai-gateway seule, sur :8089
docker compose --profile backend up -d --build    # + backend, sur :8080
docker compose --profile web up -d --build        # + site et version terminal, sur :8081
curl -sL http://localhost:8081                    # la version terminal
```

Images Docker, toutes non-root sur le port 8080 :
- `docker build backend` (Node 26 alpine) ;
- `docker build frontend` (nginx). `TERMINAL_URL` donne l'adresse du serveur terminal, `http://terminal:8080` par défaut ;
- `docker build -f frontend/Dockerfile.terminal frontend` (Node 26 alpine).

Sur `main`, la CI les publie sur GHCR : `backend`, `frontend` et `terminal`.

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
| [curl-moi ça](#curl-moi-ça) | ✅ en ligne | [`docs/curl-moi.md`](docs/curl-moi.md), [`frontend/src/terminal/`](frontend/src/terminal/), [`frontend/Dockerfile.terminal`](frontend/Dockerfile.terminal), [`frontend/templates/default.conf.template`](frontend/templates/default.conf.template) |
| [Un café, deux sucres, trois erreurs dans les logs](#un-café-deux-sucres-trois-erreurs-dans-les-logs) | ✅ en place | [`docs/observability/`](docs/observability/), [`backend/src/logger.ts`](backend/src/logger.ts) |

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

Un serveur MCP qui branche une IA du cloud sur la partie en cours : sept outils pour récolter les données du jeu et y prendre des décisions, que le joueur valide. Les mêmes outils servent MIRA, l'assistante du jeu, et tout client MCP externe (assistant de bureau, éditeur).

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

Essayer :

```sh
curl -sL --max-time 10 https://kurkkumopo.info      # le poste : tout le mur d'écrans
curl -sL "https://kurkkumopo.info/?color=0"         # sans couleurs
curl -sL https://kurkkumopo.info/carte              # un écran
curl -d commande=eco https://kurkkumopo.info/pupitre
curl https://kurkkumopo.info/drone/live             # le drone en direct, 6 s
curl https://kurkkumopo.info/aide                   # toutes les commandes
curl -d code=XXXXXX https://kurkkumopo.info/qg      # se lier à la partie du site (code : Échap sur le site)
curl -d ordre=demarrer_groupe https://kurkkumopo.info/qg
```

Fait :
- **Même application, autre client** : le serveur terminal ([`server.ts`](frontend/src/terminal/server.ts), [`serve.ts`](frontend/src/terminal/serve.ts)) fait tourner la logique de partie du jeu et répond en `text/plain; charset=utf-8`, sur 80 colonnes, en moins de 10 secondes.
- **Accueil** : nom, propos en trois lignes, liste des commandes, puis le mur d'écrans ([`home.ts`](frontend/src/terminal/home.ts), [`wall.ts`](frontend/src/terminal/wall.ts)).
- **Écrans** : `checklist`, `cockpit`, `alertes`, `machines`, `energie`, `minitel`, `drone`, `carte`, `pupitre`, plus `menu` et `passer` ([`pages.ts`](frontend/src/terminal/pages.ts), [`routes.ts`](frontend/src/terminal/routes.ts)).
- **Actions** (POST) : actionner le pupitre (`commande=…`), répondre à une crise (`choix=…`), parler à MIRA au Minitel (`msg=…`), piloter le drone (`pilote=…`, `manche=…`), manier la carte (`touche=…`).
- **Effet visible côté web** (`/qg`) : le terminal se lie à la partie ouverte dans un navigateur avec son code d'appairage, la lit en direct et lui propose des ordres par la liaison QG du backend ([`qg.ts`](frontend/src/terminal/qg.ts), [`headquarters.ts`](frontend/src/terminal/headquarters.ts)). L'ordre apparaît sur le site, Stéphane l'accepte (O) ou le refuse (N).
- **Panache** : couleurs ANSI 256, cadres, carte en caractères, drone animé en direct ([`live.ts`](frontend/src/terminal/live.ts)) ; `?color=0` pour du texte brut.
- **Une partie par joueur**, gardée en mémoire et reconnue par son adresse IP ([`sessions.ts`](frontend/src/terminal/sessions.ts)). Une seule réplique du serveur pour cette raison.
- **Routage** ([`frontend/templates/default.conf.template`](frontend/templates/default.conf.template)) : nginx envoie au terminal les requêtes qui n'acceptent pas `text/html` et ne visent pas un fichier du site. Le navigateur charge `/assets` et `/models` avec `Accept: */*`, ces fichiers restent donc servis par nginx. Les en-têtes `Host` et `X-Forwarded-Proto` sont transmis, pour que les commandes affichées portent l'adresse du joueur, et `/drone/live` n'est pas mis en tampon.

Toutes les commandes, le fonctionnement et la correspondance site ↔ terminal : [`docs/curl-moi.md`](docs/curl-moi.md).

### Un café, deux sucres, trois erreurs dans les logs

[Page du défi](https://www.nuitdelinfo.com/defis/01a20815-a15b-7ef3-a499-50a07046966a) · Campus la Futaie

Journaliser les erreurs à plusieurs niveaux du projet, et pouvoir retrouver celles des derniers jours avec la date, le composant et un message utile.

Fait, à plusieurs niveaux du projet :
- **Format commun** : une ligne JSON par événement, avec `time`, `level` (`info`, `warn`, `error`), `component`, `msg` et des champs utiles. Les erreurs vont sur stderr, le reste sur stdout.
- **API** (`component: "api"`) : chaque requête avec sa méthode, son chemin, son statut et sa durée, en `warn` pour un 4xx et en `error` pour un 5xx. Une exception non gérée est journalisée avec sa pile et renvoie un `500` générique au client.
- **Base de données** (`db`) : base SQLite impossible à ouvrir, requête SQL en échec avec son code d'erreur. Les valeurs envoyées ne sont jamais journalisées.
- **Modèle de MIRA** (`inference`) : appel au modèle en échec.
- **Navigateur** (`frontend`) : le jeu remonte ses erreurs JavaScript (message, page, fichier, ligne, pile) via `POST /api/client-errors`, avec un quota par adresse IP.
- **Serveur web** (`nginx`) : journal d'accès et d'erreurs de nginx, niveau déduit du statut.
- **Consultation** : un collecteur OpenTelemetry lit les journaux des conteneurs et les envoie à Loki (3 jours de rétention). Un tableau de bord Grafana montre les erreurs par composant, avec la date, l'heure et le message, et les requêtes SQL en échec.

Fonctionnement, fichiers et lignes, installation et consultation : [docs/observability/](docs/observability/). Détail des composants : [backend/README.md](backend/README.md#journaux).

## Équipe

Kurkkumopo.
