# Observabilité de Namib : enregistrer et retrouver les erreurs

Rendu du défi **« Un café, deux sucres, trois erreurs dans les logs. »** (Nuit de l'Info 2026, équipe
Kurkkumopo).

> Le matin, l'admin lit « des utilisateurs ont dit que ça a planté hier ». En quelques minutes, il doit savoir
> ce qui s'est passé, quel composant est en cause, et avoir de quoi agir ou transmettre aux développeurs.

Le système est intégré au **projet du sujet national**, Namib : un jeu web en 3D où l'on accompagne un
explorateur pendant un raid dans le désert du Namib (sujet « Explorateur »), avec MIRA, une IA de bord.

Namib enregistre ses erreurs **à chaque niveau** : code du backend, base de données, requêtes SQL,
API, serveur web et navigateur du joueur. Chaque erreur devient une **ligne JSON** qui porte la date et
l'heure, le composant et un message de diagnostic. Ces lignes sont collectées, gardées **3 jours**, et
consultables dans un **tableau de bord Grafana** réservé à l'admin.

- [Accès de démonstration](#accès-de-démonstration)
- [Architecture](#architecture)
- [Une erreur, à quoi ça ressemble](#une-erreur-à-quoi-ça-ressemble)
- [Où les erreurs sont enregistrées (fichiers et lignes)](#où-les-erreurs-sont-enregistrées)
- [Comment elles sont transmises et stockées](#comment-elles-sont-transmises-et-stockées)
- [Installer et configurer](#installer-et-configurer)
- [Consulter les erreurs](#consulter-les-erreurs)
- [Choix et limites](#choix-et-limites)

## Accès de démonstration

| | |
| --- | --- |
| Application | https://kurkkumopo.info |
| Console admin des erreurs (Grafana) | Adresse et identifiants dans le formulaire de rendu et le PDF joint (« un-cafe-deux-sucres-trois-erreurs-dans-les-logs.pdf ») |

Le compte du jury ne voit **que** l'organisation Grafana « NDI » : le tableau de bord de Namib et les logs de
Namib, rien d'autre du serveur. Le tableau de bord **« Namib - Nuit de l'Info »** s'ouvre sur la section
**Error Overview**.

## Architecture

```
 Navigateur du joueur                     Cluster Kubernetes
 ─────────────────────                    ──────────────────────────────────────────────────────────────
 erreur JS / promesse ──POST /api/client-errors──▶ backend Hono ─┐
                                                   │ requêtes    │ une ligne JSON par événement
                                                   │ exceptions  │ sur stdout (info, warn) ou stderr (error)
                                                   │ SQLite      │
                                                   │ modèle MIRA │
 requêtes HTTP ──────────────────────────────▶ nginx (frontend) ─┤ journal d'accès et d'erreurs nginx
                                                                 ▼
                                   fichiers de logs des pods (/var/log/pods, sur chaque nœud)
                                                                 │
                                   collecteur OpenTelemetry (un par nœud) :
                                   lit les fichiers, retire les sondes Kubernetes,
                                   détecte le niveau (info / warn / error) et le composant
                                                                 │ OTLP HTTP, en-tête X-Scope-OrgID: ndi
                                                                 ▼
                                   Loki, locataire « ndi » : 3 jours de rétention
                                                                 │
                                   Grafana, organisation « NDI » (connexion Keycloak) :
                                   tableau de bord « Namib - Nuit de l'Info »
```

L'application ne dépend d'aucun outil de supervision. Elle écrit des lignes JSON sur sa sortie standard.
Tout le reste est de l'infrastructure, décrite dans [`config/`](config/).

## Une erreur, à quoi ça ressemble

Chaque ligne du backend a toujours `time` (date et heure UTC), `level`, `component` et `msg`, plus des
champs propres à l'événement :

```json
{"time":"2026-12-04T02:27:34.466Z","level":"warn","component":"api","msg":"GET /api/route-inconnue 404","method":"GET","path":"/api/route-inconnue","status":404,"durationMs":1}
{"time":"2026-12-04T02:27:32.851Z","level":"error","component":"db","msg":"cannot open the database: unable to open database file","path":"/nonexistent/runs.db","code":"ERR_SQLITE_ERROR","errcode":14,"errstr":"unable to open database file"}
{"time":"2026-12-04T03:00:35.173Z","level":"error","component":"frontend","msg":"TypeError: mission.objectives is undefined","kind":"error","page":"/","source":"https://kurkkumopo.info/assets/index.js","line":12,"column":34,"stack":"…","userAgent":"Mozilla/5.0 …"}
```

| `component` | Couche | Exemples |
| --- | --- | --- |
| `api` | API HTTP du backend | Requête (méthode, chemin, statut, durée), exception non gérée avec sa pile, route inconnue |
| `db` | Base de données SQLite | Base impossible à ouvrir, requête SQL en échec (requête, code et message SQLite) |
| `inference` | API externe du modèle de MIRA | Appel au modèle en échec (délai dépassé, service injoignable, réponse invalide) |
| `frontend` | Navigateur du joueur | Erreur JavaScript, promesse rejetée sans gestion |
| `nginx` | Serveur web du jeu | Journal d'accès (4xx en warn, 5xx en error) et journal d'erreurs nginx |
| `server` | Démarrage du backend | `backend listening on :8080` |

## Où les erreurs sont enregistrées

Les liens pointent vers les lignes concernées dans ce dépôt.

### Le format commun

| Fichier | Lignes | Rôle |
| --- | --- | --- |
| [`backend/src/logger.ts`](../../backend/src/logger.ts#L5-L9) | 5-9 | `log(level, component, msg, fields)` écrit **une ligne JSON** avec `time`, `level`, `component`, `msg` : `error` sur stderr, le reste sur stdout. Tout le backend passe par cette fonction. |
| [`backend/src/logger.ts`](../../backend/src/logger.ts#L11-L15) | 11-15 | `levelForStatus` : statut HTTP 5xx → `error`, 4xx → `warn`, sinon `info`. |

### Exécution du code et API (`component: "api"`)

| Fichier | Lignes | Rôle |
| --- | --- | --- |
| [`backend/src/adapters/logging.ts`](../../backend/src/adapters/logging.ts#L6-L18) | 6-18 | Middleware appliqué à **toutes** les requêtes : méthode, chemin (sans les paramètres, pour ne jamais journaliser de jeton), statut et durée. Les sondes de santé réussies sont ignorées (ligne 11). |
| [`backend/src/adapters/logging.ts`](../../backend/src/adapters/logging.ts#L20-L29) | 20-29 | `onError` : toute **exception non gérée** est journalisée en `error` avec son message, son type et sa **pile d'appels**. Le client ne reçoit qu'un `500 {"error":"internal error"}`. |
| [`backend/src/adapters/logging.ts`](../../backend/src/adapters/logging.ts#L31) | 31 | `notFound` : une route inconnue répond `404` en JSON, journalisée en `warn` par le middleware. |
| [`backend/src/app.ts`](../../backend/src/app.ts#L24) | 24 | Le middleware est monté **avant** toutes les routes. |

### Base de données et SQL (`component: "db"`)

| Fichier | Lignes | Rôle |
| --- | --- | --- |
| [`backend/src/adapters/database.ts`](../../backend/src/adapters/database.ts#L22-L30) | 22-30 | Ouverture de la base SQLite : en cas d'échec, journalise `cannot open the database` avec le chemin, le code et le message SQLite. |
| [`backend/src/adapters/database.ts`](../../backend/src/adapters/database.ts#L32-L42) | 32-42 | `exec`, `run`, `all` : **chaque** requête SQL passe par `guard`. |
| [`backend/src/adapters/database.ts`](../../backend/src/adapters/database.ts#L48-L56) | 48-56 | `guard` : une requête en échec est journalisée avec **la requête SQL**, `code`, `errcode` et `errstr`, puis relancée en `DatabaseError`. Les valeurs envoyées ne sont jamais journalisées. |
| [`backend/src/adapters/runsHttp.ts`](../../backend/src/adapters/runsHttp.ts#L20-L32) | 20-32 | Une `DatabaseError` donne une réponse `503 database unavailable`, elle-même journalisée en `error` par l'API : l'échec est visible des deux côtés. |
| [`backend/src/adapters/runs.ts`](../../backend/src/adapters/runs.ts#L62-L71) | 62-71 | Le journal de mission (parties terminées, meilleurs scores) qui utilise la base. |

### API externe (`component: "inference"`)

| Fichier | Lignes | Rôle |
| --- | --- | --- |
| [`backend/src/server.ts`](../../backend/src/server.ts#L37) | 37 | Un appel au modèle de MIRA en échec (délai, service injoignable, réponse invalide) est journalisé en `error` avec le détail. Le jeu bascule alors sur les répliques scriptées de MIRA. |

### Navigateur du joueur (`component: "frontend"`)

| Fichier | Lignes | Rôle |
| --- | --- | --- |
| [`frontend/src/main.ts`](../../frontend/src/main.ts#L33-L40) | 33-40 | Le signalement est installé **avant** le chargement des modèles 3D, pour attraper aussi les erreurs de chargement. |
| [`frontend/src/report/errors.ts`](../../frontend/src/report/errors.ts#L51-L70) | 51-70 | Construit le rapport : message, page, fichier, ligne, colonne et pile, coupés aux limites du backend. |
| [`frontend/src/report/errors.ts`](../../frontend/src/report/errors.ts#L72-L91) | 72-91 | Écoute `error` et `unhandledrejection`. **Anti-tempête** : la même erreur part au plus une fois par période de 30 s, et 20 au maximum par session (une erreur dans la boucle de rendu se répète 60 fois par seconde). |
| [`frontend/src/report/api.ts`](../../frontend/src/report/api.ts#L9-L17) | 9-17 | Envoi en `fetch(…, { keepalive: true })`, qui part même si l'onglet se ferme. Un échec d'envoi est ignoré : signaler une erreur ne doit pas en créer une autre. |
| [`backend/src/adapters/clientErrorsHttp.ts`](../../backend/src/adapters/clientErrorsHttp.ts#L28-L42) | 28-42 | `POST /api/client-errors` : corps validé ([`domain/clientErrors.ts`](../../backend/src/domain/clientErrors.ts#L3-L11)), 4 Kio maximum, quota par adresse, puis journalisé en `error` avec `component: "frontend"`. |

### Serveur web (`component: "nginx"`)

nginx écrit déjà son journal d'accès sur stdout et son journal d'erreurs sur stderr : rien à changer dans
l'image. Le niveau et le composant sont déduits par le collecteur (voir ci-dessous).

## Comment elles sont transmises et stockées

Les fichiers de [`config/`](config/) sont la configuration réellement déployée. Elle est extraite du dépôt
d'infrastructure, qui est privé.

| Fichier | Lignes | Rôle |
| --- | --- | --- |
| [`config/otel-collector-namib-logs.yaml`](config/otel-collector-namib-logs.yaml#L37-L46) | 37-46 | Collecteur OpenTelemetry, un par nœud : lit les fichiers de logs des pods Namib (`/var/log/pods/kurkkumopo_namib-*`) et en tire le pod et le conteneur. |
| [`config/otel-collector-namib-logs.yaml`](config/otel-collector-namib-logs.yaml#L53-L58) | 53-58 | Retire les sondes Kubernetes (`kube-probe`), qui noieraient les vraies requêtes. |
| [`config/otel-collector-namib-logs.yaml`](config/otel-collector-namib-logs.yaml#L59-L65) | 59-65 | Nomme le service : `namib-backend` ou `namib-frontend`. |
| [`config/otel-collector-namib-logs.yaml`](config/otel-collector-namib-logs.yaml#L66-L94) | 66-94 | **Détecte le niveau** de chaque ligne : stderr → `error` ; nginx `[warn]`/`[error]` ; accès 4xx → `warn`, 5xx → `error` ; un fichier introuvable n'est qu'un 404 (`warn`) ; pour une ligne JSON, son propre `level`. Le champ `component` d'une ligne JSON devient filtrable (lignes 90-91). |
| [`config/otel-collector-namib-logs.yaml`](config/otel-collector-namib-logs.yaml#L100-L110) | 100-110 | Envoie vers Loki avec l'en-tête `X-Scope-OrgID: ndi` : les logs de Namib vont dans un locataire à part. |
| [`config/loki-config.yaml`](config/loki-config.yaml#L11) | 11 | Loki multi-locataire : chaque lecture doit dire quel locataire elle lit. |
| [`config/loki-config.yaml`](config/loki-config.yaml#L41-L47) | 41-47 | **Rétention de 72 heures** (les erreurs « des derniers jours ») et métadonnées structurées (niveau, composant). |
| [`config/grafana-ndi-access.yaml`](config/grafana-ndi-access.yaml) | tout | Organisation Grafana « NDI » qui ne voit que le locataire `ndi` ; connexion Keycloak ; le rôle `ndi-judge` ne donne accès qu'à cette organisation. |
| [`config/grafana-dashboard-namib.json`](config/grafana-dashboard-namib.json) | tout | Le tableau de bord, importable tel quel dans Grafana. |
| [`config/namib-backend-deployment.yaml`](config/namib-backend-deployment.yaml#L37-L41) | 37-41 | Déploiement du backend : `DB_PATH` sur le volume persistant `namib-data` (fin du fichier), `TRUST_PROXY` pour les quotas derrière le proxy. |

## Installer et configurer

### L'application (enregistrement des erreurs)

Rien à installer en plus : la journalisation fait partie du code. Variables du backend (voir
[`backend/.env.example`](../../backend/.env.example)) :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `DB_PATH` | `:memory:` | Fichier SQLite du journal de mission. En production : `/data/namib.db`, sur un volume. |
| `CLIENT_ERRORS_PER_ADDRESS` | `60` | Erreurs de navigateur qu'une adresse peut signaler par heure. |
| `RUNS_PER_ADDRESS` | `30` | Parties qu'une adresse peut enregistrer par heure. |
| `TRUST_PROXY` | `false` | `true` derrière un proxy inverse, pour compter les quotas par joueur. |

En local, les erreurs s'affichent directement dans le terminal :

```bash
cd backend && npm ci && npm run build && DB_PATH=./namib.db npm start
cd frontend && npm ci && npm run dev        # VITE_BACKEND_URL=http://localhost:8080
```

### La chaîne de consultation (Kubernetes)

Prérequis : un cluster avec l'opérateur OpenTelemetry, Loki et Grafana.

1. **Loki** : appliquer [`config/loki-config.yaml`](config/loki-config.yaml) (multi-locataire, rétention 72 h).
2. **Collecteur** : `kubectl apply -n monitoring -f config/otel-collector-namib-logs.yaml`. Il démarre un pod par
   nœud, qui lit les logs des pods `namib-*` du namespace `kurkkumopo`. Adapter le chemin de la ligne 39 si
   l'application vit dans un autre namespace.
3. **Grafana** : reporter [`config/grafana-ndi-access.yaml`](config/grafana-ndi-access.yaml) dans les valeurs du
   chart, créer l'organisation « NDI » (id 2) et importer
   [`config/grafana-dashboard-namib.json`](config/grafana-dashboard-namib.json). Dans l'organisation NDI,
   **Administration > Default preferences > Home Dashboard** = « Namib - Nuit de l'Info ».
4. **Compte admin** : dans Keycloak (realm `firelink`), créer l'utilisateur et lui donner le rôle client
   `grafana` → `ndi-judge`.

Sans Kubernetes, n'importe quel outil qui lit du JSON ligne par ligne fonctionne aussi :
`npm start 2>&1 | jq 'select(.level == "error")'`.

## Consulter les erreurs

1. Ouvrir la console Grafana, cliquer sur **« Sign in with Keycloak »** et se connecter avec les identifiants
   du formulaire de rendu. Le tableau de bord **« Namib - Nuit de l'Info »** s'ouvre.
2. En haut : la **période** (24 dernières heures par défaut, jusqu'à 3 jours) et deux filtres, **Level**
   (`error`, `warn`, `info`) et **Component** (`api`, `db`, `inference`, `frontend`, `nginx`, `server`).
3. La section **Error Overview** répond aux trois questions du défi :

   | Panneau | Question |
   | --- | --- |
   | **Errors**, **Warnings**, **Database errors**, **API errors (5xx)** | Combien, et quand (courbe en fond) ? |
   | **Errors and warnings over time** | À quelle heure ça a commencé ? |
   | **Which component fails?** | Quel composant est en cause ? |
   | **Error log: time, component, message** | Que s'est-il passé ? Une ligne par erreur : `heure  NIVEAU  [composant] message`. |
   | **Failed SQL queries** | Quelle requête a échoué, avec quel code SQLite ? |

4. **Cliquer sur une ligne** du journal affiche tous ses champs : chemin, statut, durée, requête SQL, code
   d'erreur, pile d'appels, page et navigateur du joueur. Le menu de la ligne permet de copier un lien vers
   cette erreur, à transmettre aux développeurs.

**Scénario « ça a planté hier »** : choisir la période « hier » ; le compteur **Errors** et le graphe montrent
l'heure du problème ; **Which component fails?** désigne le composant ; filtrer **Component** sur ce
composant ; ouvrir la ligne dans **Error log** pour lire le message, la requête SQL ou la pile d'appels.

Pour aller plus loin, **Explore** permet d'écrire ses propres requêtes LogQL, par exemple :

```logql
{service_name="namib-backend"} | detected_level="error"
{service_name="namib-backend"} | component="db" | json | line_format "{{.msg}} | {{.query}}"
sum by (component) (count_over_time({service_name=~"namib-.+"} | detected_level="error" [1h]))
```

## Choix et limites

- **Format plutôt qu'outil** : l'application n'écrit que du JSON sur sa sortie standard, sans dépendance de
  supervision. On pourrait remplacer Loki et Grafana sans toucher au code.
- **Pas de données sensibles** : pas de paramètres d'URL (jetons), pas de valeurs des requêtes SQL, un
  navigateur coupé à 200 caractères.
- **Protégé contre l'abus** : les signalements du navigateur sont validés, limités en taille et par adresse ;
  un rapport refusé n'est pas journalisé, pour qu'on ne puisse pas remplir les logs.
- **Isolé** : le compte admin ne voit que les logs de Namib, pas le reste du serveur.
- **Historique** : 72 heures. Au-delà, Loki supprime les lignes ; il suffit d'augmenter `retention_period`.
