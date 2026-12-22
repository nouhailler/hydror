# Journal des versions

Les versions correspondent à `ENGINE_VERSION` (`src/data/provenance.ts`). Cette constante est enregistrée dans chaque rapport et chaque export.

## Non publié — V6 (moteur inchangé, 5.0.0)

La V6 porte sur la crédibilité scientifique. Le moteur n'est pas modifié ; elle ajoute des scripts de validation, un test de
non-régression et des rapports (`reports/v6/`). Toutes les étapes ci-dessous sont fusionnées dans `main`.

### 🧪 V6.1 — Recoupement avec airGR (PR nouhailler/hydror#4)

- **Vérifié** : GR4J comparé à airGR 1.7.9 (INRAE), compilé depuis ses sources. 14 cas, 115 056 jours (jeu L0123001 et 5
  bassins réels), écart maximal 1,04e-6 mm/j sur le débit. L'écart vient du coefficient 0,9 déclaré en simple précision dans
  airGR ; le moteur HydroR n'est pas modifié. Calages KGE et NSE : même optimum à 1e-4 près. `reports/v6/RECOUPEMENT_AIRGR.md`.
- **Ajouté** :
  - `scripts/validation/airgr-reference.R` et `airgr-recoupement.mts` (reproduction du recoupement) ;
  - test de non-régression `src/__tests__/gr4jAirgr.test.ts` sur un extrait de sorties d'airGR (forçage GHCN du domaine public),
    fixture de 89 kB ; 235 tests au total.

### 🇺🇸 V6.2 — Échantillon élargi CAMELS (PR nouhailler/hydror#5)

- **Vérifié** : 671 bassins CAMELS (États-Unis), pluie et température de bassin ERA5-Land (Caravan-MultiMet), débits USGS lus
  par le connecteur de l'application ; 644 bassins calés (2002–2012) et contrôlés (2013–2023). KGE de contrôle médian : 0,61
  dans le domaine visé, 0,68 en climat humide, 0,22 en climat aride, 0,30 au-delà de 30 % de part nivale. PBIAS médian +2,9 %.
  `reports/v6/ECHANTILLON_ELARGI.md`.
- **Ajouté** : `scripts/validation/caravan-extraction.py`, `gr4j-echantillon.mts`, `gr4j-echantillon-synthese.mts` et résultats
  par bassin `reports/v6/echantillon_camels_resultats.csv`.

### 📝 Documentation (PR nouhailler/hydror#6)

- **Ajouté** : `CONTEXT.md`, état du projet et travail restant.
- **Modifié** : README, CHANGELOG et rapports V5 (VALIDATION_MODELES, LIMITES_SCIENTIFIQUES, ROADMAP_V6, AUDIT_TESTS,
  BILAN_FINAL_V5) annotés avec les résultats de la V6.

### 🇫🇷 V6.3 — Bassins français, repli GHCN (PR nouhailler/hydror#7)

- **Vérifié** : 36 bassins Hub'Eau calés et contrôlés avec la pluie de la station GHCN la plus proche et avec une moyenne
  pondérée de 2 à 4 stations. KGE de contrôle médian 0,73 → 0,75 ; le multi-stations est meilleur sur 30 bassins sur 36 (test
  du signe, p = 7·10⁻⁵), sans effet sur le volume. `reports/v6/FRANCE_GHCN.md`.
- **Ajouté** : `scripts/validation/gr4j-france-ghcn.mts`, `gr4j-france-ghcn-synthese.mts` et résultats par bassin
  `reports/v6/france_ghcn_resultats.csv`.

### 📝 Documentation (22 décembre 2026)

- **Modifié** : README réorganisé (sommaire, badges, icônes, tableau des résultats de validation) ; `CONTEXT.md` réécrit en
  entier (historique des PR, résultats mesurés, blocages, règles, travail restant détaillé, scripts et prérequis).

### 🚧 Non fait, bloqué

- **Pluie de bassin française (SAFRAN).** Caravan-MultiMet ne contient aucun bassin français. Les fichiers SIM2 de Météo-France
  sur data.gouv n'ont pas pu être lus : l'hôte `object.files.data.gouv.fr`, autorisé, est resté injoignable (erreur 502 du
  proxy, le 21 et le 22 décembre 2026). Le repli GHCN ci-dessus ne le remplace pas. À reprendre (`CONTEXT.md` § 6.1).

## 5.0.0 — 21 décembre 2026

Données réelles, modélisation pluie–débit et validation. Aucune fonctionnalité V4 n'a été retirée. La sortie numérique des
trois bassins de démonstration est identique à celle de la 4.0.0. Détails : `reports/v5/`.

### Ajouté

- **Import de MNT GeoTIFF** (V5.1).
  - CRS projetés, géographiques et Web Mercator ; unités m, ft et ftUS ; NoData.
  - Contrôles de plausibilité.
  - Agrégation et découpe ; plafond de 1 048 576 cellules ; estimation de la mémoire.
  - Analyse dans un Web Worker ; stockage IndexedDB.
  - Exutoire choisi sur la carte ; détection d'un bassin tronqué.
- **Débits observés** (V5.2).
  - Connecteurs Hub'Eau Hydrométrie v2 et USGS Water Data OGC API.
  - Projections Lambert, Mercator transverse et Albers (sans bibliothèque).
  - Recherche de stations dans l'emprise, fiche, chronique journalière avec lacunes, statut et validation du producteur.
  - Cache local et fonctionnement hors ligne ; exports CSV / JSON.
  - Exutoire placé à une station, recalé par la surface publiée.
- **Modèle pluie–débit GR4J** (V5.3).
  - Formulation airGR ; bilan hydrique contrôlé à chaque simulation.
  - ETP d'Oudin.
  - Import CSV de pluie et d'ETP (ou de température), sans comblement des lacunes ; forçage synthétique de démonstration étiqueté.
  - Écran « Modèle pluie–débit (GR4J) » ; exports avec provenance.
- **Comparaison observé / simulé** (V5.4).
  - Appariement par date.
  - NSE, KGE (r, α, β), RMSE, MAE, biais, PBIAS, non calculés si les données sont insuffisantes ; référence « régime moyen ».
  - Maximums annuels, volumes, régime mensuel ; exports.
  - Calage (criblage, Hooke–Jeeves, Nelder–Mead) avec test en deux périodes.
- **Sensibilité locale** (V5.5) : un facteur à la fois, sur les paramètres, l'état initial, la pluie et l'ETP, présentée comme non probabiliste.
- **Scénarios GR4J** (V5.6).
  - Enregistrer, dupliquer, recharger, comparer (4 au plus), exporter.
  - Facteurs pluie / ETP étiquetés comme hypothèses.
  - Un scénario n'est recalculé que sur son propre forçage.
- Statuts de provenance `calculee` et `hypothese`, en plus des statuts V4 (`reelle`, `importee`, `synthetique`, `procedurale`, `indisponible`, `non_verifiee`) ; validation du producteur (`validee`, `provisoire`, `brute`) pour les séries observées.
- Documentation : `docs/ARCHITECTURE.md`, trois guides dans `docs/guides/`, et 13 rapports dans `reports/v5/`.
- Scripts de validation, hors application et avec réseau : `scripts/validation/`.
- Tests : de 77 à 229.

### Modifié

- Le moteur de terrain accepte des grilles W × H quelconques, des mailles dx ≠ dy et des masques NoData. Il a été généralisé, pas réécrit.
- La version du moteur passe à 5.0.0. Le pied de page d'un rapport V4 rouvert indique « moteur v4.0.0 (actuel v5.0.0) ». Les résultats de démonstration sont inchangés.
- Nouveau stockage IndexedDB `hydrosphere` (version 3 : `defs`, `grids`, `obs`, `models`), en plus du localStorage V4.

### Corrigé

- Le recalage de l'exutoire sur une station faisait basculer certains bassins sur un affluent voisin. Il utilise désormais la surface publiée.
- L'estimation de mémoire du dialogue d'import ne comptait que la grille. Le libellé est devenu « Mémoire de calcul estimée », avec un avertissement.

### Dépendance

- `geotiff` (MIT) : lecture des GeoTIFF, chargée dans le Worker seulement.

## 4.0.0 — 20 décembre 2026

Audit, validation et consolidation : données qualifiées (aucune donnée fictive présentée comme réelle), hydrogramme corrigé
(volume conservé, débit de base ajouté), catalogue de provenance, rapports avec version du moteur, 77 tests. Voir `reports/audit-v4/`.
