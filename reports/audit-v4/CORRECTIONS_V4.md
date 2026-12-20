# Corrections V4

Principe : corriger sans réécrire. Aucune fonctionnalité n’a été supprimée. Le moteur hydrologique n’a pas été remplacé ; seules deux formules de l’hydrogramme ont été corrigées, sur une justification démontrée (§ VALIDATION_SCIENTIFIQUE 3.4). Aucune dépendance d’exécution n’a été ajoutée. Seule une dépendance de développement (Vitest) l’a été.

## P0 — Données, résultats faux, présentations trompeuses

| # | Problème | Correction | Fichiers |
|---|---|---|---|
| P0-1 | Bassins synthétiques présentés comme des bassins réels de l’Idaho (HUC, coordonnées, projection UTM, « DEM 10 m USGS 3DEP ») | Champs supprimés ; bassins renommés « Démo A/B/C » ; « Bassin synthétique » affiché partout | `types.ts`, `basins.ts`, `Shell.tsx`, `InteractiveMap.tsx`, `StationDrawer.tsx`, `ReportDocument.tsx` |
| P0-2 | Codes Natura 2000 réels (France) et ZNIEFF rattachés à des bassins américains | Codes supprimés ; zonages « fictifs » ; statut `Fictif` | `basins.ts`, `MapLegend.tsx`, `LayerPanel.tsx`, `CommandPalette.tsx`, `ReportBuilder.tsx`, `ReportDocument.tsx` |
| P0-3 | Identifiants USGS et SNOTEL réels ou erronés (12340500 = Clark Fork, Montana) | Identifiants `DEMO-x-EXU/AFF/NIV` ; « Station simulée », « Nivomètre (simulé) » | `basins.ts`, `StationDrawer.tsx` |
| P0-4 | « Corine Land Cover » annoncé alors que l’occupation est procédurale | « Occupation procédurale, classes inspirées de CORINE » | `LandCoverView.tsx`, `MapLegend.tsx`, `MapView.tsx`, `CommandPalette.tsx`, `ReportBuilder.tsx`, `ReportDocument.tsx`, `basins.ts` |
| P0-5 | « Télémétrie temps réel » pour des séries simulées | « Stations fictives · télémétrie simulée », badge « Simulation », colonne CSV `nature` | `LayerPanel.tsx`, `ReportBuilder.tsx`, `Shell.tsx`, `MapView.tsx`, `export.ts`, `InteractiveMap.tsx` |
| P0-6 | Hydrogramme : débit de base retranché au lieu d’être ajouté | Pointe = base + ruissellement | `flood.ts` |
| P0-7 | Hydrogramme : volume inférieur d’environ 10 % au volume rationnel | tp = tc / K(m) ; volume analytique | `flood.ts` |
| P0-8 | Mini-hydrogramme décoratif (gaussienne) présenté comme résultat | Échantillonne l’hydrogramme calculé | `MapView.tsx` |
| P0-9 | GeoJSON plaçant le bassin dans l’Idaho | Ancrage fictif (0° N, 0° E) et métadonnées d’avertissement | `export.ts`, `provenance.ts` |
| P0-10 | « Surface inondée », « Vigilance rouge/orange/jaune », « Touché » : vocabulaire d’observation et d’alerte officielle | « Zone potentiellement inondable (estimation) », « Exposition estimée », « Potentiellement touché / Hors emprise estimée » ; titre « Estimation de crue » | `FloodView.tsx`, `MapLegend.tsx`, `Shell.tsx`, `CommandPalette.tsx`, `ReportDocument.tsx` |
| P0-11 | Méthode rationnelle appliquée hors domaine sans avertissement | `outOfDomain`, `RATIONAL_METHOD_MAX_AREA_KM2` ; avertissement affiché | `flood.ts`, `FloodView.tsx`, `MapView.tsx`, `ReportDocument.tsx`, `reportData.ts` |
| P0-12 | Précision excessive (pointes affichées au m³/s près, soit 4 chiffres significatifs, pour un ordre de grandeur) | Arrondi à 2 chiffres significatifs (`roundSig`) pour les pointes | `ui.tsx`, `MapView.tsx`, `FloodView.tsx`, `ReportDocument.tsx` |
| P0-13 | Superficie présentée comme un résultat | « Superficie (paramètre) » ; colonne `origine` ; `areaIsInputParameter` | `ReportDocument.tsx`, `export.ts`, `reportData.ts` |

## P1 — Parcours, cohérence, robustesse

| # | Problème | Correction |
|---|---|---|
| P1-1 | Aucune structure de provenance | `provenance.ts` (`DatasetMeta`, `datasetCatalog`) ; carte « Sources et statut des données » ; section 07 du rapport ; JSON |
| P1-2 | Coefficients C dupliqués entre `hydro.ts` et `basins.ts` | Source unique `LAND_COVER_CLASSES` |
| P1-3 | Persistance sans validation (JSON corrompu ou bassin supprimé ⇒ état incohérent) | `sanitizeLayers`, `sanitizeThreshold`, `sanitizeReports` au chargement |
| P1-4 | Télémétrie : historique troué ou mal daté après une mise en veille ; valeurs dépendantes du moment du chargement | Rattrapage pas à pas ; bruit indexé sur l’horodatage |
| P1-5 | Export JSON du rapport incomplet (pas de statut, de méthode ni d’unités) | `buildReportJson` |
| P1-6 | Calcul du rapport dupliqué | `computeReportData` partagé (lib/reportData.ts) |
| P1-7 | Rapports recalculés avec un moteur différent sans le savoir | `engineVersion` enregistré et affiché |
| P1-8 | Section du rapport sans données d’entrée ni limites | Section 07 « Données d’entrée, paramètres et limites » |
| P1-9 | Manning : NaN possible pour des entrées nulles | Retour à 0 |
| P1-10 | Noms de fichiers commençant par « # » | Préfixe `hydrosphere-{id}` |
| P1-11 | Aucune échelle de hauteur d’eau dans la légende | « (0 → ≥ 3 m) » |

## P2 — Documentation, lisibilité, accessibilité

| # | Correction |
|---|---|
| P2-1 | `aria-label` complet sur les boutons de navigation, `aria-current` sur mobile |
| P2-2 | Version affichée = `ENGINE_VERSION` (au lieu de « v3.0 » figé) ; `package.json` en 4.0.0 |
| P2-3 | Format décimal français homogène dans le tableau des paramètres du rapport |
| P2-4 | Commentaires de méthode (formules, unités, domaine) dans `flood.ts` ; en-tête de `basins.ts` |
| P2-5 | Tests automatisés (77) et script `npm test` |
| P2-6 | README mis à jour |

## Non corrigé (volontairement)

- **Moteur de crue** (rationnelle + HAND) : conservé. Le remplacer par un modèle distribué ou hydraulique sortirait du périmètre et du cahier des charges. Ses limites sont affichées.
- **Seuils de statut des stations** : conservés. L’artefact de vigilance du nivomètre est documenté.
- **Période de retour et scénario d’urbanisation non persistés** : comportement existant, documenté.
- **Pied de page du rapport isolé sur la dernière page imprimée** : défaut mineur.
