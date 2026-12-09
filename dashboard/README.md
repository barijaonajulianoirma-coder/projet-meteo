# Météo Analyse — kit professionnel pour Antigravity

## Statut transparent
Socle de code Streamlit, cahier des charges et prompts de développement. Ce n'est pas une application de production certifiée. Les fichiers Python ont été compilés syntaxiquement lors de la génération ; les tests unitaires du résumé ont été exécutés. L'installation complète, les appels réseau, l'interface, les modèles ETS/ML et le déploiement n'ont pas été exécutés dans cet environnement. Ne pas interpréter le ZIP comme une validation de performances.

## Installation
Python 3.11 ou 3.12 recommandé.

```bash
python -m venv .venv
# Linux / macOS
source .venv/bin/activate
# Windows PowerShell : .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m streamlit run app.py
# Dans un autre terminal, environnement activé :
python -m pytest -q
```

## Dagster (ETL)
```bash
cd ../dagster_project
pip install -e .
dagster dev
```
Les assets `forecast_snapshot` et `archive_snapshot` écrivent des fichiers Parquet dans `../data/`.

## Modules présents dans le socle
- Conditions actuelles et prévisions sept jours Open-Meteo.
- Coordonnées modifiables, rafraîchissement 15 minutes dans une session active, cache, bouton manuel.
- Historique ERA5 sélectionnable, graphiques, couverture, moyenne mobile, CSV et métadonnées.
- OLS mensuel avec indicatrices saisonnières et covariance HAC ; ADF/KPSS exploratoires.
- Benchmark chronologique température : persistance, saisonnier 365 jours, ETS et gradient boosting récursif ; MAE, RMSE, biais ; export des prédictions.

## Limites importantes
Le benchmark exige 800 jours complets. Ses trois origines sont proches de fin de période : étendre à toutes les saisons avant toute conclusion. Il apprend sur les réanalyses disponibles rétrospectivement et ne simule pas leur délai opérationnel. La ligne saisonnière est un retard de 365 jours, pas un alignement calendaire exact des années bissextiles. Aucun modèle interne n'est encore déployé pour produire une vraie prévision future. Pas d'intervalle prédictif calibré ni de comparaison des prévisions fournisseur archivées. Pas de collecte permanente, stockage multiutilisateur, authentification ou file de tâches. Les longues requêtes d'archives ne sont pas encore découpées. Le rafraîchissement Streamlit suppose une session active et peut varier selon navigateur/hébergement.

## Suite dans Antigravity
Ouvrir ce dossier, lire CAHIER_DES_CHARGES.md puis envoyer les prompts du dossier prompts/ dans l'ordre. Antigravity doit d'abord auditer le code, installer les dépendances et exécuter les tests. Les extensions prévues ne doivent pas être présentées comme existantes.

Sources et références méthodologiques : SOURCES.md. Vérifier licences, quotas et attributions avant usage public ou commercial. Aucun service externe payant ni déploiement sans autorisation.
