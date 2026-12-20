# Audit de la télémétrie

Fichier : `src/state/telemetry.ts`. **Toutes les séries sont simulées.** Aucune station n’est réelle.

## 1. Génération

| Élément | Implémentation | Constat |
|---|---|---|
| Débit de référence | `stationBaseDischarge` = max(0,4 ; Q_base · (A_station/A)^0,9) | Mise à l’échelle par surface drainée ; plausible |
| Variation | `simulatedDischarge` : base · (1 + amplitude · sin(2π (h − 11 − déphasage)/24) ± 2 %) | Cycle diurne de fonte : amplitude 0,32 (tête), 0,16 (affluent), 0,08 (exutoire) ; déphasage 1, 3 et 5 h vers l’aval |
| Hauteur | `ratingStage` = 0,32 q^0,42 + 0,4 ou 0,15 | Courbe de tarage fictive, monotone |
| Vitesse | Q / (B · h) | Cohérente en unités (m/s) |
| Température | Gradient de −5,5 °C/km + cycle diurne | Ordre de grandeur plausible |
| Équivalent en eau de la neige | Fonction de l’altitude | Indicatif |
| Pas de temps | 15 min ; historique de 96 points (24 h) | — |

## 2. Saisonnalité et relation pluie–débit

- **Pas de saisonnalité.** Le même cycle diurne de fonte s’applique toute l’année, y compris en décembre. C’est irréaliste pour un régime nival, mais acceptable pour une démonstration explicitement signalée.
- **Pas de relation pluie–débit.** La télémétrie n’est pas reliée à la pluie de projet ni à l’hydrogramme de crue. Les deux modules sont indépendants. Ce n’est pas une incohérence de calcul, mais l’utilisateur ne doit pas y chercher une réponse à la crue simulée.
- **Statuts.** Le nivomètre passe en « vigilance » (seuil 1,22 × base) **par le seul effet du cycle diurne** (maximum 1,34 × base). La barre supérieure affiche donc souvent « 1 en vigilance ». C’est un artefact de la simulation : il est signalé par l’infobulle « télémétrie simulée », mais il n’a aucune portée.

## 3. Défauts corrigés en V4

| Défaut | Avant | Après |
|---|---|---|
| Valeurs dépendantes de l’instant de chargement | Le bruit était une suite pseudo-aléatoire tirée dans l’ordre. Une même heure recevait donc une valeur différente selon le moment de l’ouverture de la page | Bruit fonction de (bassin, station, horodatage) : une heure donnée a toujours la même valeur |
| Trous et horodatages faux | Après une mise en veille, un seul point était ajouté, daté `dernier + 15 min` mais calculé à l’instant présent | `advanceTelemetry` calcule chaque pas manqué à son propre horodatage. Test : après 5 h, la série est identique à un calcul direct |
| Présentation « temps réel » | « Télémétrie temps réel », « Station nivo-météo SNOTEL », identifiants USGS | « Stations fictives · télémétrie simulée », « Nivomètre (simulé) », badge « Simulation » |
| Export CSV | Pas de mention de nature | Colonne `nature = simulee` sur chaque ligne ; fichier `…-telemetrie-simulee.csv` |
| Rapport | — | « Valeurs SIMULÉES » sous le tableau des stations ; statut « synthétique » dans la section 07 |

Le simulateur a été **conservé**, comme le demande le cahier des charges.

## 4. Limites restantes

- `getHours()` utilise le fuseau du navigateur. Le cycle suit donc l’heure locale de l’utilisateur, et non celle d’un bassin (qui n’est pas géolocalisé). Les tests sont lancés avec `TZ=UTC`.
- Les seuils de statut (1,22 / 1,25 / 2,2) sont arbitraires.
- Aucune ingestion de séries réelles n’est possible. Une connexion à des sources ouvertes (Hub’Eau, USGS NWIS) est un sujet de V5.

## 5. Tests

`data.test.ts`, bloc « Télémétrie simulée » :

- déterminisme ;
- bornes de l’amplitude ;
- 96 points espacés de 15 min ;
- valeurs > 0 ;
- rattrapage des pas manqués.
