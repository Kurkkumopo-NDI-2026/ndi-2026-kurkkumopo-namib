# Modèles 3D

Nuit de l'Info 2026, équipe Kurkkumopo.

Les modèles du cockpit de MIRAGE et du camp du Namib. Certains sont faits par d'autres (voir
[credits.md](credits.md)) : les télévisions du mur d'écrans, le Minitel du bureau, les rochers scannés et l'arbre
mort du désert.

- `assets/blender/*.blend` : les sources Blender, un fichier par groupe (`characters`, `camp`, `nature`, `cockpit`).
- `frontend/public/models/*.glb` : les modèles exportés, chargés par la vue dans `frontend/src`.

## Sommaire

- [Conventions](#conventions)
- [Les noms dont dépend le code](#les-noms-dont-dépend-le-code)
- [Exporter un modèle](#exporter-un-modèle)
- [La télévision cathodique et le Minitel](#la-télévision-cathodique-et-le-minitel)
- [Rochers et arbre mort](#rochers-et-arbre-mort)
- [Robots et équipement du camp](#robots-et-équipement-du-camp)
- [Voir le résultat](#voir-le-résultat)

## Conventions

- Les unités sont des mètres. Un modèle repose sur le sol, à son origine.
- L'avant d'un modèle pointe vers -Y dans Blender, soit +Z dans three.js.
- Nos modèles du cockpit : ombrage plat et matériaux de couleur unie seulement, sans texture ni image.
- Les modèles faits par d'autres gardent leurs textures, de 1024 px au plus, stockées en WebP (`EXT_texture_webp`).
  Ni Draco ni KTX2 : ils demandent des fichiers de décodage en plus.
- Les modèles d'extérieur sont vus depuis un drone à 30 m, sur un flux de 768 par 576 : de quelques centaines à
  quelques milliers de triangles, textures de 512 px au plus (256 px pour les petits accessoires).
- Chaque modèle est un objet vide racine avec un maillage de corps fusionné, plus un objet séparé par pièce mobile.
- Aucune animation n'est cuite : la vue anime les pièces dans le code.

## Les noms dont dépend le code

| Modèle | Nœud | Utilisé pour |
|---|---|---|
| `cockpit` | `Mount_Drone`, `Mount_Checklist`, `Mount_Metrics`, `Mount_Alerts`, `Mount_Aux_1`, `Mount_Aux_2` | Objets vides du mur de télévisions : la vue pose une télévision sur chacun, à son origine. `SCREEN_DEVICES` dans `frontend/src/scene/cockpit.ts` dit lequel des trois modèles de télévision va où. |
| `cockpit` | `Mount_Minitel` | Objet vide du bureau où la vue pose le `minitel`. |
| `cockpit` | `Seat_Camera` | Position de la tête du joueur assis. |
| `crt-tv`, `television-01`, `television-02`, `minitel` | `Screen` | Vitre du tube, avec des UV de 0 à 1, qui reçoit une image en direct. La vue la renomme d'après son support : `Mount_Drone` donne `Screen_Drone`. |
| `wind-turbine` | `Rotor` | Tourne autour de son axe avec le vent, s'arrête quand l'éolienne est freinée, penche quand elle est cassée. |
| `antenna` | `Dish` | Balaie autour du mât. |
| `weather-mast` | `Anemometer` | Tourne. |
| `scout-ch2019` | `Sensor` | Tourne en haut du mât. |
| `mule-qrx16` | `Wheel_1` à `Wheel_6` | Roues, qui tournent autour de X quand la mule roule. |
| `drone` | `Prop_1` à `Prop_4` | Hélices, qui tournent pendant le vol du drone. |
| `helipad` | `Windsock` | Pas encore animée. |
| `solar-array` | `Panels` | Les trois panneaux, articulés le long de X à 0,8 m : ils se replient sur ordre, et brillent de sable après une tempête. |
| `viper` | `Head` | Pas encore animée. La vipère n'apparaît près du camp que lorsqu'un serpent rôde. |

La télévision est chargée une fois et partagée : les six copies réutilisent sa géométrie et ses textures.
Renommer l'un des nœuds utilisés par la vue la casse : `frontend/src/scene/cockpit.ts` et
`frontend/src/scene/outdoor.ts` les cherchent par leur nom.

## Exporter un modèle

1. Ouvrir le `.blend` du groupe et sélectionner l'objet vide racine du modèle avec tous ses enfants.
2. Placer la racine à l'origine du monde pour l'export.
3. Fichier > Exporter > glTF 2.0, format glTF Binary, avec « Selected Objects », « Apply Modifiers » et « +Y Up »
   cochés, animations désactivées.
4. Enregistrer sous `frontend/public/models/<modèle>.glb`, le nom listé dans `frontend/src/scene/assets.ts`.

Un nouveau modèle doit aussi être ajouté à `MODEL_NAMES`, et à `CAMP_LAYOUT` s'il est à l'extérieur.

## La télévision cathodique et le Minitel

Ils viennent de téléchargements Sketchfab (voir [credits.md](credits.md)), qui ne sont pas gardés dans le dépôt :
30,7 Mo pour la télévision et 10,5 Mo pour le Minitel. Ils ont été préparés dans Blender, puis exportés comme
ci-dessus avec le format d'image réglé sur WebP (qualité 80) :

1. Importer le glTF et appliquer les transformations des nœuds racines Sketchfab aux maillages, puis supprimer les
   objets vides.
2. Télévision : garder la première carte UV, retirer la carte spéculaire, réduire les textures à 1024 px. Minitel :
   supprimer le cordon d'alimentation et sa prise, réduire les touches au quart (modificateur Decimate, ratio 0,25),
   donner aux touches leur matériau commun, tout joindre en un seul maillage, réduire les textures de 2048 px à
   1024 px et celles de 1024 px à 512 px.
3. Tourner l'avant vers -Y, placer l'origine au centre de l'emprise au sol. La télévision est agrandie de 1,8 : un
   poste de 28 pouces de 0,71 m sur 0,60 m. Le Minitel est mis à 0,27 m de haut.
4. Ajouter l'objet `Screen`, enfant de la racine : une grille tournée vers -Y avec des UV de 0 à 1, à 2 ou 3 mm
   devant la vitre. Sur la télévision, c'est une grille de 16 sur 12 cellules qui suit la courbe du tube, ses coins
   un peu rentrés pour rester dans le cadre. Sur le Minitel, c'est un quadrilatère plat de 0,208 m sur 0,151 m.
5. Exporter vers `crt-tv.glb` et `minitel.glb` : 0,15 Mo et 0,53 Mo.

`television-01` et `television-02` viennent de Poly Haven (CC0, glTF avec des textures de 1024 px). Elles sont déjà
tournées vers -Y avec leur origine au sol, il ne faut donc que trois étapes :

1. Les mettre à l'échelle pour remplir une case du mur, 0,71 m de large et 0,60 m de haut : 1,18 pour Television 01,
   1,46 pour Television 02. Les reculer pour que leur façade soit là où se trouve celle de `crt-tv`.
2. Ajouter l'objet `Screen` comme ci-dessus, 16 sur 12 cellules qui suivent la vitre, à 3 mm devant elle.
3. Exporter avec le format d'image réglé sur WebP (qualité 75) : 0,27 Mo et 0,20 Mo.

## Rochers et arbre mort

Les trois rochers sont des scans [Poly Haven](https://polyhaven.com) de blocs du Namaqualand (CC0), pris en glTF avec
des textures 1k. Chacun est préparé de la même façon dans Blender :

1. Importer le glTF, appliquer les transformations, mettre le rocher à la taille de celui qu'il remplace (2,6 m,
   1,9 m, 3,2 m sur son plus grand côté).
2. Le réduire (modificateur Decimate, collapse) à 600 à 800 triangles.
3. Multiplier la carte de couleur par le canal d'occlusion de la carte ARM, puis retirer la carte ARM : le rocher
   reste entièrement rugueux. Réduire la carte de couleur à 512 px et la carte de normales à 256 px.
4. Centrer l'emprise sur l'origine et enfoncer le rocher de 6 % de sa hauteur, pour qu'il repose dans le sable.
5. Exporter comme ci-dessus avec le format d'image réglé sur WebP (qualité 78).

`dead-acacia` est désormais un kokerboom mort, l'arbre du Namib : le scan Poly Haven `dead_quiver_trunk`, agrandi de
1,15 et réduit à 500 triangles, couronné de nos propres branches fourchues (cylindres effilés qui se divisent en deux
trois fois), dont la couleur est cuite dans une texture de 128 px. Le fichier garde son ancien nom pour que le code
ne change pas.

## Robots et équipement du camp

Les robots (`mule-qrx16`, `scout-ch2019`, `drone`) et l'équipement du camp (`tent-lab`, `solar-array`,
`wind-turbine`, `antenna`, `weather-mast`, `water-tank`, `battery`, `helipad`) sont les nôtres, construits dans
Blender par un script Python :

1. Des formes aux arêtes biseautées (boîtes, cylindres, profils de révolution pour les pneus et les jantes, tubes
   pour les châssis et les bras), lissées selon l'angle (40 degrés).
2. Un matériau procédural par surface (peinture, caoutchouc, acier, verre, feux) : couleur de base avec du bruit,
   saleté dans les creux (occlusion ambiante), poussière de sable sur les faces tournées vers le haut, et du relief
   pour les sculptures des pneus et les lignes des panneaux.
3. Tous les maillages d'un modèle dépliés ensemble (Smart UV Project) et cuits avec Cycles dans une carte de couleur
   et une carte de normales : 512 px pour la mule, le laboratoire de terrain, le champ solaire et l'héliport, 256 px
   pour les autres. Seuls les modèles avec des sculptures, des lignes de panneaux ou un aspect mat ont une carte de
   normales. Les matériaux ne gardent ensuite que ces cartes, avec leur rugosité et leur aspect métallique en valeurs
   fixes, et une émission pour les feux. L'aspect métallique reste à 0,35 au plus : le flux du drone n'a pas de carte
   d'environnement, et une surface entièrement métallique serait rendue presque noire.
4. Certains portent des accessoires Poly Haven (CC0, voir [credits.md](credits.md)), réduits et joints à leur corps
   avec leurs propres cartes de couleur de 256 px et de normales de 128 px, sans leur carte ARM : des jerricans et
   une caisse sur la mule, des caisses et un fût près du laboratoire de terrain, des jerricans près de la citerne,
   un groupe électrogène près des batteries.
5. Exporter comme ci-dessus, WebP qualité 78.

L'héliport a trois plots de recharge reliés à un chargeur, où les drones se posent pour se recharger. Les pièces
mobiles (roues, hélices, tête du capteur, rotor, parabole, anémomètre, manche à air) gardent leur pivot là où les
anciens modèles l'avaient, pour que la vue et ses tests ne changent pas.

`viper` (une vipère de Peringuey, son corps balayé le long d'une courbe en S, des taches sombres tirées d'un motif de
Voronoi) est construite de la même façon, avec une carte de couleur de 256 px et sans carte de normales.

## Voir le résultat

```sh
cd frontend
npm install
npm run dev
```

Cliquer sur la vue pour prendre le pointeur et tourner la tête, appuyer sur Échap pour le relâcher.
