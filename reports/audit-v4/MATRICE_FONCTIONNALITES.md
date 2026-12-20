# Matrice des fonctionnalités — HydroSphere V4

Date de l’audit : 20 décembre 2026. Code audité : branche `main` (fusion 2747d44), puis corrections V4.

Statuts :

- **Opérationnelle** : le calcul est réel, vérifié par des tests ou par un parcours exécuté, et le résultat est affiché correctement.
- **Partielle** : la fonctionnalité marche, mais avec une limite importante.
- **Simulée** : la fonctionnalité marche, mais elle repose sur des données générées et non observées.
- **Non vérifiée** : le code existe, mais rien ne l’a vérifié dans cet audit.
- **Absente** : la fonctionnalité est annoncée ou attendue, mais elle n’existe pas.

Une interface présente ne suffit pas à classer une fonctionnalité « opérationnelle ».

## 1. Terrain et réseau hydrographique

| Fonctionnalité | Implémentation | État | Données | Calcul | Limites | Action V4 |
|---|---|---|---|---|---|---|
| Génération du MNT | `hydro.ts` `buildTerrain` (fBm + crêtes, graine) | Opérationnelle (procédurale) | Procédurales | Bruit déterministe, mise à l’échelle hypsométrique | Pas un relief réel ; grille de 144 × 144 | Statut « procédurale » affiché ; tests de reproductibilité |
| Comblement des dépressions | `priorityFlood` (Barnes 2014, +ε) | Opérationnelle | — | Priority-Flood avec ε, directions issues de l’arbre de propagation | ε introduit un dépassement d’environ 2 mm de l’altitude maximale (sans portée) | Tests : cuvette relevée au seuil, descente stricte, pas de boucle |
| Directions D8 | `flowDirections`, `priorityFlood` | Opérationnelle | — | Plus grande pente, distances 1 / √2 | Un seul exutoire par cellule (pas de dispersion D∞/MFD) | Test sur plan incliné |
| Accumulation de flux | `flowAccumulation` | Opérationnelle | — | Ordre topologique par altitude décroissante | En nombre de cellules : dépend de la maille | Test de conservation de la masse |
| Délimitation du bassin | `upstreamMask` depuis l’exutoire | Opérationnelle | — | Remontée de l’arbre D8 | Exutoire choisi automatiquement sur le bord sud | Test accOutlet = maskCount (3 bassins) |
| Réseau et ordre de Strahler | `computeNetwork` | Opérationnelle | — | Seuil en km² converti en cellules ; ordre de Strahler | La densité de drainage dépend du seuil | Test sur réseau construit à la main |
| Pentes | Horn (3 × 3) | Opérationnelle | — | Gradient de Horn | Sous-estimées par la maille de 380 à 450 m | Limite documentée |
| Orientation (aspect) | — | Absente | — | — | — | Signalée (V5 possible) |
| HAND | `buildTerrain` | Opérationnelle | — | Hauteur au-dessus du drain (seuil de 70 cellules) | Seuil en cellules, donc dépendant de la maille | Documentée |
| Hypsométrie (courbe, HI, histogramme) | `stats` + `HypsometryView` | Opérationnelle | Procédurales | HI = (moy − min)/(max − min) | — | Test 0 < HI < 1 |
| Gravelius, rectangle équivalent | `stats` | Opérationnelle | — | Kc = 0,282 P/√A, périmètre × π/4 | Périmètre en escalier corrigé de façon approchée | Test Kc ≥ 1 |
| Temps de concentration | Giandotti | Opérationnelle (formule) | — | (4√A + 1,5 L)/(0,8 √(Hmoy − Hmin)) | Formule empirique italienne (170 à 70 000 km²) | Test de recalcul ; limite affichée |
| Superficie | `targetAreaKm2` | **Paramètre imposé** | Paramètre | La maille est déduite de la surface | Ce n’est pas un résultat de calcul | Libellé « Superficie (paramètre) » ; colonne `origine` dans le CSV |
| Vue 3D | `Terrain3D.tsx` | Non vérifiée en V4 | Procédurales | Rendu du MNT | Exagération verticale | Aucun parcours V4 ne l’a exercée |

## 2. Occupation du sol et zonages

| Fonctionnalité | Implémentation | État | Données | Calcul | Limites | Action V4 |
|---|---|---|---|---|---|---|
| Occupation du sol | `buildTerrain` (règles altitude/pente/HAND + bruit) | Simulée (procédurale) | Procédurales, classes inspirées de CORINE | Règles | **Ce n’était pas un extrait de CORINE Land Cover, contrairement à ce qu’annonçait l’interface** | Libellés corrigés dans toute l’application |
| Coefficient C composite | `stats.compositeC` | Opérationnelle | Coefficients usuels non calés | Moyenne pondérée par la surface | Les valeurs de C ne dépendent pas de la pluie ni de T | Source unique `LAND_COVER_CLASSES` ; test |
| Simulateur d’urbanisation | `simulateLandCover` + `LandCoverView` | Opérationnelle (scénario) | Procédurales | Conversion des cellules candidates les plus proches | Effet linéaire sur Q (via C) | Le KPI précise « Pointe de ruissellement (hors débit de base) » |
| Pédologie | — | Absente | Indisponible | — | Le ruissellement ne dépend que de C | Statut « indisponible » affiché |
| Zonages environnementaux | `zones` | Simulée (fictifs) | Procéduraux | Règles | Codes réels Natura 2000 (France) rattachés à des bassins présentés comme américains | **Codes supprimés**, zonages renommés « fictifs » |

## 3. Crue

| Fonctionnalité | Implémentation | État | Données | Calcul | Limites | Action V4 |
|---|---|---|---|---|---|---|
| Pluie de projet (Montana) | `rainfallIntensity` | Opérationnelle (formule) | Coefficients illustratifs | i = a · r(T) · t^−b | Coefficients non issus d’une station ; rapports T fixes 0,64/0,8/1 | Statut « procédurale », note des rapports T |
| Abattement spatial (ARF) | `arealReduction` | Opérationnelle | — | Leclerc et Schaake (TP-29) | Ajustement empirique américain | Tests de bornes et de valeur de référence |
| Débit de pointe | `peakDischarge` | Partielle | — | Rationnelle Q = C i A ARF / 3,6 | **Appliquée de 980 à 1 430 km², hors du domaine usuel (≤ 10 km²)** | Indicateur `outOfDomain` affiché partout |
| Hydrogramme | `buildHydrograph` | Opérationnelle (après correction) | — | Gamma m = 3,7, tp = tc/K(m) | Forme imposée, pas de transfert distribué | **Corrigé** : base + ruissellement, volume conservé |
| Hauteur d’eau (Manning) | `manningStage` | Opérationnelle | n et B de démonstration | Section rectangulaire large | Pas de lit composé, régime uniforme | Tests de référence et d’entrées invalides |
| Emprise inondable | `floodExtent` (HAND + Manning) | Partielle | — | Δh(q) − Δh(q_base) > HAND | **Estimation de zones potentiellement inondables, pas une simulation hydraulique** | Libellés corrigés ; tests de monotonie |
| Animation de crue | `FloodView` | Non vérifiée en V4 | — | Emprise recalculée à chaque pas | — | Écran ouvert (J4) ; animation non déclenchée |
| Enjeux exposés | `pois` + `floodExtent` | Simulée | Enjeux fictifs, tirant d’air aléatoire 1,5 à 3 m | Test du tirant d’air des ponts | Noms fictifs | Libellés « Enjeu fictif », « Potentiellement touché » |
| « Vigilance rouge/orange/jaune » | `FloodView` | Retirée | — | Seuils internes | Vocabulaire officiel (Vigicrues) trompeur | Remplacée par « Exposition estimée élevée/modérée/faible » |

## 4. Stations et télémétrie

| Fonctionnalité | Implémentation | État | Données | Calcul | Limites | Action V4 |
|---|---|---|---|---|---|---|
| Stations | `basins.ts` + `terrain.stations` | Simulée | Fictives | Placement sur le réseau par rôle | Identifiants USGS et SNOTEL réels ou erronés | **Identifiants supprimés** (DEMO-A-EXU, etc.) |
| Série 24 h | `initialTelemetry` | Simulée | Synthétiques | Cycle diurne de fonte ± 2 % | Pas de saisonnalité, pas de lien avec la pluie | Mention « simulée » partout |
| Rafraîchissement | `advanceTelemetry` | Simulée (corrigée) | Synthétiques | Rattrapage des pas manqués | — | **Corrigé** : historique continu après une mise en veille |
| Statuts nominal / vigilance / alerte | `statusFor` | Simulée | — | Seuils 1,22/1,25/2,2 × base | Le nivomètre passe en vigilance par le seul cycle diurne | Documentée (pas d’alerte réelle) |

## 5. Rapports, exports et persistance

| Fonctionnalité | Implémentation | État | Données | Calcul | Limites | Action V4 |
|---|---|---|---|---|---|---|
| Générateur de rapport A4 | `ReportBuilder`, `ReportDocument` | Opérationnelle | Mélange (voir statuts) | Recalcul à l’ouverture | Recalculé avec le moteur courant | Section « Données d’entrée, paramètres et limites », version du moteur |
| Impression / PDF | CSS `@media print` | Opérationnelle | — | — | Le pied de page passe parfois seul sur une dernière page | PDF Chromium de 6 pages vérifié |
| Export PNG / SVG de la carte | `export.ts` | Opérationnelle | — | — | — | Parcours J10 |
| Export JSON du rapport | `buildReportJson` | Opérationnelle | — | — | — | Statuts, méthode, unités, `georeferenced: false` |
| Export GeoJSON | `buildGeoJson` | Opérationnelle (corrigée) | Synthétiques | Grille → WGS 84 | Ancrage fictif (0° N, 0° E) | **Corrigé** : il ne place plus le bassin dans l’Idaho |
| Export CSV télémétrie | `buildTelemetryCsv` | Opérationnelle | Simulées | — | — | Colonne `nature = simulee` |
| Export CSV morphométrie | `buildMorphometryCsv` | Opérationnelle | — | — | — | Colonne `origine` |
| Persistance locale | `AppState` (localStorage) | Opérationnelle (corrigée) | — | — | Période de retour et scénario d’urbanisation non persistés | **Validation à la relecture** ; tests et parcours J11/J12 |
| Outils de mesure et d’identification | `InteractiveMap` | Non vérifiée en V4 | — | Distance euclidienne en km ; coordonnées locales | Pas de géodésie (repère local) | Lecture passée en repère local (X/Y km) |
| Palette de commandes | `CommandPalette` | Non vérifiée en V4 | — | — | — | Libellés corrigés ; pas de parcours automatisé |

## 6. Fonctionnalités absentes (hors V4, voir ROADMAP_V5)

- Import d’un MNT ou de données personnelles.
- Données hydrométéorologiques réelles.
- Comparaison entre observation et simulation.
- Calage.
- Incertitudes.
- Orientation (aspect).
- Pédologie.
- Export géospatial géoréférencé réel.
