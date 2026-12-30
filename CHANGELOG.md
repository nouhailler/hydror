# Journal des versions

Les versions correspondent à `ENGINE_VERSION` (`src/data/provenance.ts`). Cette constante est enregistrée dans chaque rapport et chaque export.

## Non publié — V6 (moteur 6.0.0 depuis la V6.4)

La V6 porte sur la crédibilité scientifique. De la V6.1 à la V6.3, le moteur n'est pas modifié (5.0.0) : elles ajoutent des
scripts de validation, un test de non-régression et des rapports (`reports/v6/`). La V6.4 ajoute le module neige CemaNeige :
le moteur passe en 6.0.0. La V6.5 ajoute le calage global SCE-UA, sans changer `ENGINE_VERSION` pour l'instant. Toutes les
étapes ci-dessous sont fusionnées dans `main`.

### 🎬 Vidéo de présentation

- **Ajouté** : la page de présentation intègre la vidéo YouTube d'HydroR (section « En vidéo », lien « Vidéo » dans
  l'en-tête), chargée à la demande (`loading="lazy"`), avec une mention signalant que le lecteur vient de YouTube.

### 💻 Application installable (PWA)

- **Ajouté** :
  - HydroSphere s'installe comme application depuis Chrome, Edge et navigateurs dérivés (bouton « Installer » en bas
    de la barre latérale), depuis Safari (« Sur l'écran d'accueil », « Ajouter au Dock ») ou Chrome sur Android.
  - Fonctionnement **hors ligne** après une première ouverture : service worker `app/sw.js`, généré au build par
    `vite-plugins/pwa.ts` (sans dépendance), qui garde la page, les scripts (Web Worker d'import et décodeurs GeoTIFF
    compris), les styles, les polices latines, le manifeste et les icônes.
  - Manifeste `public/app/manifest.webmanifest` et icônes tirées du logo (`public/app/icons/`).
  - Annonce d'une nouvelle version, appliquée après fermeture de toutes les fenêtres.
  - `docs/guides/INSTALLATION.md` ; 7 tests (`pwa.test.ts`), 272 au total.
- **Modifié** : page de présentation (« Installable, utilisable hors ligne ») ; `docs/guides/PUBLICATION.md` (vérification
  du site publié, Hub'Eau et USGS compris).
- **Vérifié** (Chromium, build servi sous `/hydror/` comme sur GitHub Pages) : aucune erreur d'installabilité dans le
  manifeste ; 27 fichiers en cache ; hors ligne, rechargement de l'application, simulation GR4J et import d'un MNT
  GeoTIFF par le Web Worker ; annonce d'une nouvelle version ; bouton « Installer » (proposition du navigateur simulée,
  le navigateur sans interface ne la déclenche pas).
- **Non vérifié** : installation réelle sur un poste (Chrome, Edge, Safari), Firefox et Safari en général.
- **Non fait** : paquet de bureau (`.deb`, Tauri) ; à envisager seulement si un besoin apparaît.

### 🌐 Publication sur GitHub Pages

- **Ajouté** :
  - `.github/workflows/pages.yml` : à chaque pull request, `npm ci`, vérification TypeScript, tests et build ; à chaque
    fusion sur `main`, les mêmes vérifications puis la publication de `dist/` sur GitHub Pages. C'est la première
    intégration continue du dépôt.
  - `docs/guides/PUBLICATION.md` : activation de Pages, coût et limites, nom de domaine personnalisé.
- **Modifié** :
  - La page de présentation passe à la racine (`index.html`) ; l'application passe dans `app/` (`app/index.html`).
    En local : présentation sur http://localhost:3000/, application sur http://localhost:3000/app/.
  - `vite.config.ts` : `base: './'` (chemins relatifs) ; le même build fonctionne dans `…github.io/hydror/` comme à la
    racine d'un domaine.
- **Vérifié** : build servi sous `/hydror/` comme sur GitHub Pages : présentation, application, simulation GR4J et import
  d'un MNT GeoTIFF par le Web Worker, sans erreur ni ressource manquante.
- **Publié** le 30 décembre 2026 (PR nouhailler/hydror#14) sur https://nouhailler.github.io/hydror/ ; vérifié depuis le
  site publié : présentation, application, GR4J, réponses de Hub'Eau et de l'USGS au navigateur.

### 🌐 Page de présentation

- **Ajouté** : `presentation/index.html` et `presentation/style.css`, page de présentation statique (mêmes polices et teintes
  que l'application) : principes, écrans illustrés par des captures de bassins de démonstration synthétiques, sources et
  méthodes, résultats de validation mesurés (V5 à V6.5), limites, démarrage. Deuxième entrée du build Vite
  (`dist/presentation/`, puis racine du site depuis la publication sur GitHub Pages).
- **Corrigé** : description de `index.html` (aperçus de lien), qui citait une occupation du sol CORINE absente de
  l'application ; elle mentionne désormais les débits observés, GR4J et CemaNeige.
- **Non fait** : aucune mise en ligne (GitHub Pages n'est pas activé sur le dépôt).

### 🎯 V6.5 (en cours) — calage global SCE-UA et équifinalité (PR nouhailler/hydror#11)

- **Ajouté** :
  - `src/lib/models/sceua.ts` : optimiseur global SCE-UA (Duan, Sorooshian et Gupta, 1992, 1994).
    - m = 2n + 1 points par complexe, q = n + 1 par sous-complexe, α = 1, β = 2n + 1 ; mutation dans le plus petit hypercube contenant le complexe.
    - Générateur pseudo-aléatoire mulberry32 à graine fixe : un même calage donne toujours le même résultat.
    - Arrêt : progrès relatif du meilleur score < 1e-5 sur 10 brassages, population resserrée, ou plafond d'évaluations.
  - `calibrateGr4j` : option `method: 'sceua'` (avec `seed` et `complexes`, défaut : un complexe par paramètre), dans le même espace
    transformé et les mêmes bornes que la méthode locale. Plafond : 10 000 évaluations (GR4J seul), 20 000 (avec la neige).
    **La méthode locale reste la méthode par défaut** ; ses résultats sont inchangés.
  - Indicateur d'équifinalité (`nearOptimal`), pour les deux méthodes : nombre de jeux évalués à moins de 0,01 du meilleur score et
    étendue de chaque paramètre parmi eux. Ce n'est pas un intervalle d'incertitude.
  - Écran GR4J : sélecteur « Locale / Globale (SCE-UA) », ligne de méthode (graine, complexes, brassages, motif d'arrêt), bloc
    « Équifinalité » ; la note du scénario enregistré après un calage reprend la méthode.
  - Scripts `gr4j-sceua-echantillon.mts` et `gr4j-sceua-synthese.mts` : méthode locale contre SCE-UA (5 graines) sur l'échantillon
    CAMELS, reproductibilité, équifinalité, butées.
  - 11 tests (`sceua.test.ts`) : 265 tests au total.
- **Vérifié** :
  - Fonctions d'essai à minimum global connu : Goldstein-Price (5 graines sur 5), Hartmann à 6 dimensions, Rastrigin en dimension 2
    (au moins 18 graines sur 20).
  - Débits générés par GR4J avec des paramètres connus : paramètres retrouvés à ±3 % sans point de départ, KGE > 0,999, en
    1 000 à 3 000 simulations selon le nombre de complexes (2 à 6).
- **Non fait** :
  - Exécution des scripts sur les 644 bassins CAMELS, et rapport `reports/v6/CALAGE_GLOBAL.md` : **aucun résultat sur bassin réel**.
  - Comparaison avec `Calibration_Michel` d'airGR.
  - Parcours navigateur de l'écran GR4J avec SCE-UA.
- **Limite** : le calage SCE-UA bloque l'interface quelques secondes (pas encore de Web Worker).

### ❄️ V6.4 — CemaNeige couplé à GR4J, moteur 6.0.0 (PR nouhailler/hydror#9)

- **Ajouté** :
  - `src/lib/models/cemaneige.ts`, module neige CemaNeige (Valéry et al., 2014) dans la version d'airGR 1.7.9 :
    - bandes d'altitude découpées sur la courbe hypsométrique ;
    - gradients de pluie et de température de Valéry (2010) ;
    - part solide USACE ;
    - fonte degré-jour avec seuil et vitesse minimale.
    Non implémentés : hystérésis, fraction solide Hydrotel, glaciers.
  - Couplage dans `simulateGr4j` : bilan hydrique avec le stock de neige ; refus d'une lacune de température ; avertissement sans courbe hypsométrique.
  - Calage à 6 paramètres (X1 à X4, CNX1, CNX2), avec la grille de départ d'airGR pour la neige. Le calage de GR4J seul reste identique, à l'octet près, sur 3 bassins de contrôle.
  - Interface : carte « Module neige CemaNeige » de l'écran GR4J.
    - Activation si le forçage contient une température.
    - Réglages : CNX1, CNX2, 1 à 10 bandes, altitude des données.
    - La courbe hypsométrique vient des cellules du bassin délimité.
  - Résultats : stock de neige tracé, bilan avec la neige.
  - Sensibilité : CNX1, CNX2 et température ± 1 °C. Les scénarios et les exports CSV / JSON portent la configuration de neige.
  - Scripts :
    - `airgr-cemaneige-reference.R` et `airgr-cemaneige-recoupement.mts` ;
    - `gr4j-cemaneige-hypso.mts` (courbes hypsométriques sur le MNT Copernicus GLO-90) ;
    - `gr4j-cemaneige-echantillon.mts` et `gr4j-cemaneige-synthese.mts`.
  - 19 tests (`cemaneige.test.ts`, `cemaneigeAirgr.test.ts`, fixture de 128 kB sur un forçage ERA5-Land et une hypsométrie
    synthétique) : 254 tests au total.
- **Vérifié** :
  - Recoupement avec airGR 1.7.9 : 11 cas, 78 899 jours.
    - Écart maximal de 7,7e-7 mm/j sur le débit et de 1,3e-5 mm sur le stock de neige.
    - Cause : constantes 0,9 et 0,1 en simple précision dans airGR, vérifiée par contre-essai (écart ≤ 1e-13).
  - Mêmes 644 bassins CAMELS que la V6.2, une bande :
    - CemaNeige-GR4J est meilleur que GR4J seul en contrôle sur 517 bassins sur 644 ;
    - KGE de contrôle médian au-delà de 30 % de part nivale : 0,30 → 0,83 (91 bassins) ;
    - X4 en butée sur 20 j : 60 → 8 bassins.
  - Résultats et limites : `reports/v6/CEMANEIGE.md`.
- **Modifié** :
  - `ENGINE_VERSION` et `package.json` passent en 6.0.0.
  - Limites affichées : les bassins enneigés relèvent du module neige.
  - Guide `docs/guides/COMPARAISON.md`, `docs/ARCHITECTURE.md`, README, CONTEXT, rapports V5 annotés.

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
