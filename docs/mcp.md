# Serveur MCP de MIRAGE

Défi [« IA qu'à demander »](https://www.nuitdelinfo.com/defis/01a21d6c-59ac-7989-829e-9b1e89e6bf0b) (Cyberg).

MIRAGE est le jeu de l'équipe pour le sujet national : Stéphane est seul dans le désert du Namib pour un raid de
quatre jours. Le serveur MCP **branche une IA du cloud sur la partie en cours** : il lui donne des outils pour

- **récolter des données du jeu** (état du camp, alertes, robots, vigilance de Stéphane, projection de la journée) ;
- **prendre des décisions dans le jeu** (replier les panneaux, lancer un robot, répondre à une crise, mettre un
  appareil en veille), que le joueur valide.

Les mêmes outils servent deux IA :

- **MIRA**, l'assistante du jeu : le backend envoie la question du joueur à un modèle du cloud avec ces outils, et le
  modèle répond ou propose un ordre ;
- **tout client MCP** (Claude Desktop, Claude Code, VS Code…) : le serveur `/api/mcp` expose ces outils par le
  protocole MCP, pour piloter la partie depuis un assistant externe, en langage naturel.

Ce n'est pas une démo à part : chaque appel d'outil est relayé à l'onglet du jeu, qui répond avec l'état réel de la
partie et applique les ordres avec ses propres règles.

## Sommaire

- [Brancher un client en deux minutes](#brancher-un-client-en-deux-minutes)
- [Les sept outils](#les-sept-outils)
- [Comment c'est branché sur le jeu](#comment-cest-branché-sur-le-jeu)
- [Sécurité](#sécurité)
- [Scénario de démonstration](#scénario-de-démonstration)
- [Dépannage](#dépannage)
- [Où est le code](#où-est-le-code)

## Brancher un client en deux minutes

### 1. Obtenir le code d'appairage

Un client MCP externe doit dire **quelle partie** il pilote : plusieurs joueurs peuvent jouer en même temps, chacun
dans son onglet. À l'ouverture, chaque onglet reçoit donc du backend un code de six caractères, qui sert aussi de
jeton d'accès. (MIRA n'en a pas besoin : elle est déjà dans l'onglet.)

Ouvrir le jeu (en ligne : <https://kurkkumopo.info>, ou en local, voir plus bas). Le code s'obtient de deux façons :

- sur le Minitel du jeu, taper `CODE` puis Entrée : MIRA répond `LIAISON QG : CODE K7QX2M` ;
- dans le menu de pause (Échap) : ligne `Liaison QG : code K7QX2M`.

Le code vaut tant que l'onglet reste ouvert. Recharger la page en donne un nouveau.

### 2. Déclarer le serveur dans le client

Transport : HTTP « streamable », sans état. URL : `https://kurkkumopo.info/api/mcp` (en local :
`http://localhost:8080/api/mcp`). Le code d'appairage sert de jeton.

**Claude Code**

```sh
claude mcp add --transport http mirage https://kurkkumopo.info/api/mcp \
  --header "Authorization: Bearer K7QX2M"
```

**Fichier `mcp.json`** (Claude Desktop, Cursor, et la plupart des clients)

```json
{
  "mcpServers": {
    "mirage": {
      "type": "http",
      "url": "https://kurkkumopo.info/api/mcp",
      "headers": { "Authorization": "Bearer K7QX2M" }
    }
  }
}
```

Selon le client, la clé s'appelle `servers` au lieu de `mcpServers`, ou le type `streamable-http`. L'en-tête
`X-Pairing-Code: K7QX2M` est accepté à la place d'`Authorization`.

### 3. Demander

| Demande | Outil appelé |
|---|---|
| « Comment va Stéphane ? » | `lire_vigilance` |
| « Où en est le camp ? » | `lire_etat_mission` |
| « Y a-t-il une alerte ? » | `lister_alertes` |
| « Dans quel état sont les robots ? » | `etat_robots` |
| « Que gagnerait-il à couper le labo ? » | `projeter` |
| « Replie les panneaux, une tempête arrive. » | `envoyer_ordre` |
| « Mets le chargeur des drones en veille. » | `basculer_veille` |

### Sans client MCP : un appel avec curl

```sh
curl -s https://kurkkumopo.info/api/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -H 'authorization: Bearer K7QX2M' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"etat_robots","arguments":{}}}'
```

### En local

```sh
cd backend && npm ci && npm run build
ALLOWED_ORIGINS=http://localhost:5173 npm start      # backend et serveur MCP sur :8080
cd ../frontend && npm ci && VITE_BACKEND_URL=http://localhost:8080 npm run dev   # le jeu sur :5173
```

Sans navigateur, `npm run fake-game` dans `backend/` lance un faux onglet de jeu : il affiche un code d'appairage et
répond aux sept outils à partir d'une mission figée (jour 2, une tempête de sable ouverte).

## Les sept outils

Une seule définition par outil ([`backend/src/domain/tools.ts`](../backend/src/domain/tools.ts)) : nom, titre,
description en français et schéma d'entrée. Elle sert au serveur MCP **et** à MIRA, l'IA embarquée du jeu, qui reçoit
les mêmes outils au format OpenAI. Chaque outil est annoncé avec `readOnlyHint` pour que le client sache lesquels
agissent.

| Outil | Type | Ce qu'il fait |
|---|---|---|
| `lire_etat_mission` | lecture | Jour et heure du raid, énergie, eau, carburant, pièces, hydratation et température de Stéphane, panneaux, éoliennes, groupe, appareils en veille, objectif du jour. |
| `lister_alertes` | lecture | Crises ouvertes (tempête de sable, kit incomplet, serpent) avec leurs options et les secondes restantes, puis les alertes annoncées avec heure et probabilité. |
| `etat_robots` | lecture | Batterie, état, position (déployé ou au camp) et surchauffe de la mule, de l'éclaireur et des deux drones. |
| `lire_vigilance` | lecture | Bilan de vigilance de Stéphane : score, niveau, temps de réaction aux crises, inactivité, et si MIRA a pris la main. |
| `projeter` | lecture | Joue la journée sur une copie de la partie, sans puis avec un ordre, et rend l'écart : énergie ce soir, point bas, délestage, objectif, risques. Ne donne jamais l'ordre. |
| `envoyer_ordre` | **action** | Propose un ordre au camp : panneaux, éoliennes, groupe électrogène, déployer, rappeler ou réparer un robot, choisir une option d'une crise. |
| `basculer_veille` | **action** | Propose de mettre un appareil en veille ou de le rallumer. |

Arguments d'`envoyer_ordre` : `{ordre, machine?, crise?, option?}`.

| `ordre` | Champs requis |
|---|---|
| `replier_panneaux`, `deplier_panneaux`, `freiner_eoliennes`, `liberer_eoliennes`, `demarrer_groupe`, `arreter_groupe` | aucun |
| `deployer`, `rappeler`, `reparer` | `machine` : `mule`, `scout`, `drone1` ou `drone2` |
| `choisir` | `crise` (entier ≥ 1) et `option` (0 à 2) |

Arguments de `basculer_veille` : `{appareil, veille}`, avec `appareil` parmi `climate`, `antenna`, `monitors`,
`droneCharger`, `robotCharger`, `lab`. `projeter` prend les arguments de l'un ou de l'autre.

Le format exact des réponses est dans [backend/README.md](../backend/README.md#les-outils).

## Comment c'est branché sur le jeu

```
Client MCP (assistant IA du QG)
        │  POST /api/mcp, Authorization: Bearer <code>
        ▼
Backend (Node, Hono, SDK MCP officiel TypeScript)
        │  WebSocket /api/link, ouverte par l'onglet du jeu
        ▼
Onglet du jeu dans le navigateur : la partie, ses règles, Stéphane
```

1. À l'ouverture, l'onglet du jeu ouvre une WebSocket vers le backend, qui lui attribue un code d'appairage.
2. Un appel d'outil arrive sur `/api/mcp` avec ce code. Le backend valide les arguments, puis relaie l'appel à
   l'onglet par la WebSocket.
3. Le jeu répond en moins de cinq secondes : les données de la partie, ou pour une action un accusé
   `{"status":"pending"}`.
4. Pour une action, l'ordre apparaît sur le Minitel de Stéphane : `LE QG PROPOSE : REPLIER LES PANNEAUX.` puis
   `O : OUI. N : NON. (20 S)`. Rien ne change dans la partie tant qu'il n'a pas répondu oui.

Le backend ne garde aucun état de partie : la vérité est dans l'onglet. Le QG subit aussi les règles du désert :
antenne en veille ou tempête de sable, la liaison satellite est coupée et l'outil rend le refus du jeu tel quel
(`Liaison satellite coupée : antenne en veille.`).

## Sécurité

| Risque | Parade |
|---|---|
| Un inconnu appelle le serveur | Chaque requête doit porter le code d'appairage d'un onglet ouvert. Sans code valide : `401`. Le code est tiré avec un générateur cryptographique, n'existe que le temps de l'onglet, et ne donne accès qu'à cette partie. |
| Arguments malformés ou inattendus | Schémas zod stricts, validés par le backend avant tout relais : valeurs énumérées, bornes sur les entiers, aucun champ en plus. Un appel invalide n'atteint jamais le jeu. |
| L'IA agit sans l'accord du joueur | Une action n'est jamais exécutée par le serveur : c'est une proposition, que Stéphane accepte ou refuse dans le jeu. Sans réponse en 20 secondes, elle est abandonnée. |
| L'IA inonde le joueur d'ordres | Les propositions passent par une file bornée : au-delà, l'outil rend `Stéphane a déjà trop d'ordres à valider`. Un ordre impossible (machine déjà dehors, crise fermée) est refusé avec la raison. |
| Injection de prompt par les données | Les outils ne rendent que des données structurées produites par le jeu (JSON), jamais du texte libre saisi par un tiers. Les messages d'erreur sont des phrases fixes du jeu, bornées à 300 caractères. Côté MIRA, la question du joueur est marquée comme non fiable dans le prompt système. |
| Un site tiers ouvre la liaison du jeu | La WebSocket `/api/link` refuse toute origine hors de `ALLOWED_ORIGINS` (`403`). |
| Abus du serveur | Sans état, sans session : rien à détourner entre deux requêtes. Les routes de MIRA ont des quotas par session et par adresse. |

Limite connue : le nombre d'essais du code d'appairage n'est pas limité (six caractères sur 32 symboles, environ un
milliard de valeurs, valables le temps d'un onglet).

## Scénario de démonstration

Le jeu ouvert d'un côté, un client MCP de l'autre.

1. **« Fais-moi le point sur le camp. »** L'assistant enchaîne `lire_etat_mission`, `etat_robots` et
   `lister_alertes`, et résume la journée en cours.
2. **« Une tempête est annoncée : que perd-il s'il ne fait rien ? »** `projeter` joue la journée avec et sans
   l'ordre et rend l'écart en kWh, avec la branche « si la tempête vient ».
3. **« Mets le camp à l'abri. »** `envoyer_ordre` : la proposition s'écrit sur le Minitel du joueur, qui tape O. Les
   panneaux se replient dans la vue 3D.
4. **L'inattendu : le QG qui s'inquiète.** « Il répond encore ? » appelle `lire_vigilance` : si Stéphane n'a rien
   touché depuis longtemps, l'assistant le voit (score en baisse, niveau « fatigué ») et peut le dire avant MIRA.
   Couper l'antenne dans le jeu, puis redemander : l'assistant reçoit `Liaison satellite coupée : antenne en veille.`
   Le joueur peut donc faire taire le QG en éteignant son antenne.

## Dépannage

| Symptôme | Cause |
|---|---|
| `401`, `Aucun jeu MIRAGE n'est appairé à ce code` | Code faux ou périmé : l'onglet a été fermé ou rechargé. Redemander `CODE` sur le Minitel. |
| `LIAISON QG : HORS LIGNE` sur le Minitel | Le jeu n'a pas de backend (`VITE_BACKEND_URL` absent) ou la WebSocket est refusée (`ALLOWED_ORIGINS`). |
| `MIRAGE ne répond pas` | L'onglet n'a pas répondu en cinq secondes : onglet en arrière-plan ou figé. |
| `Liaison satellite coupée : …` | Règle du jeu : antenne en veille ou tempête de sable. |
| `405` sur `GET /api/mcp` | Normal : serveur sans état, sans flux SSE. Seul `POST` est servi. |

## Où est le code

| Quoi | Fichier |
|---|---|
| Définition des outils et schémas | [`backend/src/domain/tools.ts`](../backend/src/domain/tools.ts) |
| Serveur MCP (SDK officiel, HTTP streamable) | [`backend/src/adapters/mcp.ts`](../backend/src/adapters/mcp.ts) |
| Codes d'appairage | [`backend/src/domain/pairing.ts`](../backend/src/domain/pairing.ts) |
| Relais vers l'onglet du jeu | [`backend/src/domain/link.ts`](../backend/src/domain/link.ts) |
| Exécution des outils dans le jeu | [`frontend/src/mira/tools.ts`](../frontend/src/mira/tools.ts) |
| Propositions et validation par le joueur | [`frontend/src/mira/remote.ts`](../frontend/src/mira/remote.ts), [`frontend/src/mira/proposals.ts`](../frontend/src/mira/proposals.ts) |
| Faux onglet de jeu, pour tester sans navigateur | [`backend/src/fake-game/`](../backend/src/fake-game/) |

Contrat HTTP et WebSocket complet : [backend/README.md](../backend/README.md#serveur-mcp).
