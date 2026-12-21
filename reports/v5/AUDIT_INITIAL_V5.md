# HydroR V5 — Audit initial (phase 0, aucune modification de code)

Date : 21 décembre 2026. Base auditée : `main` au commit `f383762` (fusion de la V4).

> **Emplacement des rapports.** Le cahier des charges V5 place ce rapport dans `reports/audit-v5/` (§3.4), mais tous les rapports dans `reports/v5/` (§15). Pour garder un seul dossier, tous les rapports V5 sont rangés dans `reports/v5/`. Les rapports V4 (`reports/audit-v4/`) restent inchangés.

## 1. État réel du dépôt

| Élément | Constat |
|---|---|
| Documentation | `README.md` ; 11 rapports dans `reports/audit-v4/`. **Ni `CHANGELOG.md` ni `CONTEXT.md`** ; pas de documentation d’architecture séparée. |
| Code | ≈ 8 500 lignes TypeScript/TSX (React 19, Vite 6, Tailwind 4). Moteur dans `src/lib/hydro.ts` (979 lignes) et `src/lib/flood.ts` (214 lignes). |
| Dépendances d’exécution | react, react-dom, motion, lucide-react, d3-contour, polices @fontsource. **Aucune bibliothèque géospatiale.** |
| Tests | Vitest 5 : 4 fichiers, **77 tests, tous réussis** (relancés pendant cet audit, ainsi que `tsc`). |
| CI | **Aucun workflow** (`.github/` absent). Les tests ne tournent qu’à la main. |
| Backend, comptes, API | Aucun. Tout est calculé dans le navigateur ; la persistance passe par `localStorage`. |
| Connecteurs externes | **Aucun.** |

## 2. Acquis V4 (vérifiés)

| Acquis | Où | État |
|---|---|---|
| 3 bassins de démonstration synthétiques, signalés comme tels | `data/basins.ts` | Opérationnel et vérifié (tests `data.test.ts`) |
| Catalogue de provenance (`DatasetMeta`, 6 statuts) | `data/provenance.ts` | Opérationnel et vérifié ; ne couvre que les jeux synthétiques |
| Priority-Flood, D8, accumulation, délimitation, Strahler, Horn, HAND | `lib/hydro.ts` | Opérationnel et vérifié (cas de référence et invariants) |
| Montana, ARF, rationnelle, hydrogramme gamma (volume conservé), Manning, emprise HAND | `lib/flood.ts` | Opérationnel et vérifié numériquement ; rationnelle signalée hors domaine |
| Rendus raster et vectoriels | `lib/render.ts`, `components/map/*` | Opérationnels (parcours V4) |
| Rapports A4, exports GeoJSON, CSV, JSON, PNG, SVG | `components/reports/*`, `lib/export.ts`, `lib/reportData.ts` | Opérationnels et vérifiés |
| Persistance validée | `state/AppState.tsx` | Opérationnelle et vérifiée |
| Télémétrie simulée | `state/telemetry.ts` | Simulée, déterministe |

## 3. Contraintes techniques déterminantes

### 3.1 Grille figée à 144 × 144 (bloquant pour l’import d’un MNT)

`GRID = 144` est une constante de module (`N`, `SIZE`) que lisent `hydro.ts`, `flood.ts`, `render.ts`, `export.ts`, `provenance.ts`, `MapSvg.tsx`, `InteractiveMap.tsx`, `Terrain3D.tsx`, `ReportDocument.tsx` et `ReportsView.tsx`. Toutes ces fonctions supposent une grille **carrée, de taille fixe, à mailles carrées**.

Un MNT réel est rectangulaire, de taille quelconque. En coordonnées géographiques, ses mailles ne sont pas carrées en mètres.

**Conséquence.** L’import V5.1 exige de rendre la grille paramétrable : largeur, hauteur, pas en x et en y portés par le modèle de terrain. Il s’agit d’une **généralisation** des fonctions existantes, pas d’une seconde implémentation. Le cas 144 × 144 devient un cas particulier, et les 77 tests V4 servent de filet de non-régression.

### 3.2 Génération et analyse mélangées dans `buildTerrain`

`buildTerrain` enchaîne deux sortes d’opérations :

- **génération et modification du relief** : bruit, incision itérative, mise à l’échelle des altitudes, aplanissement des plaines alluviales ;
- **analyse** : comblement, D8, accumulation, exutoire, masque, HAND, pentes, statistiques.

Pour un MNT réel, **le relief ne doit pas être modifié** : pas d’incision, de mise à l’échelle ni d’aplanissement.

Par ailleurs, la surface y est un paramètre imposé dont on déduit la maille : `cellKm = √(A / n)`. Pour un MNT réel, c’est l’inverse : la maille est connue et la surface se calcule.

**Conséquence.** Il faut extraire de `buildTerrain` une fonction d’analyse réutilisable, alimentée soit par le générateur V4, soit par un MNT importé.

### 3.3 Autres hypothèses du modèle V4

| Hypothèse | Problème pour des données réelles | Traitement proposé |
|---|---|---|
| Exutoire cherché sur le bord inférieur, entre 20 % et 85 % de la largeur | Arbitraire sur un MNT réel | Exutoire choisi par l’utilisateur (clic sur la carte, accroché à la cellule d’accumulation maximale voisine), avec un choix automatique par défaut |
| Occupation du sol, zonages, enjeux, stations générés | Inexistants pour un MNT importé | Statut « indisponible » ; C saisi par l’utilisateur ; aucune couche fictive |
| Seuils exprimés en cellules (HAND = 70, plaine = 22) | Dépendent de la maille | Seuils convertis depuis des km² |
| D8 avec distances 1 et √2 | Faux si dx ≠ dy (grille en degrés) | Distances calculées à partir des pas en mètres |
| Pas de NoData | Les MNT réels en contiennent | Masque des cellules valides ; NoData traité comme un bord (écoulement sortant) |

### 3.4 Performance

- Mesure V4 : `buildTerrain` prend 75 à 150 ms pour 20 736 cellules, sur le fil principal.
- Les algorithmes sont en O(n log n) (Priority-Flood, tri) ou O(n).
- **Extrapolation, non mesurée** : environ 1 à 3 s pour 512 × 512 (262 000 cellules), environ 5 à 15 s pour 1 024 × 1 024.
- Mémoire : de l’ordre de 60 octets par cellule pour l’ensemble des tableaux, soit environ 16 Mo pour 512² et environ 64 Mo pour 1 024².

**Conséquences :**

- calcul déplacé dans un Web Worker pour les MNT importés, pour ne pas figer l’interface ;
- limite explicite de taille de grille d’analyse (proposition : 1 024 × 1 024, soit environ 1 M cellules) ;
- au-delà, rééchantillonnage proposé à l’utilisateur avec la résolution résultante affichée ;
- un tuilage n’est **pas** justifié à ces tailles.

### 3.5 Réseau et API (vérifiées le 21/12/2026)

L’environnement de développement bloquait d’abord ces hôtes. Il a été ouvert à `hubeau.eaufrance.fr`, `waterservices.usgs.gov` et `api.waterdata.usgs.gov`, puis chaque API a été appelée réellement.

| Requête testée | Résultat | CORS |
|---|---|---|
| Hub’Eau `GET /api/v2/hydrometrie/referentiel/stations?bbox=4.3,44.2,4.6,44.5&format=json&size=3` | HTTP 206, `count = 13`, stations avec code, libellé, longitude/latitude WGS 84, `en_service` ; pagination par liens `Link` | `Access-Control-Allow-Origin: *` |
| Hub’Eau `GET /api/v2/hydrometrie/obs_elab?code_entite=V5064010&grandeur_hydro_elab=QmnJ&date_debut_obs_elab=2024-01-01&date_fin_obs_elab=2024-01-05` | Débits moyens journaliers (`resultat_obs_elab` = 13 590 ; unité **à confirmer dans la documentation**, a priori l/s), avec `libelle_statut` (« Donnée validée »), `libelle_qualification` (« Bonne ») et `date_prod` | idem |
| USGS legacy `GET waterservices.usgs.gov/nwis/dv/?format=json&sites=13337000&parameterCd=00060&startDT=2024-01-01&endDT=2024-01-03` | « LOCHSA RIVER NR LOWELL ID », unité `ft3/s`, valeurs 780 / 727 / 646, qualificatif `A` (approuvé) | `*` |
| USGS OGC API `GET api.waterdata.usgs.gov/ogcapi/v0/collections/daily/items?monitoring_location_id=USGS-13337000&parameter_code=00060&time=2024-01-01/2024-01-03` | GeoJSON, mêmes valeurs, `unit_of_measure = ft^3/s`, `approval_status = Approved` | `*` |

Ces quatre requêtes fonctionnent toutes **depuis un navigateur** (CORS ouvert) et sans clé. Restent à documenter précisément avant le code :

- les licences et conditions d’utilisation ;
- les limites de requêtes ;
- le calendrier de retrait du service USGS « legacy » au profit de l’OGC API (à vérifier : **privilégier l’OGC API**) ;
- l’unité exacte des débits Hub’Eau.

### 3.6 Données de pluie (condition de la modélisation pluie–débit)

Hub’Eau et USGS fournissent des **débits et hauteurs**, pas de pluie de bassin. Or un modèle pluie–débit (V5.3) et sa comparaison aux observations (V5.4) exigent une pluie, et pour GR4J une évapotranspiration, sur la même période.

Sources envisageables, sans compte obligatoire, **toutes à vérifier** :

- import CSV par l’utilisateur (toujours possible, hors ligne) ;
- API d’archives Open-Meteo (réanalyse ERA5 ; conditions et licence à confirmer) ;
- Météo-France (API publique avec inscription : un compte **ne peut pas être obligatoire**, donc au mieux facultatif).

Sans pluie observée, V5.3 et V5.4 restent limités à des pluies saisies ou importées.

## 4. Possibilités de réutilisation

| Besoin V5 | Réutilisable tel quel | À généraliser |
|---|---|---|
| Analyse d’un MNT importé | `priorityFlood`, `flowAccumulation`, `upstreamMask`, `computeHand`, `computeNetwork`, pente de Horn, statistiques morphométriques | Dimensions, pas dx et dy, NoData (§3.1 à 3.3) |
| Rendus | `render.ts` (rampes, ombrage), `MapSvg` | Taille de grille, rapport d’aspect |
| Provenance | `DatasetMeta`, `DATA_STATUS_LABEL`, carte « Sources et statut » | Ajouter licence, période, méthode, limites ; statuts « observée » et « calculée » |
| Hydrogramme et graphiques | `charts.tsx`, `Hydrograph` | Série temporelle générique (observée ou simulée) |
| Exports | `buildGeoJson`, `buildReportJson`, CSV | Coordonnées réelles via le géoréférencement du MNT |
| Persistance | `localStorage` + fonctions de validation | MNT et chroniques trop volumineux pour `localStorage` (limite d’environ 5 Mo) : IndexedDB nécessaire |

## 5. Dépendances envisagées (à évaluer avant intégration)

| Besoin | Candidat | Licence | Taille | Évaluation préliminaire |
|---|---|---|---|---|
| Lecture GeoTIFF (dont compressé : Deflate, LZW, PackBits) | `geotiff` 3.0.5 | MIT | ≈ 3,8 Mo décompressé (paquet complet, bundle effectif bien plus petit, à mesurer) | Bibliothèque de référence côté navigateur, maintenue ; fonctionne hors ligne. **Nécessaire** : écrire un lecteur TIFF reviendrait à recoder un composant éprouvé |
| Reprojection | `proj4` 2.23.0 | MIT | ≈ 0,8 Mo décompressé | **À éviter si possible** : les MNT projetés en mètres (Lambert-93, UTM) s’utilisent sans reprojection ; les MNT en degrés peuvent être traités par des pas métriques dépendant de la latitude. À n’intégrer que si un besoin démontré l’exige (par exemple placer des stations en WGS 84 sur un MNT Lambert-93, ce qui l’exigera probablement : voir le plan) |
| Base locale | IndexedDB natif | — | 0 | Pas de bibliothèque nécessaire |
| GR4J, indicateurs | Implémentation interne | — | — | Formules courtes, bien documentées (Perrin et al., 2003) ; une dépendance n’apporte rien |

## 6. Risques

| Risque | Gravité | Atténuation |
|---|---|---|
| Régression V4 lors de la généralisation de la grille | Élevée | 77 tests V4 relancés à chaque étape ; parcours Playwright V4 rejoués |
| API indisponibles, CORS refusé ou endpoints différents de la documentation | Élevée | Vérification réelle avant le code ; connecteurs facultatifs ; import CSV de secours ; erreurs non bloquantes |
| Absence de pluie observée | Élevée pour V5.3 et V5.4 | Import CSV ; source ouverte à vérifier ; limite documentée |
| MNT trop grands pour le navigateur | Moyenne | Limite explicite, estimation de la mémoire, rééchantillonnage, Web Worker |
| Erreurs de CRS (degrés pris pour des mètres) | Élevée | Lecture des GeoKeys, refus des CRS non reconnus, pas métriques calculés et affichés |
| Surinterprétation des indicateurs (NSE, KGE) | Moyenne | Conditions minimales (nombre de points, recouvrement), avertissements |
| Volume de travail | Élevé | Étapes ordonnées ; reports explicites |

## 7. Fonctionnalités V5 réellement nécessaires et reports proposés

| Module | Nécessité | Proposition |
|---|---|---|
| V5.1 Import MNT | P0, prérequis à tout usage réel | **À réaliser en premier** |
| V5.7 Provenance | P0, transversal | Étendre au fil de chaque module |
| V5.2 Connecteurs | P0 | Après vérification réelle des API (accès réseau demandé) ; Hub’Eau en priorité (France), USGS ensuite |
| V5.3 Modèle pluie–débit | P1 | **Un seul modèle** : GR4J journalier, choix à confirmer par l’étude comparative (VALIDATION_MODELES) |
| V5.4 Comparaison | P1 | Dépend de V5.2 et V5.3, et d’une pluie disponible |
| V5.5 Sensibilité | P1 | Sensibilité locale (un paramètre à la fois) sur GR4J et sur la chaîne rationnelle ; **pas** de probabiliste |
| V5.6 Scénarios | P2 | Version simple (jeux de paramètres nommés, dupliquer, comparer, exporter) si le temps le permet ; sinon report documenté |

## 8. Plan d’exécution proposé

| Étape | Contenu | Dépend de | Livrables |
|---|---|---|---|
| A | Cet audit + matrice | — | AUDIT_INITIAL_V5, MATRICE_FONCTIONNALITES_V5 |
| B1 | Généraliser la grille (W × H, dx, dy, NoData) dans le moteur et les rendus ; séparer générateur et analyse. **Non-régression V4 obligatoire** | A | Tests V4 inchangés et verts |
| B2 | Import GeoTIFF (`geotiff`) : métadonnées, CRS (GeoKeys EPSG), NoData, contrôles, prévisualisation, rééchantillonnage, Web Worker, exutoire choisi | B1 | IMPORT_MNT ; tests sur GeoTIFF de référence générés (plan incliné, cône, cuvette) et, si accessible, sur un extrait réel |
| C | Connecteurs Hub’Eau puis USGS : recherche de stations, métadonnées, chroniques, cache IndexedDB, hors ligne | Accès réseau ; B1 pour placer les stations sur le MNT | SOURCES_DONNEES_HYDROLOGIQUES |
| D | Étude comparative des modèles ; GR4J ; entrée pluie et ETP par CSV (et source ouverte si vérifiée) | — (indépendant de B et C) | VALIDATION_MODELES |
| E | Comparaison observations / simulations (NSE, KGE, RMSE, MAE, biais, PBIAS) ; sensibilité | C, D | COMPARAISON_OBSERVATIONS, ANALYSE_SENSIBILITE |
| F | Scénarios (si retenus) ; exports avec provenance | D, E | — |
| G | Non-régression, performances, documentation (README, CHANGELOG, guides), bilan | Tout | AUDIT_PERFORMANCES, AUDIT_TESTS, LIMITES_SCIENTIFIQUES, CORRECTIONS_V5, BILAN_FINAL_V5, ROADMAP_V6 |

Ordre conseillé : **A → B1 → B2 → D → C → E → F → G**. D (GR4J) ne dépend pas du réseau et peut avancer pendant que l’accès aux API est réglé.
