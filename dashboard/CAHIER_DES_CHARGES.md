# Cahier des charges

## Objectifs et utilisateurs
Un tableau de bord français pour analystes, chercheurs et décideurs : visualiser conditions et prévisions, explorer l'historique, comparer des modèles et produire des analyses reproductibles. Ne pas remplacer les alertes des autorités météorologiques.

## Architecture cible progressive
V1 locale : Streamlit + services Python + statsmodels/scikit-learn. V2 : extraction du domaine vers FastAPI, PostgreSQL pour instantanés et provenance, ordonnanceur et worker pour traitements longs. Garder Streamlit tant qu'un frontend séparé n'est pas nécessaire. Ne pas surarchitecturer la V1.

## Données
Point initial -18.8792, 47.5079. Prévisions et conditions : /v1/forecast ; archives : /v1/archive avec ERA5 pour cohérence longue période. Stocker coordonnées demandées et retournées, fuseau, unités, fetched_at, valid_time, modèle et date d'émission si réellement fournis. Ne jamais assimiler génération de réponse en millisecondes à une heure d'émission. Jours locaux pour agrégations ; UTC pour horodatages techniques. Contrôler lacunes, doublons, alignement et cohérence min <= moyenne <= max ; drapeaux de qualité sans supprimer arbitrairement les extrêmes. Ne pas présenter réanalyse comme vérité terrain instrumentale.

## Tableaux de bord
Situation actuelle, prévisions 7 jours, graphes horaires en extension, calendrier thermique, saisonnalité mensuelle, pluies, couverture et qualité, comparateur de périodes, sources et méthode. Exports reproductibles avec unités, période et provenance. Aucun faux KPI économique.

## Statistiques
Descriptifs, quantiles, dispersion, asymétrie, extrêmes, cumuls complets/incomplets, jours secs/humides (seuil documenté), distributions, corrélations avec limites, anomalies par référence explicite et complète. Une climatologie 1991–2020 demande d'abord de charger cette période : ne pas la déduire de 2000–2020.

## Économétrie et séries temporelles
OLS avec saisonnalité et erreurs HAC ; tendance par décennie pour température. ADF/KPSS, ACF/PACF, diagnostics résiduels, Ljung–Box ; STL robuste si série complète. SARIMA à grille bornée, SARIMAX uniquement avec covariables réellement connues à l'origine. Choisir l'agrégation selon question. Tests multiples, autocorrélation, ruptures et taille d'échantillon à documenter. VAR/Granger et ruptures uniquement en extension avec hypothèses et interprétation non causale. Pas d'évaluation économique sans indicateurs économiques observés et stratégie d'identification.

## Machine learning
Benchmarks naïfs indispensables, ETS, SARIMA puis Ridge, Random Forest et gradient boosting. Lags et variables calendaires disponibles à l'origine ; fenêtres glissantes décalées. Transformations et sélection ajustées dans chaque pli. Température en régression ; pluie en deux étapes (occurrence puis intensité positive), avec cohérence probabiliste et cumuls non négatifs. Réseaux profonds optionnels, jamais exigés sans gain démontré.

## Validation
Origines glissantes couvrant toutes les saisons, horizons 1/3/7 jours, test final temporel intact, tuning borné imbriqué. Respecter délai de disponibilité et origine de chaque variable. Interdire random split. MAE/RMSE/biais par horizon et saison, skill vs baseline. Pour pluie : Brier et calibration occurrence ; MAE/RMSE des cumuls et performance sur jours humides. Éviter MAPE avec zéros. Quantiles : pinball loss, couverture et largeur d'intervalles évaluées hors échantillon ; ne pas confondre IC de coefficient avec intervalle prédictif. Sauvegarder origines, références, sorties et environnement.

## Prévisions fournisseur
Distinguer prévisions courantes, réanalyses et prévisions archivées. Évaluer un horizon donné avec Previous Runs ou Single Runs selon le besoin, pas une série cousue de prévisions récentes. Documenter source de référence, biais de réanalyse et couverture réelle des archives. Le choix d'un gagnant interne ne prouve pas qu'il surpasse Open-Meteo.

## Production et critères de recette
Tests unitaires, contrats API, scénarios réseau, navigateur, accessibilité, sécurité, temps de calcul et performances. Limites de volume, cache, temporisation, tentatives et journalisation. Collecte externe indépendante des sessions pour permanence. Authentification si données/projets privés. Rapport d'audit réel avant déploiement, sauvegardes et restauration testées, versions et modèle sérialisé vérifiés. Pas d'exécution d'artefact non fiable. Acceptation : zéro données fictives en production, valeurs manquantes transparentes, backtests reproductibles, licences vérifiées et coûts approuvés.
