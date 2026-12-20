# Évaluation des évolutions V5 (non implémentées)

Ce document évalue des pistes. **Aucune n’est implémentée en V4.**

Barèmes :

- complexité : F (faible), M (moyenne), É (élevée) ;
- valeur : ★ à ★★★.

| Évolution | Intérêt | Lien avec l’existant | Données nécessaires | Sources ouvertes possibles | Complexité | Limites | Valeur |
|---|---|---|---|---|---|---|---|
| **Import d’un MNT** | Passer d’un bassin fictif à un bassin réel : c’est la condition de toute valeur scientifique | Toute la chaîne `hydro.ts` accepte déjà une grille. Il faut remplacer la génération procédurale et lever la contrainte de 144 × 144 | GeoTIFF ou ASCII Grid, CRS, résolution | IGN RGE ALTI / BD ALTI (France), Copernicus DEM GLO-30, SRTM, USGS 3DEP | É (lecture GeoTIFF côté client, reprojection, grilles plus grandes ⇒ Web Worker) | Mémoire du navigateur ; temps de calcul ; nécessite un vrai CRS | ★★★ |
| **Import de données personnelles** (stations, pluie, zonages) | Remplacer les séries simulées | `provenance.ts` (statut « importée ») ; exports CSV | CSV ou GeoJSON de l’utilisateur | — | M | Validation des formats ; injection de formules dans les CSV | ★★ |
| **Sources hydrométéo ouvertes** | Débits et hauteurs observés | Télémétrie (même structure `StationReading`) | Séries temporelles | Hub’Eau (hydrométrie, API sans clé), USGS NWIS, Météo-France (données publiques) | M | Il faut des bassins réels (dépend de l’import MNT) ; quotas et CORS des API | ★★ |
| **Comparaison observation / simulation** | Première validation réelle | Hydrogramme et télémétrie | Débits observés d’un épisode + pluie observée | Hub’Eau, NWIS ; radar ou pluviomètres | M | Exige une pluie observée, pas une pluie de projet ; les métriques (NSE, KGE) n’ont de sens qu’avec un modèle adapté | ★★★ |
| **Scénarios climatiques** | Sensibilité à l’intensification des pluies | Coefficients de Montana | Facteurs de changement d’intensité | DRIAS (France), CMIP6 régionalisés | F (facteur multiplicatif) à É (statistiques) | Incertitude très forte ; risque de surinterprétation | ★ |
| **Analyse de sensibilité** | Montrer quels paramètres dominent (C, a, b, n, seuil) | Toutes les fonctions sont pures et rapides | Aucune | — | F à M | Locale (un paramètre à la fois) ou globale (Sobol, plus coûteuse) | ★★ |
| **Calage** | Ajuster C, a, b et n sur des observations | Hydrogramme | Épisodes observés (pluie + débit) | idem | É | Peu de paramètres physiques ; risque d’équifinalité ; la méthode rationnelle n’est pas faite pour être calée sur de grands bassins | ★ (avec le moteur actuel) |
| **Comparaison multi-scénarios** | T10/T30/T100 × urbanisation, côte à côte | `FloodView`, `LandCoverView` | Aucune | — | F | Interface ; persistance des scénarios | ★★ |
| **Incertitudes** | Encadrer Q et l’emprise | Fonctions pures | Plages de paramètres | Littérature | M (Monte-Carlo simple) | Les plages restent subjectives sans données | ★★ |
| **Export géospatial** | Utiliser les résultats dans QGIS | `buildGeoJson` | Un vrai CRS (dépend de l’import MNT) | — | M (GeoTIFF des rasters) | Sans géoréférencement réel, un export « géospatial » serait trompeur | ★★ (après import MNT) |
| **Historique local** | Retrouver les analyses passées | Rapports déjà persistés ; `engineVersion` | Aucune | — | F (stocker aussi les résultats, pas seulement les paramètres) | Quota de `localStorage` ⇒ IndexedDB | ★ |

## Ordre recommandé

1. Import d’un MNT, avec CRS et Web Worker.
2. Données hydrométriques ouvertes (Hub’Eau / NWIS).
3. Comparaison entre observation et simulation sur un épisode documenté.
4. Analyse de sensibilité et incertitudes.
5. Seulement ensuite : export géoréférencé, multi-scénarios, climat.

Prérequis scientifique pour toute V5 orientée « études » : un module de transformation pluie–débit adapté aux grands bassins, par exemple un hydrogramme unitaire géomorphologique ou un modèle conceptuel global de type GR4J. La méthode rationnelle n’est pas adaptée au-delà de quelques km².
