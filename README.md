# HydroR (HydroSphere) — analyse de bassin versant dans le navigateur

HydroR est un SIG hydrologique **local-first**. Il fonctionne entièrement dans le navigateur, sans serveur, sans compte et sans clé d'API.

- La **V4** fournit trois bassins de démonstration synthétiques : relief procédural, réseau, morphométrie, estimation de crue par la méthode rationnelle et rapports A4.
- La **V5** ajoute les données réelles :
  - import de MNT GeoTIFF ;
  - débits observés Hub'Eau (France) et USGS (États-Unis) ;
  - modèle pluie–débit journalier **GR4J** ;
  - comparaison observé / simulé (NSE, KGE, RMSE, MAE, biais, PBIAS), calage avec test en deux périodes ;
  - analyse de sensibilité ;
  - scénarios.
- La **V6** (en cours) porte sur la crédibilité scientifique, sans changer le moteur :
  - GR4J recoupé avec airGR 1.7.9 (INRAE) : mêmes résultats à 1e-6 mm/j près sur 14 cas ;
  - GR4J calé et contrôlé sur 644 des 671 bassins CAMELS (États-Unis) avec une pluie de bassin ERA5-Land ;
  - 36 bassins français avec une pluie GHCN d'une ou plusieurs stations (repli : la réanalyse SAFRAN n'était pas accessible).

  Ce qu'il reste à faire est listé dans [`CONTEXT.md`](CONTEXT.md).

> **Ce que HydroR n'est pas.** HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision
> de sécurité. Les bassins de démonstration sont **entièrement synthétiques**. Avec des données réelles, les résultats restent ceux de
> méthodes simplifiées : ils ont été vérifiés numériquement, recoupés avec airGR pour GR4J (`reports/v6/`), confrontés à 5 bassins
> réels français (`reports/v5/`) et à 644 bassins américains (`reports/v6/`), sans validation scientifique indépendante. Voir [`reports/v5/LIMITES_SCIENTIFIQUES.md`](reports/v5/LIMITES_SCIENTIFIQUES.md).

## Démarrage

```bash
npm install
```

```bash
npm run dev      # http://localhost:3000
```

```bash
npm run build    # build de production dans dist/
```

```bash
npm run lint     # vérification TypeScript (strict)
```

```bash
npm test         # tests automatisés (Vitest, 235 tests)
```

## Écrans

| Écran | Contenu |
| --- | --- |
| **Carte** | Carte interactive et vue 3D, couches (relief, pentes, accumulation, occupation du sol, courbes, réseau de Strahler, D8, zonages, zone potentiellement inondable, stations), mesures, exports PNG/SVG/GeoJSON/CSV, statut de chaque jeu de données. Sur un MNT importé : fiche du MNT, exutoire, **stations hydrométriques observées** (recherche, fiche, chronique, exutoire à la station). |
| **Relief** | Courbe hypsométrique, histogramme, Gravelius, rectangle équivalent. |
| **Sols** | Occupation du sol procédurale (démonstration), coefficient de ruissellement, simulateur d'urbanisation. |
| **Crues** | Méthode rationnelle (Montana, abattement, avertissement hors domaine au-delà de 10 km²), hydrogramme, zones potentiellement inondables (HAND + Manning). |
| **Modèle pluie–débit (GR4J)** | Import de pluie et d'ETP (ou de température, avec ETP d'Oudin), simulation avec bilan hydrique, comparaison au débit observé, calage et contrôle, sensibilité locale, scénarios, exports. |
| **Rapports** | Rapport A4 (méthode rationnelle) avec choix des chapitres, impression ou PDF, export JSON ; version du moteur indiquée. |

Raccourci : <kbd>Ctrl</kbd>+<kbd>K</kbd> ouvre la palette de commandes.

## Guides

- [Importer un MNT](docs/guides/IMPORT_MNT.md)
- [Stations hydrométriques et débits observés](docs/guides/STATIONS.md)
- [Simulation GR4J, comparaison, calage, sensibilité, scénarios](docs/guides/COMPARAISON.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Journal des versions](CHANGELOG.md)
- [Contexte du projet et travail restant](CONTEXT.md)

## Méthodes et sources

| Domaine | Méthode | Documentation |
|---|---|---|
| Terrain | Priority-Flood + ε, D8, accumulation, Strahler, pentes de Horn (dx ≠ dy), HAND | `src/lib/hydro.ts`, `reports/v5/IMPORT_MNT.md` |
| Crue (démonstration et hypothèses) | Méthode rationnelle, Montana, hydrogramme gamma, Manning | `src/lib/flood.ts`, `reports/audit-v4/VALIDATION_SCIENTIFIQUE.md` |
| Pluie–débit | GR4J (Perrin, Michel et Andréassian, 2003), ETP d'Oudin (2005) | `src/lib/models/`, `reports/v5/VALIDATION_MODELES.md` |
| Comparaison | NSE, KGE, RMSE, MAE, biais, PBIAS, référence « régime moyen », test en deux périodes | `reports/v5/COMPARAISON_OBSERVATIONS.md` |
| Sensibilité | Locale, un facteur à la fois (non probabiliste) | `reports/v5/ANALYSE_SENSIBILITE.md` |
| Débits observés | Hub'Eau Hydrométrie v2, USGS Water Data OGC API | `reports/v5/SOURCES_DONNEES_HYDROLOGIQUES.md` |
| Recoupement et validation élargie (V6) | Comparaison à airGR 1.7.9 ; 671 bassins CAMELS (ERA5-Land, USGS) | `reports/v6/`, `scripts/validation/` |

Chaque donnée porte un statut de provenance (`reelle`, `importee`, `calculee`, `hypothese`, `synthetique`, `procedurale`…).
Ce statut figure dans l'interface, les rapports et tous les exports.

## Rapports d'audit

- [`reports/audit-v4/`](reports/audit-v4/) : audit et consolidation de la V4.
- [`reports/v6/`](reports/v6/) : recoupement de GR4J avec airGR 1.7.9 (INRAE) ; GR4J sur les 671 bassins CAMELS (États-Unis) ;
  36 bassins français avec une pluie GHCN mono ou multi-stations.
- [`reports/v5/`](reports/v5/) : audit initial, import de MNT, sources, validation des modèles, comparaison aux observations,
  sensibilité, performances, tests, limites scientifiques, corrections, bilan final et feuille de route V6.

## Stack

React 19, TypeScript, Vite 6, Tailwind CSS 4, Motion, lucide-react, d3-contour, geotiff (lecture des MNT, dans un Web Worker).
Polices Inter, Space Grotesk et JetBrains Mono, auto-hébergées. Tests : Vitest. Stockage local : localStorage et IndexedDB.
