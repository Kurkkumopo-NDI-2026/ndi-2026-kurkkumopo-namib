# curl-moi ça : MIRAGE en terminal

La version terminal de MIRAGE, pour le défi « curl-moi ça ». À l'adresse du site, un navigateur reçoit le jeu 3D et `curl` reçoit le même jeu en texte : 80 colonnes, UTF-8, couleurs ANSI.

```sh
curl -sL --max-time 10 https://kurkkumopo.info
```

## Comment ça marche

```
               Accept: text/html ?
curl / navigateur ──▶ nginx (image frontend) ──oui──▶ le site 3D (index.html, /assets, /models)
                              │
                              non
                              ▼
                     serveur terminal (image terminal, Node)
                     une partie par joueur, en mémoire
                              │  /qg : outils MCP, code d'appairage
                              ▼
                     backend /api/mcp ◀──WebSocket /api/link──▶ la partie ouverte dans un navigateur
```

- **Le même jeu, pas une copie.** Le serveur importe le code du site (`game/`, `mira/`, `view/`, `scene/controlLayout`) et le fait tourner comme le navigateur. On retrouve donc la même mission (graine 2019), la même visite guidée de MIRA, les mêmes crises et les mêmes textes d'écrans. Quand l'équipe change le jeu, le terminal suit au build suivant.
- **Le routage** ([`templates/default.conf.template`](../frontend/templates/default.conf.template)) : nginx envoie au terminal les requêtes qui n'acceptent pas `text/html` et qui ne visent pas un fichier du site.
- **Une partie par joueur**, reconnue par son adresse IP (premier `X-Forwarded-For`). Le temps de jeu avance entre deux commandes. Une partie laissée 30 minutes sans commande est oubliée.
- **Les réponses** sont en `text/plain; charset=utf-8`, en moins de 10 s. `?color=0` enlève les couleurs.
- **La liaison avec le site** (`/qg`) passe par la liaison QG du backend, celle des clients MCP. Le site affiche un code, le terminal s'y lie, puis il lit la partie du site et lui propose des ordres. Stéphane les accepte (O) ou les refuse (N) dans le navigateur.

## Toutes les commandes

`URL` vaut `https://kurkkumopo.info`. Chaque page se termine par une ligne **À FAIRE** qui donne la commande suivante à taper : on peut jouer toute la partie en la suivant. `curl URL/aide` rappelle toutes les commandes.

### Lire

| Commande | Ce qu'on voit |
|---|---|
| `curl URL` | L'accueil (nom, propos, commandes), puis le poste : tout le mur d'écrans |
| `curl URL/checklist` | Les objectifs du raid et l'étape du jour |
| `curl URL/cockpit` | Stéphane : hydratation, température, vigilance |
| `curl URL/alertes` | Les crises en cours et leurs options |
| `curl URL/machines` | Les robots et les drones |
| `curl URL/energie` | Le bilan électrique du camp |
| `curl URL/minitel` | La conversation avec MIRA |
| `curl URL/drone` | La caméra choisie (mât, drone 1, drone 2), avec la télémétrie |
| `curl URL/carte` | La carte du camp ou du territoire |
| `curl URL/pupitre` | Les commandes du camp, leur état et ce que fait chacune |
| `curl URL/aide` | Toutes les commandes |
| `curl URL/drone/live` | Le flux du drone en direct pendant 6 s |

### Agir sur sa partie

| Commande | Effet |
|---|---|
| `curl -d commande=eco URL/pupitre` | Actionner une commande du pupitre : `eco`, `abri`, `groupe`, `reparer`, `mule`, `eclaireur`, `drone1`, `drone2` |
| `curl -d choix=1 URL/alertes` | Choisir l'option 1, 2 ou 3 de la crise en cours |
| `curl -d "msg=etat" URL/minitel` | Écrire à MIRA sur le Minitel |
| `curl -d camera=2 URL/drone` | Caméra 1 (mât), 2 (drone 1) ou 3 (drone 2) |
| `curl -d vision URL/drone` | Passer en vision jour, nuit ou infrarouge |
| `curl -d pilote=p URL/drone` | Pilote automatique : `p` photo, `c` MIRA prend les photos du canyon, `g` aller à une zone, `f` suivre une machine, `x` stop, puis un chiffre dans la liste ouverte par `g` ou `f` |
| `curl -d manche=avant URL/drone` | Piloter à la main pendant 1 s : `avant`, `arriere`, `gauche`, `droite`, `monter`, `descendre`, `virer_gauche`, `virer_droite` |
| `curl -d touche=t URL/carte` | Carte : `t` change d'échelle, `1` à `9` choisit un site, `entree` y envoie la mule |
| `curl URL/passer` | Passer la visite guidée |
| `curl URL/menu` | Pause. Puis `curl -d choix=1 URL/menu` pour reprendre (2 passer la visite, 3 recommencer le jour, 4 recommencer le raid) |
| `curl -d suite URL/nuit` | Le soir, passer le bilan puis la nuit |
| `curl -d choix=1 URL/fin` | En fin de partie, choisir dans la liste affichée |

Pendant la visite guidée, MIRA refuse les ordres qui ne sont pas l'étape en cours (« Pas maintenant : suis la visite de MIRA »), comme sur le site.

### Piloter la partie du site (`/qg`)

1. Ouvrir https://kurkkumopo.info dans un navigateur et lancer la partie.
2. `Échap` : le menu affiche « Liaison QG : code XXXXXX ». On peut aussi taper `code` sur le Minitel du site.
3. Dans le terminal :

| Commande | Effet |
|---|---|
| `curl -d code=XXXXXX URL/qg` | Lier le terminal à cette partie. On voit alors le jour, l'heure, l'objectif, les ressources, l'état de Stéphane et du camp, les robots et les crises de la partie du site |
| `curl URL/qg` | Relire la partie du site, en direct |
| `curl -d ordre=demarrer_groupe URL/qg` | Proposer un ordre : `replier_panneaux`, `deplier_panneaux`, `freiner_eoliennes`, `liberer_eoliennes`, `demarrer_groupe`, `arreter_groupe` |
| `curl -d "ordre=deployer&machine=mule" URL/qg` | Proposer `deployer`, `rappeler` ou `reparer` pour `mule`, `scout`, `drone1` ou `drone2` |
| `curl -d "ordre=choisir&crise=3&option=0" URL/qg` | Proposer une option (0 à 2) d'une crise, par son numéro affiché |
| `curl -d delier URL/qg` | Délier le terminal |

L'ordre apparaît sur le site, comme un ordre du QG : Stéphane l'accepte avec `O` ou le refuse avec `N`. Son effet se lit ensuite sur le site et dans `curl URL/qg`. Les ordres ne passent que si la liaison satellite marche : l'antenne doit être allumée et il ne doit pas y avoir de tempête. Sinon, le terminal affiche le refus du jeu.

## Pour le jury : les quatre paliers

| Palier | Commande |
|---|---|
| Accueil | `curl -sL --max-time 10 https://kurkkumopo.info` |
| Parcours | `curl -sL https://kurkkumopo.info/checklist`, `/carte`, `/drone`, `/pupitre`… |
| Interaction, côté terminal | `curl -sL https://kurkkumopo.info/passer`, puis `curl -sL -d commande=eco https://kurkkumopo.info/pupitre` : le voyant ÉCO s'allume, l'énergie suit |
| Interaction, côté web | Code du site (`Échap`), puis `curl -sL -d code=XXXXXX https://kurkkumopo.info/qg` et `curl -sL -d ordre=demarrer_groupe https://kurkkumopo.info/qg` : l'ordre apparaît dans le navigateur |
| Panache | `curl -sL https://kurkkumopo.info/drone/live`, et les couleurs de chaque page |

## Le site et le terminal, fonction par fonction

| Sur le site | Dans le terminal |
|---|---|
| Le mur d'écrans du cockpit | `curl URL` (le poste) et chaque écran par son chemin |
| Le pupitre (clic sur un levier) | `curl -d commande=… URL/pupitre` |
| Les crises (1, 2, 3) | `curl -d choix=… URL/alertes` |
| Le Minitel de MIRA | `curl -d msg=… URL/minitel` |
| Les caméras (1-3) et la vision (V) | `curl -d camera=… URL/drone`, `curl -d vision URL/drone` |
| Le pilote automatique (P, C, G, F, X, chiffres) | `curl -d pilote=… URL/drone` |
| Le pilotage à la main (ZQSD, Espace, Maj, souris) | `curl -d manche=… URL/drone`, par pas d'une seconde |
| La carte (T, chiffres, Entrée) | `curl -d touche=… URL/carte` |
| La visite guidée, et « Passer la visite » dans le menu | Le même guide, et `curl URL/passer` |
| Le menu de pause (Échap) | `curl URL/menu`, `curl -d choix=… URL/menu` |
| Le bilan du soir | `curl -d suite URL/nuit` |
| L'écran de fin | `curl -d choix=… URL/fin` |
| La liaison QG (code d'appairage) | `curl URL/qg` |

Ce que le terminal ne reprend pas :
- **le son** (`M`) ;
- **les réponses libres de MIRA par l'IA** : sans le backend, le Minitel du terminal répond avec les réponses écrites du jeu, comme le site quand l'IA ne répond pas ;
- **les propositions de MIRA à accepter avec O ou N** : elles viennent de l'IA. Dans le terminal, on donne les ordres soi-même au pupitre.

## Lancer en local

```sh
cd frontend
npm run terminal                                     # http://localhost:3000, sans liaison QG
BACKEND_URL=http://localhost:8080 npm run terminal   # avec la liaison QG d'un backend local
curl -sL localhost:3000
```

Avec Docker, `docker compose --profile backend --profile web up -d --build` lance le site et le terminal sur http://localhost:8081, reliés au backend.

## Le code

| Fichier | Rôle |
|---|---|
| [`serve.ts`](../frontend/src/terminal/serve.ts) | Point d'entrée : port (`PORT`), adresse du backend (`BACKEND_URL`) |
| [`server.ts`](../frontend/src/terminal/server.ts) | Serveur HTTP : lit la requête, trouve la partie du joueur, répond en texte |
| [`sessions.ts`](../frontend/src/terminal/sessions.ts) | Une partie par joueur, le temps qui passe, l'oubli après 30 min |
| [`routes.ts`](../frontend/src/terminal/routes.ts) | Chaque chemin et chaque action (`-d`) |
| [`game.ts`](../frontend/src/terminal/game.ts) | La partie : le même déroulé que `main.ts` et `viewer.ts` |
| [`pages.ts`](../frontend/src/terminal/pages.ts) | Le poste, chaque écran, le bas de page et la ligne À FAIRE |
| [`home.ts`](../frontend/src/terminal/home.ts) | L'accueil et `/aide` |
| [`guide.ts`](../frontend/src/terminal/guide.ts) | Le conseil de MIRA traduit en commande curl |
| [`qg.ts`](../frontend/src/terminal/qg.ts), [`headquarters.ts`](../frontend/src/terminal/headquarters.ts) | `/qg` : la liaison avec la partie du site, par `/api/mcp` |
| [`live.ts`](../frontend/src/terminal/live.ts) | `/drone/live` |
| [`canvas.ts`](../frontend/src/terminal/canvas.ts), [`monitor.ts`](../frontend/src/terminal/monitor.ts), [`wall.ts`](../frontend/src/terminal/wall.ts), [`visor.ts`](../frontend/src/terminal/visor.ts), [`map.ts`](../frontend/src/terminal/map.ts), [`ground.ts`](../frontend/src/terminal/ground.ts), [`drone.ts`](../frontend/src/terminal/drone.ts), [`feed.ts`](../frontend/src/terminal/feed.ts), [`minitel.ts`](../frontend/src/terminal/minitel.ts), [`switchboard.ts`](../frontend/src/terminal/switchboard.ts) | Le dessin en caractères : grille, cadres, mur, carte, vue du drone, Minitel, pupitre |

Tests : `npm test` dans `frontend/`. Le dossier est couvert à 100 %.
