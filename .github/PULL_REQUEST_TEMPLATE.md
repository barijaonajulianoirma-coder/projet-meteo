## Objectif

<!-- Décrivez le problème résolu ou la fonctionnalité ajoutée, en une ou deux phrases. -->

## Nature du changement

- [ ] Correction de bug
- [ ] Nouvelle fonctionnalité
- [ ] Refactoring (sans changement de comportement)
- [ ] Documentation
- [ ] Dépendances / CI

## Ce qui change

<!-- Liste des points concrets : routes, composants, schémas, migrations, etc. -->

## Vérifications

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run test:e2e` (si l'interface ou l'API change)
- [ ] `npm run build` (si le build ou la configuration change)
- [ ] `cd dagster_project && pytest` (si le pipeline Dagster change)

## Données et limites

- [ ] Aucun secret, jeton, mot de passe ni fichier `.env` n'est inclus dans cette PR.
- [ ] Aucune donnée météo simulée n'est utilisée hors des tests.
- [ ] Les valeurs absentes restent `null` et ne sont pas remplacées par zéro.
- [ ] Les changements de calcul ou de source de données sont documentés dans le README ou `docs/`.

## Notes pour la revue

<!-- Points d'attention, choix techniques, captures d'écran si pertinent. -->
