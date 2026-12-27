# Conventions

- Dépôt public : uniquement du code. Aucune donnée personnelle, y compris dans les exemples, tests et messages de commit.
- Interface en français (tutoiement), unités kg et cm, gabarit iPhone, utilisable d'une main.
- Trois couches : `src/data` (référence, JSON), `src/engines` (fonctions pures, testées sans interface), `src/screens` et `src/components`.
- Données utilisateur dans Dexie (`src/db`) ; un changement d'index ajoute une `version()`, sans modifier les précédentes.
- Les chronos se calculent depuis l'heure de départ (iOS met la page en veille).
- Tout fonctionne hors ligne : pas de ressource distante.
- Avant de livrer : `npm test && npm run build && npm run e2e`.
