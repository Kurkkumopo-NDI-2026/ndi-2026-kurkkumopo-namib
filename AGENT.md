# AGENT.md — règles pour tout agent IA (et humain) sur ce repo

Projet Nuit de l'Info 2026, équipe Kurkkumopo. Défi suivi : **« Développez façon TPS »** (Toyota).
On est noté sur la *façon* de produire : Quality Gate SonarCloud, couverture, sécurité, régularité des commits.
Référence : https://github.com/Haingue/nuitdelinfo2026

## Commits

- **Jamais de `Co-authored-by:`**, ni de trailer ou mention d'IA (« Generated with… », emoji robot, etc.). L'auteur est l'humain qui commit.
- Conventional Commits : `feat:`, `fix:`, `test:`, `refactor:`, `chore:`, `docs:`, `ci:`. Sujet ≤ 72 caractères, impératif, en anglais ou français mais cohérent.
- Petits commits fréquents, un sujet par commit. Le scoring récompense la régularité sur la nuit (Heijunka) : pas de gros commit final.
- Chaque commit doit garder la CI verte : tests qui passent, pas de nouveau code smell ni de hotspot sécurité.
- Ne pas commit / push sans qu'un humain l'ait demandé.

## Fichiers intouchables

- **Le workflow Toyota dans `.github/workflows/`** (fichier d'appel de 3 lignes généré à l'inscription) : ne jamais le modifier, le renommer ni le reformater. Toute modification = disqualification.
- Pas de `sonar.exclusions`, `sonar.coverage.exclusions` ni autre exclusion SonarCloud : le scan doit couvrir tout le code.
- Pas de secret dans le code (`SONAR_TOKEN` vit dans les secrets GitHub). Pas de `.env` commité.

## Qualité (ce qui rapporte des points)

- Quality Gate SonarCloud **vert** en permanence sur `main`. S'il passe rouge : le corriger dans le commit suivant, avant toute autre chose (Jidoka).
- Couverture ≥ 60 % : tout code ajouté arrive avec ses tests dans le même commit.
- Maintenabilité et sécurité notées A : pas de code mort, pas de duplication, pas de fonction géante, pas de `console.log`/`print` de debug, pas de TODO laissé traîner.
- Dépendances : zéro vulnérabilité critique/haute. Ajouter une dépendance seulement si nécessaire, version récente, lockfile commité.
- Le dernier scan ne doit jamais régresser par rapport au précédent.

## Code

- Faire le plus simple qui marche. Pas d'abstraction « pour plus tard ».
- Lire le code existant avant d'écrire, suivre ses conventions.
- Lancer les tests en local avant de proposer un commit.
- Valider les entrées utilisateur, ne jamais logger de données sensibles.
