# HydroR — Contexte du projet et travail restant

Document de reprise. Il décrit l'état du projet au **22 décembre 2026** et ce qu'il reste à faire. Il sert à reprendre le
travail d'une session à l'autre.

## 1. Où en est le projet

| Version | Contenu | État |
|---|---|---|
| V4 | Audit et consolidation : bassins de démonstration synthétiques, méthode rationnelle, rapports A4 | Fusionnée (PR nouhailler/hydror#2) |
| V5 (moteur 5.0.0) | Import de MNT GeoTIFF, débits Hub'Eau / USGS, GR4J et ETP d'Oudin, comparaison, calage, sensibilité, scénarios | Fusionnée (PR nouhailler/hydror#3) |
| V6.1 | Recoupement de GR4J avec airGR 1.7.9 : écart ≤ 1,04e-6 mm/j sur 14 cas, cause identifiée (coefficient 0,9 en simple précision dans airGR) | Fusionnée (PR nouhailler/hydror#4) |
| V6.2 | GR4J sur 671 bassins CAMELS (États-Unis), pluie de bassin ERA5-Land, débits USGS : 644 bassins calés, KGE de contrôle médian 0,61 dans le domaine visé | Fusionnée (PR nouhailler/hydror#5) |
| V6.3 | Bassins français, repli GHCN faute de SAFRAN : 36 bassins calés avec la pluie de la station la plus proche et avec une moyenne de 2 à 4 stations. Le multi-stations améliore le KGE sur 30 bassins sur 36 (+0,01 en médiane), pas le volume | PR à ouvrir ou ouverte sur `claude/eager-wright-g16q7j`, **non fusionnée** |

Le moteur n'a pas changé depuis la 5.0.0 (`ENGINE_VERSION`). La V6 ajoute des scripts de validation, un test de
non-régression (`src/__tests__/gr4jAirgr.test.ts`) et des rapports (`reports/v6/`).

**Vérifications à la dernière mise à jour :**

- `npm run lint` : propre ;
- `npm test` : 235 tests réussis ;
- `npm run build` : OK.

Aucune intégration continue n'est configurée sur le dépôt.

## 2. Règles du projet (rappel)

- Ne pas réécrire l'application ; ne pas supprimer une fonctionnalité existante ; ne pas créer une deuxième implémentation
  d'une fonctionnalité déjà présente.
- Ni backend obligatoire, ni compte utilisateur, ni dépendance inutile : l'application reste local-first.
- Ne jamais présenter une donnée synthétique comme réelle, ni un calcul théorique comme une validation scientifique.
- Ne consigner dans les rapports que des résultats mesurés ; dire ce qui n'a pas été testé.
- HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision de sécurité.
- Les scripts de `scripts/validation/` s'exécutent hors de l'application. Les données qu'ils téléchargent ne sont pas versionnées.

## 3. Travail restant

La liste complète, avec complexité et valeur, est dans `reports/v5/ROADMAP_V6.md`. Ordre proposé pour la suite :

### Priorité haute : crédibilité scientifique

1. ~~Fusionner la PR V6.2~~ : fait le 22 décembre 2026.
2. **Bassins français dans l'échantillon élargi.** Il faut une pluie de bassin française.
   - Source visée : la réanalyse SAFRAN (fichiers quotidiens SIM2 de Météo-France, publiés sur data.gouv, grille de 8 km, pluie,
     neige, température, ETP).
   - Blocage les 21 et 22 décembre 2026 : l'hôte `object.files.data.gouv.fr` a été ajouté à l'environnement, mais il est resté
     injoignable (erreur 502 du proxy). À réessayer dans une nouvelle session, ou partir de fichiers SIM2 téléchargés par
     l'utilisateur et partagés avec la session (Remote Control).
   - *Repli fait en V6.3* (`reports/v6/FRANCE_GHCN.md`) : pluie GHCN d'une ou plusieurs stations sur 36 bassins. Il ne remplace
     pas SAFRAN : 49 stations indépendantes seulement, moyenne autour de l'exutoire et non sur le bassin. Ces 36 bassins serviront
     de comparaison directe quand SAFRAN sera disponible.
   - Il faudra aussi le contour de chaque bassin pour moyenner la grille. Option possible : le délimiter avec le moteur de terrain
     d'HydroR sur le MNT Copernicus GLO-30 (déjà utilisé en V5), à l'exutoire de la station Hub'Eau.
   - Débits : connecteur Hub'Eau de l'application ; même protocole que la V6.2 (calage 2002–2012, contrôle 2013–2023).
3. **Pluie de bassin plutôt que ponctuelle** sur les 5 bassins de la V5. Le point 2 y répond pour la France. La V6.2 montre
   qu'avec une pluie de bassin, le volume n'est pas biaisé en médiane, sans le démontrer pour la France. En V6.3, plusieurs
   pluviomètres GHCN autour de l'exutoire ne corrigent pas le volume (|PBIAS| plus faible sur 18 bassins sur 36) ; aucun des 5
   bassins de la V5 n'a deux stations assez proches.
4. **CemaNeige couplé à GR4J.** La V6.2 en confirme le besoin :
   - KGE de contrôle médian de 0,30 au-delà de 30 % de part nivale ;
   - X4 bute sur 20 jours dans 60 bassins, tous nivaux.
   - Données : température journalière (déjà lue) et hypsométrie (déjà calculée par le MNT).
   - airGR (`RunModel_CemaNeigeGR4J`) peut servir de référence de recoupement, comme en V6.1.
5. **Calage global** (SCE-UA ou départs multiples) et étude de l'équifinalité. La V6.2 trouve des paramètres sur les bornes :
   X4 sur 0,5 j dans 62 bassins, X2 sur ±10 dans 51 bassins.
6. **Robustesse du protocole** : autres découpages de périodes, ETP Penman-Monteith en entrée, critères NSE et KGE. Les
   régimes arides se transposent mal entre périodes (KGE médian de 0,22 en contrôle).
7. **Recoupement de l'ETP d'Oudin** avec `PE_Oudin` d'airGR (non fait en V6.1).
8. Incertitude probabiliste justifiée (GLUE ou bayésien), après les points précédents.

### Robustesse et ergonomie

- **Calage dans un Web Worker**, avec progression et annulation : l'interface se fige pendant le calage (environ 1 s pour
  10 ans, 5 s pour 50 ans).
- Résultats GR4J dans le rapport A4.
- Réimport des scénarios (JSON) et des comparaisons.
- Parcours navigateur versionnés dans le dépôt et intégration continue (GitHub Actions).
- Découpage du bundle par écran (bundle principal de 605 kB).
- Accessibilité (clavier, lecteur d'écran, contrastes).

### Extensions (plus tard)

Mosaïque de tuiles MNT, sous-bassins, autres producteurs de débits, scénarios d'épisodes. Voir ROADMAP_V6 § 3 et ce qu'il ne
faut pas faire sans démonstration préalable (§ 4).

## 4. Reprendre le travail

Branche de développement : `claude/eager-wright-g16q7j`.

Scripts de validation de la V6 et prérequis :

| Script | Rôle | Prérequis |
|---|---|---|
| `scripts/validation/airgr-reference.R`, `airgr-recoupement.mts` | Recoupement avec airGR | R ≥ 4, gfortran, airGR compilé depuis le miroir GitHub `cran/airgr` (CRAN non joignable) |
| `scripts/validation/caravan-extraction.py` | Forçages ERA5-Land des 671 bassins CAMELS | Python 3, numpy, numcodecs ; accès à `storage.googleapis.com` |
| `scripts/validation/gr4j-echantillon.mts`, `gr4j-echantillon-synthese.mts` | Calage, contrôle et synthèse sur l'échantillon | Accès à `api.waterdata.usgs.gov` |
| `scripts/validation/gr4j-reel.mts` | 5 bassins français de la V5 (GHCN + Hub'Eau) | Accès à `hubeau.eaufrance.fr` et au bucket NOAA GHCN |

Rapports de référence :

- `reports/v5/LIMITES_SCIENTIFIQUES.md` : ce que l'outil démontre et ne démontre pas ;
- `reports/v5/VALIDATION_MODELES.md` : formulation de GR4J et vérifications ;
- `reports/v6/RECOUPEMENT_AIRGR.md` : recoupement avec airGR ;
- `reports/v6/ECHANTILLON_ELARGI.md` : échantillon élargi.
