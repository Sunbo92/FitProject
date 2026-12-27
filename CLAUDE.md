# Conventions

- Dépôt public : uniquement du code. Aucune donnée personnelle, y compris dans les exemples, tests et messages de commit.
- Interface en français (tutoiement), unités kg et cm, gabarit iPhone, utilisable d'une main.
- Trois couches : `src/data` (référence, JSON), `src/engines` (fonctions pures, testées sans interface), `src/screens` et `src/components`.
- Données utilisateur dans Dexie (`src/db`) ; un changement d'index ajoute une `version()`, sans modifier les précédentes.
- Ambiance jeu de rôle originale (jamais l'identité d'un jeu existant) : briques dans `src/components/game.tsx`.
- Direction artistique : une ascension en montagne au crépuscule (`src/components/Summit.tsx`), couleurs et formes en variables dans `src/styles.css`. Corail = agir (un seul bouton principal par écran), or = gagné, menthe = fait. Titres et chiffres en Barlow Condensed, embarquée dans `src/assets`.
- Pendant une séance, toute action utile tient dans `.dock`, en bas, sous le pouce.
- XP, niveau et succès se calculent depuis les séances, mesures et quêtes (`src/engines/game.ts`) : ne jamais les stocker. `xpLog` reste vide.
- La sauvegarde (export/import) doit inclure toutes les tables Dexie, dont `quests` et `achievements`. Une `version()` qui convertit des données doit aussi convertir les fichiers importés plus anciens (`src/db/backup.ts`).
- Charges de départ et crans des machines : table `loads` (`src/engines/loads.ts`). La séance de calibrage n'est pas une séance enregistrée ; on n'y teste jamais un vrai maximum.
- Les chronos se calculent depuis l'heure de départ (iOS met la page en veille).
- iOS garde l'app ouverte plusieurs jours : le jour courant se suit dans `App` (`useToday`) ; un `useLiveQuery` qui dépend de la date la met dans ses dépendances.
- Le poids actuel vient de `latestWeight` (`src/db/tracking.ts`), jamais directement de `profile.weightKg`.
- Tout fonctionne hors ligne : pas de ressource distante.
- Avant de livrer : `npm test && npm run build && npm run e2e`.
