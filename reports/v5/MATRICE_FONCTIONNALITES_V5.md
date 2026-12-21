# Matrice V5 — exigences et code existant

État au 21 décembre 2026, avant tout développement V5 (base `f383762`). Cette matrice sera mise à jour à la fin de la V5 avec l’état livré.

États possibles :

- Opérationnelle et vérifiée.
- Implémentée mais non vérifiée.
- Partiellement implémentée.
- Simulée.
- Absente.
- Non applicable.

## V5.1 — Import de MNT réels (P0)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Lecture GeoTIFF (dont compressé) | Absente | — | Lecteur basé sur `geotiff` ; nouveau module `lib/dem/` | P0 |
| Métadonnées (dimensions, résolution, emprise) | Absente | — | Extraction et affichage avant import | P0 |
| Identification du CRS | Absente | — | Lecture des GeoKeys (EPSG projeté ou géographique, unités) ; refus explicite si inconnu | P0 |
| NoData et données manquantes | Absente | `lib/hydro.ts` | Masque des cellules valides, propagé dans tout le moteur | P0 |
| Contrôles (intégrité, unités altimétriques, emprise) | Absente | — | Plages plausibles (−500 à 9 000 m), unité verticale, proportion de NoData | P0 |
| Prévisualisation | Absente | — | Aperçu ombré avant validation | P0 |
| Comblement, D8, accumulation | Opérationnelle et vérifiée (grille fixe 144², mailles carrées) | `lib/hydro.ts` | Généraliser à W × H, dx ≠ dy, NoData | P0 |
| Réseau, Strahler | Opérationnelle et vérifiée (grille fixe) | `lib/hydro.ts` | Seuil en km² converti selon la maille réelle | P0 |
| Délimitation du bassin | Partiellement implémentée (exutoire automatique arbitraire) | `lib/hydro.ts` | Exutoire choisi par l’utilisateur | P0 |
| Pentes | Opérationnelle et vérifiée (mailles carrées) | `lib/hydro.ts` | Horn avec dx et dy | P0 |
| Sous-bassins | Absente | — | Délimitation à chaque confluence d’ordre ≥ k, ou aux stations | P1 |
| Limite de taille, mémoire, progression | Absente | — | Estimation avant calcul, Web Worker, messages d’avancement | P0 |
| Modèle synthétique V4 conservé | Opérationnelle et vérifiée | `data/basins.ts`, `lib/hydro.ts` | Non-régression | P0 |

## V5.2 — Connecteurs hydrologiques (P0)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Vérification des API (Hub’Eau, USGS) | Endpoints testés le 21/12/2026 : réponses valides, CORS ouvert, sans clé (voir AUDIT_INITIAL §3.5) | — | Licences, limites de requêtes, unités Hub’Eau à documenter | P0 |
| Recherche géographique de stations | Absente | — | Requête par emprise (bbox en WGS 84) | P0 |
| Stations sur la carte | Simulée (stations fictives V4) | `components/map/*`, `state/telemetry.ts` | Couche « stations observées », distincte des stations simulées | P0 |
| Métadonnées, paramètres mesurés | Absente | — | Fiche station | P0 |
| Chroniques, période, données manquantes, unités | Absente | — | Téléchargement, conversion, trous explicites | P0 |
| Erreurs réseau non bloquantes | Non applicable (aucun appel réseau aujourd’hui) | — | Gestion explicite, délais, messages | P0 |
| Cache local, hors ligne, actualisation | Absente | `state/AppState.tsx` (`localStorage` seulement) | IndexedDB | P0 |
| Provenance par observation | Absente | `data/provenance.ts` | Extension du modèle de métadonnées | P0 |

## V5.3 — Modèle pluie–débit (P1)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Étude comparative des modèles | Absente | — | VALIDATION_MODELES.md | P1 |
| Modèle continu (GR4J pressenti) | Absente | — | Module `lib/models/gr4j.ts`, pur et testé | P1 |
| Entrées pluie et ETP | Absente | — | Import CSV ; source ouverte si vérifiée | P1 |
| Méthode rationnelle conservée, limites affichées | Opérationnelle et vérifiée | `lib/flood.ts` | Aucun (rester disponible) | — |
| Bilan de volume | Opérationnel pour l’hydrogramme V4 | `lib/flood.ts` | Bilan des réservoirs GR4J | P1 |

## V5.4 — Comparaison observations / simulations (P1)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Alignement temporel, unités | Absente | — | Module `lib/compare.ts` | P1 |
| NSE, KGE, RMSE, MAE, biais, PBIAS | Absente | — | Implémentation, conditions minimales, tests sur valeurs connues | P1 |
| Graphiques superposés | Partiellement implémentée (`charts.tsx`, une seule série) | `components/ui/charts.tsx` | Deux séries distinguées (observée / simulée) | P1 |
| Export des comparaisons | Absente | `lib/export.ts` | CSV et JSON avec provenance | P1 |

## V5.5 — Sensibilité et incertitudes (P1)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Variation contrôlée des paramètres | Partiellement implémentée (curseur d’urbanisation, choix de T) | `views/LandCoverView.tsx`, `views/FloodView.tsx` | Sensibilité locale ± x % sur chaque paramètre | P1 |
| Paramètres influents, effets sur la pointe et le volume | Absente | — | Tableau et diagramme en tornade | P1 |
| Distinction sensibilité / incertitude | Absente | — | Documentation et libellés | P1 |

## V5.6 — Scénarios (P2)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Créer, dupliquer, comparer, sauvegarder, exporter | Absente (seuls les rapports sont persistés) | `state/AppState.tsx` | Jeux de paramètres nommés et figés | P2 |

## V5.7 — Provenance (P0)

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Statuts observée / calculée / synthétique / reconstituée / importée | Partiellement implémentée (statuts V4 : réelle, importée, synthétique, procédurale, indisponible, non vérifiée) | `data/provenance.ts` | Ajouter « observée » et « calculée » ; garder les statuts V4 | P0 |
| Licence, méthode, période, limites | Partiellement implémentée (source, date, résolution, unité, CRS, transformations) | `data/provenance.ts` | Nouveaux champs | P0 |
| Visible dans l’interface, les rapports et les exports JSON | Opérationnelle pour les jeux V4 | `DataStatusCard.tsx`, `ReportDocument.tsx`, `reportData.ts` | Étendre aux nouveaux jeux | P0 |

## Transversal

| Fonctionnalité V5 | État actuel | Fichiers concernés | Travail nécessaire | Priorité |
|---|---|---|---|---|
| Tests automatisés | Opérationnelle (77 tests) | `src/__tests__/` | Tests unitaires, d’intégration et numériques V5 | P0 |
| CI | Absente | — | Proposition d’un workflow GitHub Actions (facultatif ; à valider avec l’utilisateur) | P2 |
| CHANGELOG, CONTEXT, architecture | Absente | — | À créer | P1 |
