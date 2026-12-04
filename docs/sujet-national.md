# MIRAGE et le sujet national

Sujet : « L'assistance numérique d'un explorateur en conditions extrêmes », porté par Stéphane Lévin et le bureau de
la Nuit de l'Info (énoncé `NI2018`).

Ce document relie chaque demande de l'énoncé à ce que fait le jeu, avec l'endroit du code qui le fait. La dernière
section dit ce que nous n'avons pas traité.

## Notre réponse en une phrase

L'énoncé demande une application d'assistance qui laisse l'explorateur concentré sur sa mission quand sa vigilance
baisse. Nous en avons fait un **jeu** : le joueur tient le cockpit numérique de Stéphane pendant son raid de quatre
jours dans le Namib, et **MIRA**, l'assistante de bord, fait à sa place ce qui peut l'être, le prévient de ce qui
compte et lui propose des ordres qu'il valide d'une touche.

Jouer l'assistance plutôt que la décrire montre ce qu'elle vaut : sans elle, le joueur est débordé par les écrans ;
avec elle, il ne lui reste que les décisions.

## La mise en situation, reprise telle quelle

| Dans l'énoncé | Dans le jeu |
|---|---|
| Désert du Namib, +70 °C au sol, air à 47 °C | Météo d'une journée d'été : 47 °C dans l'air et 70 °C sur le sable à 14 h, soleil de 6 h à 19 h 30 (`game/weather.ts`). |
| Un raid de 4 jours depuis la base | Quatre journées jouées, une mission par jour (`RAID_DAYS`, `game/state.ts`). |
| QrX16, la mule 4x4 asservie aux commandes | « Mule QrX16 » : elle part seule vers un site par un itinéraire calculé sur le relief, et revient avec ses relevés et de l'eau (`game/expedition.ts`, `game/itinerary.ts`). |
| CH2019, le robot qui tourne autour du camp et détecte un serpent | « Éclaireur CH2019 » : il patrouille autour du camp ; l'alerte « CH2019 : serpent près du camp » ouvre une décision à trois choix (`game/snake.ts`). |
| L'hélisurface | Zone du camp, d'où décollent les drones (`game/zones.ts`, `game/survey.ts`). |
| Le cockpit numérique | Le poste du joueur : un mur d'écrans, un pupitre et un Minitel. |
| Le risque de coup de chaleur, le départ reporté | La température du corps de Stéphane monte avec la chaleur ; à 40 °C le raid est perdu. La mule refuse de partir quand l'air est trop chaud pour ses moteurs, et MIRA attend que la chaleur retombe pour proposer son départ (`game/survival.ts`, `game/expedition.ts`). |

## Objectif de la Nuit : une assistance qui garde l'explorateur concentré

| Demande | Ce que fait MIRAGE |
|---|---|
| Réaliser automatiquement certaines tâches | MIRA contrôle le paquetage chaque matin, calcule l'itinéraire de la mule, pilote le drone en automatique, et projette ce qu'un ordre changerait d'ici le soir. Le mode économie met en veille d'un geste ce qui ne sert pas. |
| Alertes et informations | Une alerte vide le Minitel, clignote trois secondes, puis donne seule les choix possibles, ce que coûte chacun, le conseil de MIRA et le temps restant. Un son distinct accompagne chaque événement. |
| Ergonomie, simplicité d'usage | Une question à la fois sur le Minitel, réponse en une touche (`O`, `N`, `1`, `2`, `3`). Une visite guidée verrouille le poste sur le geste à apprendre. L'écran CHECK-LIST donne en permanence l'objectif du jour, ses étapes et le geste à faire. |
| Interopérabilité : santé, habitat, eau, énergie, sécurité, télécommunications, drones, robots | Un seul état de mission relie tous ces domaines : la climatisation consomme l'énergie qui manque aux robots, l'antenne éteinte coupe le QG, la chaleur met les moteurs en surchauffe et fait boire Stéphane. Chaque ordre se lit dans ses conséquences sur les autres (`game/tick.ts`). |
| Application Web, multi-plateforme | Le jeu tourne dans le navigateur. La même partie se joue aussi en texte, par `curl`, sur 80 colonnes (voir [curl-moi.md](curl-moi.md)). |

## Cockpit numérique portable

L'énoncé veut toutes les données de l'environnement, la position, l'itinéraire, la météo et les alertes au même endroit.

| Demande | Écran du cockpit |
|---|---|
| Données de l'environnement et du camp | **MÉTRIQUES** : énergie, eau, production et consommation, état de Stéphane. |
| Position et itinéraire | **CARTE** : le territoire découvert, le camp, les robots, les sites, et le trajet prévu de la mule avec son coût et son risque. Elle se déplace à la souris et se zoome à la molette. |
| Caméra | **DRONE** : le flux du drone, pilotable, avec la prise de photos du canyon. |
| Météo, pour décider | Température de l'air et du sol, vent, soleil. Une tempête de sable est annoncée avant d'arriver, et le vent se lève avant elle. |
| Alertes : tempête, serpent | **ALERTES** : la décision en cours avec le coût complet de chaque choix, et l'historique des décisions prises. |
| Aide à la décision | MIRA conseille un choix, dit pourquoi (`POURQUOI`), et chiffre l'effet d'un ordre avant qu'il soit donné. |

## Check-list, planification, suivi

| Demande | Dans le jeu |
|---|---|
| Vérifier que les tâches de la mission sont faites | Une mission par jour, suivie étape par étape sur l'écran CHECK-LIST : cartographier le canyon, nettoyer les panneaux solaires, rapporter les relevés de la mule, envoyer le rapport au QG. |
| Entretien des matériels : panneaux, éoliennes, robots | Panneaux à replier et à nettoyer, éoliennes à freiner avant les rafales, robots à recharger et à réparer depuis le pupitre. |
| Être sûr d'avoir tout pris avant de quitter le camp | À 6 h, MIRA contrôle le paquetage de sortie : eau, radio, téléphone satellite, balise, connectique. |
| Le matériel est-il en état pour la durée de la sortie ? | Le contrôle donne le niveau de charge ou de remplissage de l'objet en défaut (« Téléphone sat : batterie à 21 % ») et ouvre une décision : réparer avant le départ, ou partir tel quel avec un travail ralenti (`game/kit.ts`). |
| Le plus vite et le plus automatiquement possible | Le contrôle se fait seul ; le joueur n'intervient que si un objet est en défaut. |

## Télé-assistance vie

L'énoncé demande de vérifier la vigilance de l'explorateur automatiquement, sans intervention de sa part, et d'envoyer
ces informations au QG.

- **Mesure sans rien demander.** Un score de vigilance de 0 à 100 est calculé à partir de trois signes
  (`game/vigilance.ts`) : le temps de réaction aux dernières alertes, le temps passé sans donner d'ordre, et le corps
  (hydratation, température).
- **Trois niveaux** : vigilant, fatigué, sans réponse.
- **L'assistance s'adapte.** Quand Stéphane ne répond plus, MIRA lui demande s'il est toujours là, et prend à sa place,
  plus vite, la décision la plus sûre des alertes qu'il laisse passer. Elle le lui dit ensuite.
- **Envoi au QG.** Le bilan (score, niveau, réactions, inactivité, hydratation, température) part au QG par l'antenne.
  Une IA branchée sur la partie le lit avec l'outil `lire_vigilance` et peut proposer un ordre en retour : voir
  [mcp.md](mcp.md). Antenne éteinte ou tempête : le QG n'entend plus rien, comme sur le terrain.

## Ce que nous n'avons pas traité

- **Le format smartphone.** L'énoncé parle d'un tableau de bord de la taille d'un téléphone. Notre cockpit est un poste
  en 3D pensé pour un écran d'ordinateur ; la version terminal est la seule autre forme.
- **Des capteurs réels.** La vigilance est mesurée sur le comportement du joueur dans le jeu, pas avec les capteurs
  d'un téléphone (accéléromètre, GPS, caméra).
- **Des données réelles.** La météo, la position et la physiologie sont simulées par les règles du jeu.
- **Les protocoles médicaux.** Les bilans de santé de l'énoncé se réduisent au suivi de l'hydratation et de la
  température.

## Où regarder dans le code

| Sujet | Fichiers |
|---|---|
| Règles de la mission | `frontend/src/game/` |
| MIRA : conseils, propositions, alertes | `frontend/src/mira/` |
| Écrans du cockpit | `frontend/src/view/`, `frontend/src/scene/` |
| Vigilance et bilan pour le QG | `frontend/src/game/vigilance.ts` |
| Liaison avec une IA du cloud | `backend/src/`, [mcp.md](mcp.md) |
