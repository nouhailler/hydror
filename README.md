# 🌊 HydroR (HydroSphere)

**Analyse de bassin versant dans le navigateur — local-first, sans serveur, sans compte, sans clé d'API.**

![Version du moteur](https://img.shields.io/badge/moteur-6.0.0-0ea5e9)
![Tests](https://img.shields.io/badge/tests-265%20r%C3%A9ussis-22c55e)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)
![Local-first](https://img.shields.io/badge/local--first-sans%20backend-8b5cf6)

> [!WARNING]
> **Ce que HydroR n'est pas.** HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision de
> sécurité. Les bassins de démonstration sont **entièrement synthétiques**. Avec des données réelles, les résultats restent ceux
> de méthodes simplifiées. Ils ont été vérifiés numériquement, recoupés avec airGR pour GR4J et CemaNeige, confrontés à 5 bassins réels
> français (V5), à 644 bassins américains et à 36 bassins français (V6), **sans validation scientifique indépendante**.
> Voir [`reports/v5/LIMITES_SCIENTIFIQUES.md`](reports/v5/LIMITES_SCIENTIFIQUES.md).

---

## 📑 Sommaire

- [✨ Fonctionnalités par version](#-fonctionnalités-par-version)
- [🚀 Démarrage](#-démarrage)
- [🖥️ Écrans](#️-écrans)
- [🔬 Méthodes et sources](#-méthodes-et-sources)
- [📊 Résultats de validation](#-résultats-de-validation)
- [📚 Documentation et rapports](#-documentation-et-rapports)
- [🧰 Stack](#-stack)
- [🗺️ Suite du projet](#️-suite-du-projet)

---

## ✨ Fonctionnalités par version

| | Version | Contenu |
|---|---|---|
| 🏞️ | **V4** | Trois bassins de démonstration synthétiques : relief procédural, réseau, morphométrie, estimation de crue par la méthode rationnelle, rapports A4. |
| 🛰️ | **V5** (moteur 5.0.0) | Données réelles : import de MNT GeoTIFF, débits observés Hub'Eau 🇫🇷 et USGS 🇺🇸, modèle pluie–débit **GR4J** avec ETP d'Oudin, comparaison observé / simulé (NSE, KGE, RMSE, MAE, biais, PBIAS), calage avec test en deux périodes, sensibilité locale, scénarios. |
| 🔎 | **V6** (en cours) | Crédibilité scientifique : recoupement avec airGR (V6.1), 671 bassins CAMELS (V6.2), 36 bassins français avec une pluie GHCN (V6.3), sans changer le moteur. |
| ❄️ | **V6.4** (moteur 6.0.0) | Module neige **CemaNeige** couplé à GR4J (bandes d'altitude sur la courbe hypsométrique du MNT, calage à 6 paramètres), recoupé avec airGR et validé sur 644 bassins CAMELS. |
| 🎯 | **V6.5** (en cours) | Calage **global SCE-UA** au choix (la méthode locale reste celle par défaut) et indicateur d'**équifinalité** (jeux quasi optimaux). Validation sur bassins réels à faire. |

## 🚀 Démarrage

```bash
npm install
```

```bash
npm run dev      # présentation : http://localhost:3000/ · application : http://localhost:3000/app/
```

```bash
npm run build    # build de production dans dist/
```

```bash
npm run lint     # vérification TypeScript (strict)
```

```bash
npm test         # tests automatisés (Vitest, 272 tests)
```

> [!TIP]
> <kbd>Ctrl</kbd>+<kbd>K</kbd> ouvre la palette de commandes.

🌐 **Site** : la page de présentation est à la racine (`index.html`, `presentation/`), l'application dans `app/`. Le build
utilise des chemins relatifs et se publie tel quel sur GitHub Pages, dans un sous-dossier ou sur un domaine personnalisé :
voir [Publication sur GitHub Pages](docs/guides/PUBLICATION.md). Le site est publié sur https://nouhailler.github.io/hydror/.

💻 **Application installable** : depuis Chrome ou Edge, le bouton « Installer » de la barre latérale ajoute HydroSphere aux
applications de l'ordinateur (fenêtre à part, utilisable hors ligne, mises à jour automatiques) : voir
[Installer HydroSphere](docs/guides/INSTALLATION.md).

## 🖥️ Écrans

| | Écran | Contenu |
| --- | --- | --- |
| 🗺️ | **Carte** | Carte interactive et vue 3D, couches (relief, pentes, accumulation, occupation du sol, courbes, réseau de Strahler, D8, zonages, zone potentiellement inondable, stations), mesures, exports PNG/SVG/GeoJSON/CSV, statut de chaque jeu de données. Sur un MNT importé : fiche du MNT, exutoire, **stations hydrométriques observées** (recherche, fiche, chronique, exutoire à la station). |
| ⛰️ | **Relief** | Courbe hypsométrique, histogramme, Gravelius, rectangle équivalent. |
| 🌱 | **Sols** | Occupation du sol procédurale (démonstration), coefficient de ruissellement, simulateur d'urbanisation. |
| 🌧️ | **Crues** | Méthode rationnelle (Montana, abattement, avertissement hors domaine au-delà de 10 km²), hydrogramme, zones potentiellement inondables (HAND + Manning). |
| 💧 | **Modèle pluie–débit (GR4J)** | Import de pluie et d'ETP (ou de température, avec ETP d'Oudin), simulation avec bilan hydrique, ❄️ module neige CemaNeige facultatif (si la température est fournie), comparaison au débit observé, calage et contrôle (méthode locale ou globale SCE-UA, indicateur d'équifinalité), sensibilité locale, scénarios, exports. |
| 📄 | **Rapports** | Rapport A4 (méthode rationnelle) avec choix des chapitres, impression ou PDF, export JSON ; version du moteur indiquée. |

## 🔬 Méthodes et sources

| Domaine | Méthode | Documentation |
|---|---|---|
| ⛰️ Terrain | Priority-Flood + ε, D8, accumulation, Strahler, pentes de Horn (dx ≠ dy), HAND | `src/lib/hydro.ts`, `reports/v5/IMPORT_MNT.md` |
| 🌧️ Crue (démonstration et hypothèses) | Méthode rationnelle, Montana, hydrogramme gamma, Manning | `src/lib/flood.ts`, `reports/audit-v4/VALIDATION_SCIENTIFIQUE.md` |
| 💧 Pluie–débit | GR4J (Perrin, Michel et Andréassian, 2003), ETP d'Oudin (2005) | `src/lib/models/`, `reports/v5/VALIDATION_MODELES.md` |
| ❄️ Neige | CemaNeige (Valéry et al., 2014), version airGR, sans hystérésis | `src/lib/models/cemaneige.ts`, `reports/v6/CEMANEIGE.md` |
| 🎯 Calage | Local : criblage, Hooke–Jeeves, Nelder–Mead ; global : SCE-UA (Duan et al., 1994), graine fixe ; jeux quasi optimaux (à 0,01 du meilleur score) | `src/lib/models/calibration.ts`, `sceua.ts`, `docs/guides/COMPARAISON.md` |
| 📈 Comparaison | NSE, KGE, RMSE, MAE, biais, PBIAS, référence « régime moyen », test en deux périodes | `reports/v5/COMPARAISON_OBSERVATIONS.md` |
| 🎚️ Sensibilité | Locale, un facteur à la fois (non probabiliste) | `reports/v5/ANALYSE_SENSIBILITE.md` |
| 🛰️ Débits observés | Hub'Eau Hydrométrie v2, USGS Water Data OGC API | `reports/v5/SOURCES_DONNEES_HYDROLOGIQUES.md` |
| 🔎 Validation V6 | Recoupement avec airGR 1.7.9 (GR4J, CemaNeige) ; 671 bassins CAMELS (ERA5-Land, USGS) ; 36 bassins français (GHCN, Hub'Eau) | `reports/v6/`, `scripts/validation/` |

🏷️ Chaque donnée porte un statut de provenance (`reelle`, `importee`, `calculee`, `hypothese`, `synthetique`,
`procedurale`…). Ce statut figure dans l'interface, les rapports et tous les exports.

## 📊 Résultats de validation

Tous ces résultats ont été **mesurés**. Le protocole est le même partout : calage KGE sur 2002–2012, contrôle sur 2013–2023.

| | Étape | Données | Résultat principal |
|---|---|---|---|
| 🇫🇷 | **V5** — 5 bassins réels | Pluie GHCN d'une station, débits Hub'Eau | NSE de contrôle de 0,67 à 0,89, au-dessus de la référence « régime moyen » ; volume sous-estimé (−3,9 % à −19,4 %) |
| 🧪 | **V6.1** — recoupement airGR | airGR 1.7.9 compilé depuis ses sources, 14 cas, 115 056 jours | Écart maximal de 1,04e-6 mm/j sur le débit, expliqué (coefficient 0,9 en simple précision dans airGR) |
| 🇺🇸 | **V6.2** — 671 bassins CAMELS | Pluie de bassin ERA5-Land, débits USGS | 644 bassins calés ; KGE de contrôle médian 0,61 dans le domaine visé, 0,68 en climat humide, 0,22 en climat aride, 0,30 en régime nival |
| 🇫🇷 | **V6.3** — 36 bassins français | Pluie GHCN d'une station ou de 2 à 4 stations, débits Hub'Eau | KGE de contrôle médian 0,73 → 0,75 ; le multi-stations est meilleur sur 30 bassins sur 36, sans effet sur le volume |
| ❄️ | **V6.4** — CemaNeige-GR4J | Recoupement airGR (11 cas, 78 899 jours) ; mêmes 644 bassins CAMELS que la V6.2 | Écart maximal de 7,7e-7 mm/j avec airGR, expliqué. KGE de contrôle médian au-delà de 30 % de part nivale : 0,30 → 0,83 (91 bassins) ; meilleur que GR4J seul sur 517 bassins sur 644 ; X4 en butée sur 20 j : 60 → 8 bassins |

> [!NOTE]
> La pluie de bassin française **SAFRAN** n'a pas encore pu être utilisée : les fichiers SIM2 de data.gouv sont restés
> injoignables depuis l'environnement de développement. La V6.3 est un repli, plus faible.

## 📚 Documentation et rapports

**Guides**

- 🗻 [Importer un MNT](docs/guides/IMPORT_MNT.md)
- 📡 [Stations hydrométriques et débits observés](docs/guides/STATIONS.md)
- 💧 [Simulation GR4J, comparaison, calage, sensibilité, scénarios](docs/guides/COMPARAISON.md)
- 💻 [Installer HydroSphere sur son ordinateur, hors ligne](docs/guides/INSTALLATION.md)
- 🌐 [Publication sur GitHub Pages et nom de domaine](docs/guides/PUBLICATION.md)
- 🏗️ [Architecture](docs/ARCHITECTURE.md)
- 📝 [Journal des versions](CHANGELOG.md)
- 🧭 [Contexte du projet et travail restant](CONTEXT.md)

**Rapports**

- 📁 [`reports/audit-v4/`](reports/audit-v4/) : audit et consolidation de la V4.
- 📁 [`reports/v5/`](reports/v5/) : audit initial, import de MNT, sources, validation des modèles, comparaison aux
  observations, sensibilité, performances, tests, limites scientifiques, corrections, bilan final et feuille de route V6.
- 📁 [`reports/v6/`](reports/v6/) :
  - [`RECOUPEMENT_AIRGR.md`](reports/v6/RECOUPEMENT_AIRGR.md) : GR4J comparé à airGR 1.7.9 (INRAE) ;
  - [`ECHANTILLON_ELARGI.md`](reports/v6/ECHANTILLON_ELARGI.md) : 671 bassins CAMELS (États-Unis) ;
  - [`FRANCE_GHCN.md`](reports/v6/FRANCE_GHCN.md) : 36 bassins français, pluie GHCN mono ou multi-stations ;
  - [`CEMANEIGE.md`](reports/v6/CEMANEIGE.md) : module neige CemaNeige, recoupement avec airGR et validation sur 644 bassins.

**Scripts de validation** (hors application, avec réseau) : [`scripts/validation/`](scripts/validation/).

## 🧰 Stack

| | |
|---|---|
| ⚛️ Interface | React 19, TypeScript strict, Vite 6, Tailwind CSS 4, Motion, lucide-react |
| 🗺️ Géotraitement | d3-contour, geotiff (lecture des MNT, dans un Web Worker) |
| 💾 Stockage local | localStorage et IndexedDB (aucun serveur) |
| 🔤 Polices | Inter, Space Grotesk, JetBrains Mono (auto-hébergées) |
| ✅ Tests | Vitest |

## 🗺️ Suite du projet

Les prochaines étapes sont détaillées dans [`CONTEXT.md`](CONTEXT.md) et [`reports/v5/ROADMAP_V6.md`](reports/v5/ROADMAP_V6.md).
Les principales :

- 🇫🇷 pluie de bassin française SAFRAN sur les 36 bassins de la V6.3 ;
- 🎯 calage global SCE-UA (V6.5) : validation sur les 644 bassins CAMELS et rapport, comparaison avec `Calibration_Michel` d'airGR ;
- ⚙️ calage dans un Web Worker, résultats GR4J dans le rapport A4, parcours navigateur versionnés.
