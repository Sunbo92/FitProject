# Conventions

- Dépôt public : uniquement du code. Aucune donnée personnelle, y compris dans les exemples, tests et messages de commit.
- Interface en français (tutoiement), unités kg et cm, gabarit iPhone, utilisable d'une main.
- Trois couches : `src/data` (référence, JSON), `src/engines` (fonctions pures, testées sans interface), `src/screens` et `src/components`.
- Données utilisateur dans Dexie (`src/db`) ; un changement d'index ajoute une `version()`, sans modifier les précédentes.
- Ambiance jeu de rôle originale (jamais l'identité d'un jeu existant) : briques dans `src/components/game.tsx`.
- Direction artistique : manga d'aventure et de pirates, dessins et textes entièrement originaux (jamais un personnage, nom, emblème, police ou image d'une œuvre existante). Décor marin dans `src/components/Voyage.tsx`, mascotte, avis de recherche et coach dans `src/components/Crew.tsx`, icônes dans `src/components/Icon.tsx`.
- Couleurs et formes en variables dans `src/styles.css`. Rouge = agir (un seul bouton principal par écran), or = gagné, vert = fait. `--text`, `--muted`, `--link`, `--gain` et `--warn` changent selon le support (mer ou parchemin) : pas de couleur en dur. Titres et chiffres en Lilita One, embarquée dans `src/assets`.
- `public/icon.svg` reprend le dessin de `PirateBody` : après une retouche, reporter le changement puis lancer `npm run icons`.
- Pendant une séance, toute action utile tient dans `.dock`, en bas, sous le pouce.
- XP, niveau et succès se calculent depuis les séances, mesures et quêtes (`src/engines/game.ts`) : ne jamais les stocker. `xpLog` reste vide.
- La sauvegarde (export/import) doit inclure toutes les tables Dexie, dont `quests` et `achievements`. Une `version()` qui convertit des données doit aussi convertir les fichiers importés plus anciens (`src/db/backup.ts`).
- Charges de départ et crans des machines : table `loads` (`src/engines/loads.ts`). Une ou deux séances de calibrage ouvrent le programme (`plannedSessions.calibration`, `addCalibration`) ; ce ne sont pas des séances enregistrées (`sessions`), on n'y teste jamais un vrai maximum. Pour nommer une séance prévue : `describeSession`.
- Les chronos se calculent depuis l'heure de départ (iOS met la page en veille).
- iOS garde l'app ouverte plusieurs jours : le jour courant se suit dans `App` (`useToday`) ; un `useLiveQuery` qui dépend de la date la met dans ses dépendances.
- Le poids actuel vient de `latestWeight` (`src/db/tracking.ts`), jamais directement de `profile.weightKg`.
- Tout fonctionne hors ligne : pas de ressource distante. Seule exception, `src/claude` : l'analyse d'une photo de repas, à la demande, avec la clé d'API de l'utilisateur. Cette clé reste dans le `localStorage` du téléphone : jamais dans Dexie, la sauvegarde, le dépôt ou un message d'erreur. Une photo pas encore analysée est gardée 30 jours au plus dans une base à part (`src/db/photos.ts`), hors de la sauvegarde ; elle est effacée une fois analysée.
- Repas notés (`mealDays.meals`, `src/engines/foodLog.ts`) : ordres de grandeur ; un déjeuner ou un dîner non noté est signalé, jamais compté comme zéro. Le petit-déjeuner et la collation sont facultatifs : leur absence n'est ni un oubli ni une pénalité.
- Avant de livrer : `npm test && npm run build && npm run e2e`.
