# HydroR V5 — Audit des tests

Date : 21 décembre 2026. Toutes les commandes ont été **réellement exécutées** dans le conteneur de développement (Node 22.23, Linux).
Ce document distingue cinq niveaux, conformément au cahier des charges : technique, fonctionnel, numérique, sur données réelles et scientifique.
Aucun test n'a été désactivé ni contourné.

## 1. Résultats

| Commande | Résultat |
|---|---|
| `npm audit` | 0 vulnérabilité |
| `npm run lint` (`tsc --noEmit`, mode strict) | 0 erreur |
| `npm test` (`TZ=UTC vitest run`) | **11 fichiers, 229 tests, 229 réussis** (V4 : 4 fichiers, 77 tests) |
| `npm run build` | Réussi (bundle principal 605 kB, 195 kB gzip ; avertissement Vite > 500 kB, voir AUDIT_PERFORMANCES) |
| Non-régression V4 : sortie numérique complète des 3 bassins de démonstration, comparée à la référence produite par `main` (V4) | **Identique**, vérifiée après chaque étape B à G |
| Parcours navigateur (Playwright, Chromium, build de production) | **7 parcours, 125 contrôles, 125 réussis**, 0 erreur console (§ 4) |

## 2. Tests unitaires et numériques (Vitest)

| Fichier | Tests | Contenu |
|---|---|---|
| `hydro.test.ts` (V4) | 35 | Comblement, D8, accumulation, Strahler, invariants des 3 bassins |
| `flood.test.ts` (V4) | 17 | Montana, abattement, méthode rationnelle, hydrogramme (volume conservé), Manning, HAND |
| `scenarios.test.ts` (V4) | 9 | Scénarios de référence de la méthode rationnelle (relief, pluie, sol) |
| `data.test.ts` (V4) | 16 | Identifiants fictifs, provenance, télémétrie simulée, exports, persistance |
| `dem.test.ts` | 22 | Grilles non carrées, dx ≠ dy, pente d'un plan (atan 0,1), cuvette, NoData, exutoire demandé, recalage par la surface publiée, erreurs, cohérence avec le moteur V4 |
| `geotiff.test.ts` | 35 | GeoTIFF fabriqués en mémoire : Lambert-93, degrés (tables WGS 84), Web Mercator, pieds et pieds US, PixelIsPoint, NoData (int16, float32, NaN, −32768), 11 cas d'erreur, plan, lecture par bandes, découpe, progression |
| `projections.test.ts` | 13 | Exemples publiés (IOGP GN 7-2 Lambert et OSGB, Snyder Albers), Lambert-93, UTM, allers-retours < 1 mm, CRS non pris en charge → null |
| `obs.test.ts` | 18 | Réponses Hub'Eau et USGS réelles (figées) : choix de la série, conversions l/s et ft³/s, statuts, pagination, erreurs réseau (429, 500, panne, JSON invalide, délai), période par défaut |
| `gr4j.test.ts` | 36 | Hydrogrammes unitaires et premier pas calculés à la main ; conservation de la masse (5 jeux) ; régime permanent ; tarissement ; continuité de l'état ; refus ; Oudin (exemple FAO-56 n° 8) ; lecture CSV ; simulation et mise en route |
| `compare.test.ts` | 15 | Indicateurs calculés à la main, cas limites (parfait, moyenne, × 1,1), refus, appariement, référence saisonnière, pointes, volumes ; calage retrouvant des paramètres connus ; sensibilité |
| `gr4jScenarios.test.ts` | 13 | Empreinte, création, duplication, compatibilité, recalcul identique à la simulation directe, comparaison, relecture défensive, exports CSV et JSON, **export puis réimport** d'une simulation |

### Correspondance avec les exigences de tests du cahier des charges

| Exigence | Couverture | Où |
|---|---|---|
| Import GeoTIFF, métadonnées, CRS, NoData | Couvert | `geotiff.test.ts`, `projections.test.ts`, parcours import |
| Calculs de terrain, conversion d'unités | Couvert | `dem.test.ts`, `hydro.test.ts`, `geotiff.test.ts`, `gr4j.test.ts` |
| Calculs hydrologiques, bilans | Couvert | `gr4j.test.ts` (bilan de chaque simulation), `flood.test.ts` |
| Indicateurs statistiques | Couvert | `compare.test.ts` |
| Provenance | Couvert | `data.test.ts`, exports testés dans chaque parcours |
| Persistance | Partiel | Relecture défensive testée unitairement ; IndexedDB testé seulement dans les parcours (pas d'IndexedDB sous Node) |
| Import MNT → bassin | Couvert | `geotiff.test.ts` (« le moteur utilise les altitudes importées »), parcours import |
| Station → données | Couvert | `obs.test.ts` (réponses figées), parcours stations et USGS (réseau réel) |
| Observations → comparaison | Couvert | Parcours compare (réseau réel) |
| Configuration → simulation | Couvert | `gr4j.test.ts`, parcours model |
| Scénarios : création → comparaison | Couvert | `gr4jScenarios.test.ts`, parcours scenarios |
| Export → réimport | **Partiel** | Seul le CSV d'une simulation GR4J se relit comme forçage (testé). Aucun réimport de scénario, de comparaison ou de série observée : non implémenté |
| Reproductibilité, stabilité | Couvert | Calage déterministe (test), bassins reproductibles, continuité de l'état GR4J |
| Petits / intermédiaires / grands MNT, cas limites | Couvert | `perf-analyse.mts` (64 k à 1 M cellules, 40 % de NoData) ; tuile réelle de 864 000 cellules |
| Import invalide, données manquantes, réseau indisponible | Couvert | 11 cas d'erreur GeoTIFF ; lacunes de forçage ; parcours hors ligne |
| Volume important de données | Couvert | `perf-modeles.mts` jusqu'à 100 ans ; chronique réelle de 22 ans |

## 3. Scripts de validation (hors `npm test`, réseau requis)

| Script | Rôle | Rapport |
|---|---|---|
| `scripts/validation/mnt-copernicus.mts` | Tuile Copernicus réelle, surfaces de 6 stations Hub'Eau | IMPORT_MNT.md |
| `scripts/validation/usgs-surfaces.mts` | Surfaces USGS, modes de recalage | SOURCES_DONNEES_HYDROLOGIQUES.md |
| `scripts/validation/connecteurs.mts` | Restitution fidèle des données (Hub'Eau QmnJ / QmM, USGS OGC / nwis) | SOURCES_DONNEES_HYDROLOGIQUES.md |
| `scripts/validation/gr4j-reel.mts` | GR4J sur 6 bassins réels (Hub'Eau + GHCN-Daily) | COMPARAISON_OBSERVATIONS.md, ANALYSE_SENSIBILITE.md |
| `scripts/validation/perf-analyse.mts`, `perf-modeles.mts` | Performances | AUDIT_PERFORMANCES.md |

## 4. Parcours navigateur (Playwright, Chromium headless, `vite preview`)

Résultats de la dernière exécution, sur le code de l'étape G :

| Parcours | Contrôles | Résultat | Contenu |
|---|---|---|---|
| V4 (13 parcours historiques) | 21 | 21 / 21 | Démonstration, exports, rapports, persistance, stockage corrompu, mobile |
| Import MNT | 25 | 25 / 25 | Erreurs (non-TIFF, sans géoréférencement, projection incohérente), plan, découpe, Worker, exutoire, GeoJSON Lambert-93, hypothèses, rapport, persistance, suppression |
| Stations Hub'Eau | 21 | 21 / 21 | Recherche, fiche, exutoire, chronique 2016–2025, provenance, exports, cache, hors ligne, bassin de démonstration inchangé |
| Stations USGS | 7 | 7 / 7 | Recherche, conversion de surface, troncature signalée, chronique, provenance |
| Modèle GR4J | 19 | 19 / 19 | Forçage synthétique et CSV (Oudin, lacune), simulation, bilan, exports, refus, persistance, mobile, MNT importé |
| Comparaison | 17 | 17 / 17 | Bassin réel de la Flume : chronique Hub'Eau, forçage GHCN, indicateurs, calage et contrôle, exports, sensibilité, surface publiée, refus motivés |
| Scénarios | 15 | 15 / 15 | Enregistrement, doublon et facteur hors bornes refusés, duplication, comparaison, exports, persistance, chargement, autre forçage, suppression |

- **Total : 125 contrôles sur 125.**
- Les parcours dépendant du réseau (stations, USGS, comparaison) interrogent les API réelles.
- Pendant l'étape D, les parcours USGS ont échoué sur le quota anonyme (HTTP 429), et l'application affichait correctement l'erreur. Ils ont été rejoués avec succès une fois le quota rétabli.
- Le parcours scénarios a échoué une fois (S8) à cause d'une expression régulière du test qui n'admettait pas une cellule CSV entre guillemets. Le test a été corrigé, pas l'application.
- **Les scripts de parcours ne sont pas versionnés**, comme en V4 : ils ont été exécutés depuis un répertoire temporaire et utilisent des fichiers téléchargés (tuiles Copernicus, GHCN). Seuls les tests Vitest et les scripts `scripts/validation/` font partie du dépôt. Les versionner est une recommandation V6.

## 5. Niveaux de validation

| Niveau | État | Preuve |
|---|---|---|
| Technique | Atteint | tsc, build, 0 vulnérabilité |
| Fonctionnel | Atteint pour les parcours testés | 125 contrôles de parcours |
| Numérique | Atteint | Valeurs calculées à la main, exemples publiés (IOGP, Snyder, FAO-56), conservation de la masse, paramètres retrouvés par calage |
| Sur données réelles | **Partiel** | 6 MNT réels (surfaces) ; restitution fidèle des débits publiés ; GR4J confronté à 5 bassins océaniques (COMPARAISON_OBSERVATIONS) |
| Scientifique | **Non atteint** | Aucune comparaison à une implémentation de référence (airGR, hydrogr) ; aucune revue indépendante ; domaine testé étroit |

## 6. Non couvert

- Composants React : aucun test de composant ; l'interface est couverte par les parcours seulement.
- IndexedDB sous Node : couvert seulement par les parcours.
- Accessibilité : clavier, lecteur d'écran, contrastes.
- Rendu de la carte, vue 3D, animations : vérification visuelle seulement.
- Recoupement de GR4J avec airGR ou hydrogr : impossible dans cet environnement (VALIDATION_MODELES.md § 7). *Réalisé en V6 avec airGR 1.7.9, test `gr4jAirgr.test.ts` (reports/v6/RECOUPEMENT_AIRGR.md).*
- Navigateurs autres que Chromium ; appareils mobiles réels (seule une fenêtre de 390 px a été émulée).
