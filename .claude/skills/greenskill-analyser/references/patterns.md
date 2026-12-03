# Catalogue d'anti-patterns (TypeScript / Node / navigateur)

Chaque section : une commande `grep` de pré-filtrage (à lancer sur la portée, `node_modules` et `dist` exclus), puis les patterns.
Un résultat de grep est un **candidat**, pas une preuve : vérifier qu'il est dans une boucle et dans du code chaud.

`G='grep -rnE --include=*.ts --include=*.tsx --include=*.js --include=*.mjs --exclude-dir=node_modules --exclude-dir=dist'`

## CPU

`$G '\b(for|while)\b|\.(forEach|map|filter|reduce)\(' <portée>` puis lire le corps des boucles.

| Pattern | Pourquoi ça coûte | Correctif |
|---|---|---|
| `arr.find/includes/indexOf/some` dans une boucle sur un autre tableau | O(n×m) | construire une `Map`/`Set` une fois, O(n+m) |
| `new RegExp(...)` ou littéral regex avec `g` recréé dans une boucle | recompilation | regex en constante de module |
| `JSON.parse(JSON.stringify(x))` pour copier | sérialisation complète | `structuredClone(x)` ou copie ciblée |
| `.filter(...).map(...).filter(...)` sur gros tableau chaud | N tableaux intermédiaires | une seule boucle / `reduce` |
| `arr.sort()` répété dans une boucle | O(n log n) à chaque tour | trier une fois, ou structure triée |
| calcul pur recalculé à chaque requête avec mêmes entrées | travail redondant | mémoïser (Map bornée) |
| `str += ...` dans une boucle sur beaucoup d'éléments | copies répétées | `parts.push()` puis `join("")` |

## Mémoire

`$G 'readFileSync|readFile\(|setInterval|addEventListener|new Array\(|\.concat\(' <portée>`

| Pattern | Pourquoi ça coûte | Correctif |
|---|---|---|
| lire un gros fichier en entier (`readFile`) pour le parcourir | pic mémoire = taille fichier | `createReadStream` + `readline` |
| cache `Map`/objet global qui ne fait que grossir | fuite | taille max / TTL |
| `setInterval` / `addEventListener` sans nettoyage | fuite + CPU en arrière-plan | `clearInterval` / `removeEventListener` / `AbortController` |
| `[...a, x]` ou `concat` dans une boucle | copie à chaque tour, GC | `push` |
| `(garbage collector)` haut dans le profil | allocations en boucle chaude | hisser les allocations hors de la boucle |

## I/O et réseau (à chercher même hors profil CPU)

`$G 'await .*(fetch|query|find|get|request)\(|Sync\(' <portée>` et repérer ceux dans une boucle.

| Pattern | Pourquoi ça coûte | Correctif |
|---|---|---|
| `await fetch/db` dans un `for` | N allers-retours séquentiels | requête groupée (`IN (...)`, endpoint batch), sinon `Promise.all` borné |
| N+1 ORM (1 requête liste + 1 par élément) | N requêtes | jointure / `include` / chargement groupé |
| `*Sync` (fs, crypto) dans un handler HTTP | bloque la boucle d'événements | version async, ou au démarrage |
| même ressource relue à chaque requête (config, fichier, réponse API stable) | I/O redondante | lire une fois / cache avec TTL |
| `SELECT *` / payload API complet alors qu'on lit 2 champs | octets transférés | sélectionner les champs, paginer |
| réponses HTTP sans compression ni `Cache-Control`/ETag | réseau | middleware `compress`, en-têtes de cache (Hono : `hono/compress`, `hono/etag`) |
| polling serré (`setInterval` + fetch) | requêtes inutiles | SSE/WebSocket, ou backoff |
| logs verbeux (`console.log` d'objets) sur chemin chaud | I/O + sérialisation | logger à niveau, rien en chaud |

## Front (navigateur)

`grep -rnE '<img|import .* from|setInterval|requestAnimationFrame|querySelector' frontend/src frontend/index.html`

| Pattern | Pourquoi ça coûte | Correctif |
|---|---|---|
| `<img>` sans `loading="lazy"`, sans dimensions, en PNG/JPEG lourd | octets + reflow | `loading="lazy"`, `width/height`, WebP/AVIF |
| import d'une lib entière pour une fonction | taille du bundle | import ciblé ou API native |
| lecture puis écriture du DOM en alternance dans une boucle | layout thrashing | lire tout, puis écrire tout |
| `querySelector` répété dans une boucle/animation | recherche DOM | référence gardée en variable |
| animation JS continue même onglet caché | CPU/GPU | `requestAnimationFrame`, stop sur `visibilitychange` |
| polices web multiples / non sous-ensemblées | octets | police système ou `woff2` subset |

Mesure front : taille du build (`du -sh frontend/dist`, `ls -l frontend/dist/assets`) avant/après.

## Infra / build

| Pattern | Pourquoi ça coûte | Correctif |
|---|---|---|
| image Docker complète (`node:XX`) | octets stockés/transférés à chaque déploiement | `node:XX-alpine` ou distroless, multi-stage |
| `devDependencies` dans l'image finale | taille | `npm ci --omit=dev` dans l'étage final |
| CI qui réinstalle tout à chaque job | CPU CI | cache npm (`actions/setup-node` `cache: npm`) |

Mesure : `docker image ls` (taille) avant/après.
