# 🧭 HydroR — Contexte du projet, travail fait et travail restant

Document de reprise. Il décrit l'état du projet au **30 décembre 2026** : ce qui a été fait, les résultats mesurés, les
blocages rencontrés et **tout** ce qu'il reste à faire. Il sert à reprendre le travail d'une session à l'autre sans rien perdre.

---

## 1. 📌 Résumé en cinq lignes

- HydroR est un SIG hydrologique **local-first** : tout tourne dans le navigateur (React 19, TypeScript strict, Vite 6), sans
  serveur, sans compte, sans clé d'API.
- Le **moteur** est en version **6.0.0** (`ENGINE_VERSION`, `src/data/provenance.ts`) depuis la V6.4, qui ajoute le module neige
  **CemaNeige** couplé à GR4J.
- La **V6** porte sur la crédibilité scientifique : recoupement de GR4J avec airGR, 671 bassins américains, 36 bassins français,
  puis CemaNeige, recoupé avec airGR et validé sur 644 bassins.
- La **V6.5** (en cours) ajoute le **calage global SCE-UA** et un indicateur d'équifinalité ; le code est fusionné (PR
  nouhailler/hydror#11), la validation sur bassins réels reste à faire.
- Tout est **fusionné dans `main`** (dernière fusion de code : PR nouhailler/hydror#11, V6.5, le 23 décembre 2026).
- Le site est **publié sur GitHub Pages** (https://nouhailler.github.io/hydror/, PR nouhailler/hydror#14) : présentation à la
  racine, application dans `app/`, **installable et utilisable hors ligne** (PWA).
- La prochaine étape prioritaire reste la **pluie de bassin française SAFRAN**, bloquée par l'accès réseau à data.gouv.

## 2. 🗂️ Historique des versions et des PR

| Version | Contenu | PR | État |
|---|---|---|---|
| Prototype | Refonte du design (interface moderne adaptée à l'hydrologie), écrans d'analyse, rapports A4, finalisation de l'application | nouhailler/hydror#1 | ✅ Fusionnée |
| V4 (moteur 4.0.0) | Audit complet et consolidation : données qualifiées (aucune donnée fictive présentée comme réelle), hydrogramme corrigé (volume conservé, débit de base), catalogue de provenance, rapports avec version du moteur, 77 tests | nouhailler/hydror#2 | ✅ Fusionnée |
| V5 (moteur 5.0.0) | Import de MNT GeoTIFF, débits Hub'Eau / USGS, GR4J et ETP d'Oudin, comparaison observé / simulé, calage en deux périodes, sensibilité locale, scénarios, 229 tests, 13 rapports | nouhailler/hydror#3 | ✅ Fusionnée |
| V6.1 | Recoupement de GR4J avec airGR 1.7.9 : écart ≤ 1,04e-6 mm/j sur 14 cas, cause identifiée ; test de non-régression (235 tests) | nouhailler/hydror#4 | ✅ Fusionnée |
| V6.2 | GR4J sur 671 bassins CAMELS (États-Unis), pluie de bassin ERA5-Land, débits USGS : 644 bassins calés | nouhailler/hydror#5 | ✅ Fusionnée |
| Docs | Création de ce `CONTEXT.md`, mise à jour du README et du CHANGELOG | nouhailler/hydror#6 | ✅ Fusionnée |
| V6.3 | Bassins français, repli GHCN faute de SAFRAN : 36 bassins, pluie d'une station ou de 2 à 4 stations | nouhailler/hydror#7 | ✅ Fusionnée |
| Docs | README illustré (badges, icônes, sommaire), ce `CONTEXT.md` réécrit en entier, CHANGELOG découpé par sous-version | nouhailler/hydror#8 | ✅ Fusionnée |
| V6.4 (moteur 6.0.0) | Module neige CemaNeige couplé à GR4J : moteur, calage à 6 paramètres, intégration à l'écran GR4J, recoupement airGR (écart ≤ 7,7e-7 mm/j), validation sur 644 bassins CAMELS, 254 tests | nouhailler/hydror#9 | ✅ Fusionnée |
| Docs | V6.4 fusionnée (CONTEXT, CHANGELOG) | nouhailler/hydror#10 | ✅ Fusionnée |
| V6.5 (en cours) | Calage global SCE-UA (option, la méthode locale reste par défaut), indicateur d'équifinalité, sélecteur dans l'écran GR4J, scripts de validation CAMELS (non exécutés), 265 tests | nouhailler/hydror#11 | ✅ Fusionnée |
| Docs | V6.5 dans README, CONTEXT, CHANGELOG | nouhailler/hydror#12 | ✅ Fusionnée |
| Site | Page de présentation (captures du bassin de démonstration, chiffres de validation mesurés) | nouhailler/hydror#13 | ✅ Fusionnée |
| Site | Publication sur GitHub Pages : présentation à la racine, application dans `app/`, chemins relatifs, workflow de vérification et de publication (première intégration continue) | nouhailler/hydror#14 | ✅ Fusionnée, publiée |
| Site | Application installable (PWA) : manifeste, icônes, service worker généré au build, hors ligne, annonce de nouvelle version, 272 tests | nouhailler/hydror#15 | ✅ Fusionnée |

Toutes les fusions ont été faites à la demande explicite de l'utilisateur.

## 3. ✅ Ce qui a été fait, en détail

### 3.1 Application (V4 et V5)

| Domaine | Fonctionnalités | Où |
|---|---|---|
| ⛰️ Terrain | Priority-Flood + ε, D8, accumulation, Strahler, pentes de Horn (dx ≠ dy), HAND ; grilles W × H quelconques et masques NoData | `src/lib/hydro.ts` |
| 🗻 Import de MNT | GeoTIFF projetés, géographiques et Web Mercator ; unités m, ft, ftUS ; NoData ; contrôles de plausibilité ; agrégation et découpe ; plafond de 1 048 576 cellules ; estimation de la mémoire ; analyse dans un Web Worker ; stockage IndexedDB ; exutoire sur la carte ; détection d'un bassin tronqué | `src/lib/dem/` |
| 📡 Débits observés | Connecteurs Hub'Eau Hydrométrie v2 et USGS Water Data OGC API ; projections Lambert, Mercator transverse et Albers sans bibliothèque ; recherche dans l'emprise, fiche, chronique avec lacunes, validation du producteur ; cache local, hors ligne ; exports CSV / JSON ; exutoire placé à une station et recalé par la surface publiée | `src/lib/obs/` |
| 💧 GR4J | Formulation airGR, bilan hydrique contrôlé à chaque simulation, ETP d'Oudin, import CSV pluie / ETP ou température (sans comblement des lacunes), forçage synthétique étiqueté | `src/lib/models/gr4j.ts`, `forcing.ts`, `simulation.ts` |
| ❄️ CemaNeige (V6.4) | Neige degré-jour par bandes d'altitude (1 à 10, sur la courbe hypsométrique du bassin délimité), gradients de Valéry (2010), part solide USACE, version airGR sans hystérésis ; activable si le forçage contient une température ; calage à 6 paramètres ; sensibilité (CNX1, CNX2, T ± 1 °C), scénarios et exports avec la neige | `src/lib/models/cemaneige.ts`, `simulation.ts`, `calibration.ts`, `src/components/model/SnowPanel.tsx` |
| 📈 Comparaison et calage | NSE, KGE (r, α, β), RMSE, MAE, biais, PBIAS, refusés si données insuffisantes (365 paires, 70 % de couverture) ; référence « régime moyen » ; maximums annuels, volumes, régime ; calage criblage 3⁴ puis Hooke–Jeeves (et Nelder–Mead), test en deux périodes | `src/lib/models/metrics.ts`, `calibration.ts` |
| 🎯 Calage global (V6.5) | SCE-UA (Duan et al., 1994) en option (`method: 'sceua'`), graine fixe (mulberry32), un complexe par paramètre, arrêt sur stagnation (1e-5 sur 10 brassages), resserrement ou plafond (10 000 évaluations, 20 000 avec la neige) ; jeux quasi optimaux (score à 0,01 du meilleur) pour les deux méthodes ; sélecteur « Locale / Globale (SCE-UA) » et bloc « Équifinalité » dans l'écran GR4J | `src/lib/models/sceua.ts`, `calibration.ts`, `src/components/model/ComparePanels.tsx` |
| 🎚️ Sensibilité | Locale, un facteur à la fois (paramètres, état initial, pluie, ETP), non probabiliste | `src/lib/models/sensitivity.ts` |
| 🧪 Scénarios | Enregistrer, dupliquer, recharger, comparer (4 au plus), exporter ; facteurs pluie / ETP étiquetés comme hypothèses | écran GR4J |
| 🌧️ Crues (V4) | Méthode rationnelle, Montana, abattement, hydrogramme gamma, HAND + Manning, avertissement hors domaine | `src/lib/flood.ts` |
| 🏷️ Provenance | Statuts `reelle`, `importee`, `calculee`, `hypothese`, `synthetique`, `procedurale`, `indisponible`, `non_verifiee` ; validation `validee`, `provisoire`, `brute` | `src/data/provenance.ts` |
| 📄 Rapports et exports | Rapport A4 (méthode rationnelle), PNG/SVG/GeoJSON/CSV/JSON, version du moteur dans chaque export | `src/lib/export.ts`, `reportData.ts` |

Bornes de calage (`CALIBRATION_BOUNDS`) : X1 [10, 5 000] mm, X2 [−10, 10] mm, X3 [1, 2 000] mm, X4 [0,5, 20] j ; avec la
neige, CNX1 [0, 1] et CNX2 [0,1, 30] mm/°C/j. Plafond d'évaluations : 1 500 (GR4J seul), 2 500 (avec la neige).

### 3.2 Validation (V5 et V6), résultats mesurés

Protocole commun : calage KGE sur **2002–2012**, contrôle sur **2013–2023**, mise en route de 365 jours, comparaison à un
jeu de paramètres médians.

| Étape | Données | Résultats | Rapport |
|---|---|---|---|
| **V5 — MNT** | 6 bassins sur la tuile Copernicus GLO-30 | Surfaces délimitées de −3,6 % à +4,5 % de la surface publiée | `reports/v5/IMPORT_MNT.md` |
| **V5 — 5 bassins réels** | Pluie et température GHCN d'une station synoptique, débits Hub'Eau (Flume, Seiche, Meu, Elorn, Brenne ; la Choisille n'a aucun débit publié) | NSE de contrôle de 0,67 à 0,89, au-dessus de la référence « régime moyen » ; **volume sous-estimé** de −3,9 % à −19,4 % | `reports/v5/COMPARAISON_OBSERVATIONS.md` |
| **V6.1 — airGR** | airGR 1.7.9 compilé depuis le miroir GitHub `cran/airgr` ; jeu L0123001 et les 5 bassins ; 14 cas, 115 056 jours | Écart max 1,04e-6 mm/j sur le débit. Cause : coefficient 0,9 en simple précision dans airGR (contre-test `Math.fround` : 8e-14). Calages KGE et NSE : même optimum à 1e-4 près. Moteur **non modifié** | `reports/v6/RECOUPEMENT_AIRGR.md` |
| **V6.2 — CAMELS** | 671 bassins, pluie et température ERA5-Land (Caravan-MultiMet), débits USGS par le connecteur de l'application | 644 calés (27 sans assez de débits en contrôle). KGE de contrôle médian : **0,61** dans le domaine visé (part nivale < 15 %, 10–5 000 km², 411 bassins), 0,68 en climat humide (96 % ≥ 0,5), 0,22 en aride, 0,30 au-delà de 30 % de neige. PBIAS signé médian +2,9 %, β 1,03. Corrélation de Spearman KGE / aridité −0,65. X4 sur 20 j dans 60 bassins (tous nivaux), X4 sur 0,5 j dans 62, X2 sur ±10 dans 51. ETP Oudin / Penman-Monteith : 0,92 en médiane | `reports/v6/ECHANTILLON_ELARGI.md`, `echantillon_camels_resultats.csv` |
| **V6.4 — CemaNeige** | Recoupement avec `RunModel_CemaNeigeGR4J` d'airGR 1.7.9 : 11 cas (jeu L0123002, 1 à 10 bandes, cas extrêmes ; 3 bassins CAMELS), 78 899 jours. Validation : mêmes 644 bassins CAMELS que la V6.2, une bande ; 215 bassins à part nivale ≥ 15 % à cinq bandes (courbe hypsométrique Copernicus GLO-90, délimitation par `analyzeDem`) | Écart max 7,7e-7 mm/j (constantes 0,9 et 0,1 en simple précision dans airGR, contre-essai ≤ 1e-13). Contrôle : CemaNeige-GR4J meilleur que GR4J seul sur 517 / 644 ; KGE médian **0,30 → 0,83** au-delà de 30 % de neige (91 bassins), 0,20 → 0,86 au-delà de 50 % ; sans effet sous 5 % ; 8 pertes ≥ 0,05, presque toutes en climat aride (surajustement). X4 sur 20 j : 60 → 8. CNX1 bute sur 0 dans un tiers des bassins. Cinq bandes contre une : +0,002 en médiane (p = 0,0006), sans portée pratique avec ERA5-Land | `reports/v6/CEMANEIGE.md`, `cemaneige_camels_resultats.csv` |
| **V6.3 — France, repli GHCN** | 2 090 sites Hub'Eau éligibles (STANDARD, influence 1, 10–5 000 km², exutoire < 700 m) ; 49 pluviomètres GHCN indépendants ; 61 sites avec ≥ 2 stations dans R = 15 km + 2·√(S/π) ; 36 calés (25 sans assez de débits) | KGE de contrôle médian **0,73** (station la plus proche) → **0,75** (moyenne 1/d² de 2 à 4 stations) ; multi meilleur sur 30 / 36 (test du signe p = 7·10⁻⁵) ; gros gains dans les Causses et Cévennes (Dourbie 0,50 → 0,77) ; **volume inchangé** (\|PBIAS\| ≈ 9 %, 18 / 18) ; aucun des 5 bassins V5 éligible | `reports/v6/FRANCE_GHCN.md`, `france_ghcn_resultats.csv` |

**Constat transversal.** Avec une pluie de bassin (V6.2), le volume n'est pas biaisé en médiane. Avec une pluie ponctuelle
française (V5, V6.3), il est sous-estimé et plusieurs pluviomètres ne le corrigent pas. Cela suggère un effet de la pluie,
**sans le démontrer** : pays, sources et bassins diffèrent. Seule SAFRAN permettra de trancher.

### 3.3 Qualité

- `npm run lint` (tsc strict) : propre.
- `npm test` : **272 tests** réussis (16 fichiers de test dans `src/__tests__/`), dont `pwa.test.ts`, `sceua.test.ts` (V6.5), `gr4jAirgr.test.ts` (fixture airGR de 89 kB)
  et `cemaneigeAirgr.test.ts` (fixture airGR de 128 kB, forçage ERA5-Land et hypsométrie synthétique).
- `npm run build` : OK. Bundle principal de 622 kB (non découpé par écran).
- V6.5 : SCE-UA vérifié sur des fonctions d'essai à minimum connu (Goldstein-Price, Hartmann 6, Rastrigin 2D) et sur des débits
  synthétiques (paramètres retrouvés sans point de départ) ; **pas encore de parcours navigateur** avec SCE-UA.
- V6.4 : parcours navigateur de l'écran GR4J avec la neige (activation, bandes, simulation, stock tracé, export CSV, sensibilité,
  persistance après rechargement) exécuté hors du dépôt, sans erreur de console.
- Intégration continue depuis la publication sur GitHub Pages (`.github/workflows/pages.yml`) : lint, tests et build à chaque PR,
  puis publication à chaque fusion sur `main`. Les 125 parcours navigateur de la V5 (Playwright) ont été exécutés hors du dépôt.

## 4. 🚧 Blocages et contraintes connus

| Sujet | Constat | Conséquence |
|---|---|---|
| SAFRAN / SIM2 | L'hôte `object.files.data.gouv.fr` a été ajouté à l'environnement cloud, mais le proxy répond **502 (connect unreachable)**, essais les 21 et 22 décembre 2026 | Pas de pluie de bassin française ; repli GHCN (V6.3) |
| Fichiers locaux | Aucun dossier de l'ordinateur de l'utilisateur n'était partagé avec la session (Remote Control) | Impossible de lire des fichiers SIM2 téléchargés à la main |
| Caravan-MultiMet | Aucun bassin français (ni CAMELS-FR, ni station GRDC française trouvée) | Pas de pluie ERA5-Land de bassin pour la France par ce biais |
| CRAN | Non joignable ; airGR compilé depuis le miroir GitHub `cran/airgr` avec R et gfortran | À refaire dans chaque nouvel environnement |
| hydrogr | L'exécution d'un binaire téléchargé a été refusée en V5 | Le recoupement s'est fait avec airGR (R) |
| Hub'Eau | Le code `influence_generale_site` = 1 est lu comme « nulle ou faible » (Sandre 104), libellé **non vérifié** ; de nombreux sites n'ont aucun débit publié sur 2001–2023 | Sélection à prendre avec précaution |
| USGS | Le service historique `nwis/dv` doit s'arrêter le 22/02/2027 ; le connecteur utilise déjà l'OGC API | Le contrôle croisé de `connecteurs.mts` cessera de fonctionner |
| Données téléchargées | Non versionnées (GHCN ≈ 250 Mo, Caravan, caches USGS / Hub'Eau) ; elles étaient dans le dossier temporaire de la session | À retélécharger : les scripts gèrent leur propre cache |

Hôtes réseau utilisés par les scripts : `hubeau.eaufrance.fr`, `api.waterdata.usgs.gov`, `waterservices.usgs.gov`,
`noaa-ghcn-pds.s3.amazonaws.com`, `storage.googleapis.com` (Caravan), `copernicus-dem-30m.s3.amazonaws.com`,
`copernicus-dem-90m.s3.amazonaws.com` (courbes hypsométriques V6.4, ≈ 1,7 Go de tuiles pour 224 bassins), et
`object.files.data.gouv.fr` (SIM2, injoignable).

## 5. 📜 Règles du projet (à respecter à chaque étape)

- Ne pas réécrire l'application ; ne pas supprimer une fonctionnalité existante ; ne pas remplacer un composant sans
  justification technique ; ne pas créer une deuxième implémentation d'une fonctionnalité déjà présente.
- Ni backend obligatoire, ni compte utilisateur, ni service cloud obligatoire, ni dépendance inutile : l'application reste
  local-first.
- Ne jamais présenter une donnée synthétique comme réelle, ni un calcul théorique comme une validation scientifique.
- Ne consigner dans les rapports que des résultats **mesurés** ; dire ce qui n'a pas été testé ; ne pas masquer les limites des
  méthodes ; ne pas annoncer une fonctionnalité comme terminée sans test.
- HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision de sécurité : ne jamais écrire le
  contraire.
- Les scripts de `scripts/validation/` s'exécutent hors de l'application ; leurs données ne sont pas versionnées.
- Ne pas sauter ni désactiver de test pour faire passer une vérification.
- Avant chaque fusion : `npm run lint`, `npm test`, `npm run build`. Fusionner uniquement à la demande de l'utilisateur.
- Documentation, rapports et messages en français.

## 6. 🗺️ Travail restant — tout ce qu'il faudra faire

La liste avec complexité et valeur est aussi dans `reports/v5/ROADMAP_V6.md`. Ordre proposé :

### 6.1 Priorité haute : crédibilité scientifique

1. 🇫🇷 **Pluie de bassin française SAFRAN (SIM2)** — l'étape suivante.
   - Source : fichiers quotidiens SIM2 de Météo-France sur data.gouv (grille de 8 km : pluie, neige, température, ETP).
   - Accès : réessayer `object.files.data.gouv.fr` depuis une nouvelle session ; sinon, l'utilisateur télécharge les fichiers et
     partage un dossier avec la session (Remote Control), ou les dépose ailleurs.
   - Contour de chaque bassin pour moyenner la grille : le délimiter avec le moteur de terrain d'HydroR sur le MNT Copernicus
     GLO-30 (comme `mnt-copernicus.mts`), à l'exutoire Hub'Eau, et vérifier la surface obtenue contre `surface_bv`.
   - Bassins : d'abord les **36 bassins de la V6.3** (comparaison directe SAFRAN / GHCN mono / GHCN multi), puis les 5 bassins de
     la V5, puis l'ensemble des 2 090 sites éligibles disposant de débits.
   - Même protocole (calage 2002–2012, contrôle 2013–2023), débits par le connecteur Hub'Eau de l'application.
   - Question à trancher : le volume sous-estimé en France vient-il de la pluie ponctuelle ?
   - Utiliser aussi l'ETP SAFRAN pour comparer à l'ETP d'Oudin.
2. ❄️ **CemaNeige : fait en V6.4** (`reports/v6/CEMANEIGE.md`). Reste à faire :
   - **contrôler la neige simulée**, pas seulement le débit : équivalent en eau SNOTEL (stations NRCS) ou couverture MODIS, sur
     les bassins CAMELS nivaux ;
   - variante à **hystérésis** (4 paramètres de neige, `CemaNeigeHyst` d'airGR), si le contrôle de la neige le justifie ;
   - bassins de montagne **français** (Alpes, Pyrénées) avec SAFRAN, qui fournit pluie et neige séparées ;
   - examiner CNX1 en butée sur 0 (un tiers des bassins) et les 8 bassins à X4 = 20 j ;
   - ne pas activer la neige par défaut sur un bassin sans neige : le modèle à 6 paramètres ne contient pas GR4J seul.
3. 🎯 **Calage global : code fait en V6.5**, validation à faire.
   - Exécuter `gr4j-sceua-echantillon.mts` (mode `gr4j`, 5 graines, puis mode `neige`, 3 graines) sur les bassins CAMELS, en
     4 lots parallèles, puis `gr4j-sceua-synthese.mts` ; écrire `reports/v6/CALAGE_GLOBAL.md` avec les résultats **mesurés** :
     gain de KGE de calage et de contrôle face à la méthode locale, reproductibilité entre graines, équifinalité, butées.
   - Prérequis : forçages (`caravan-extraction.py`) et `resultats.json` de `gr4j-echantillon.mts` (V6.2), à régénérer dans
     chaque nouvel environnement (≈ 3 min de téléchargement, ≈ 10 min de calage local).
   - Choisir alors s'il faut changer la méthode par défaut et passer `ENGINE_VERSION` en 6.1.0 (non fait : la méthode par défaut
     est inchangée).
   - Paramètres sur les bornes en V6.2 : X4 = 0,5 j (62 bassins), X2 = ±10 (51), X4 = 20 j (60) ; en V6.3 : X1 = 5 000 mm sur
     l'Essonne.
   - Comparer l'optimum avec `Calibration_Michel` d'airGR ; réexaminer les bornes.
4. 🧪 **Robustesse du protocole.**
   - Autres découpages de périodes (inversion calage / contrôle, split-sample différentiel) ; les régimes arides se transposent
     mal (KGE médian 0,22) : la V6.2 a montré que le débit moyen 2013–2023 y valait 21 à 44 % de celui de 2002–2012.
   - ETP Penman-Monteith en entrée (le rapport Oudin / PM vaut 0,92 en médiane, 0,66 au 10e centile).
   - Critères NSE, KGE, KGE sur racine ou log des débits.
5. 🌡️ **Recoupement de l'ETP d'Oudin** avec `PE_Oudin` d'airGR (non fait en V6.1).
6. 🎲 **Incertitude probabiliste** justifiée (GLUE ou bayésien, lois documentées), après les points précédents, dans un Worker.
7. 🌍 Facultatif : autres échantillons (CAMELS-GB, CAMELS-BR…) si une pluie de bassin est accessible.

### 6.2 Robustesse et ergonomie de l'application

- ⚙️ **Calage dans un Web Worker**, avec progression et annulation : l'interface se fige pendant le calage (≈ 1 s pour 10 ans,
  ≈ 5 s pour 50 ans en méthode locale ; plusieurs secondes de plus avec SCE-UA, d'où une priorité accrue depuis la V6.5).
- 💻 **Installer l'application sur un vrai poste** (Chrome ou Edge, Safari) et vérifier le hors-ligne après installation ;
  seul un navigateur sans interface l'a vérifié. Domaine personnalisé facultatif (`docs/guides/PUBLICATION.md`).
- 📄 **Résultats GR4J dans le rapport A4** (forçage et configuration figés dans le rapport).
- 🔁 **Réimport** des scénarios (JSON) et des comparaisons : seul l'export existe.
- 🤖 **Parcours navigateur versionnés** (Playwright, données de test légères), à ajouter à l'intégration continue existante (GitHub Actions :
  lint, tests, build).
- 📦 **Découpage du bundle** par écran (import dynamique) : bundle principal de 605 kB.
- 🧠 Mesure de la mémoire du navigateur sur plusieurs tuiles et plusieurs machines (facteur 2 à 3 établi sur une seule mesure).
- ♿ **Accessibilité** (clavier, lecteur d'écran, contrastes) : non testée.
- 🔢 `ENGINE_VERSION` et `package.json` sont en 6.0.0 depuis la V6.4 ; les changer à nouveau seulement si le moteur change
  (hystérésis…). La V6.5 ajoute SCE-UA en option sans changer la méthode par défaut : version laissée en 6.0.0, à revoir à la fin de
  sa validation.
- ❄️ Écran GR4J : la courbe hypsométrique des bassins de démonstration est celle du relief synthétique ; le module neige y
  reste une démonstration.

### 6.3 Extensions (plus tard)

- 🧩 Mosaïque de tuiles MNT (le plafond de cellules reste nécessaire).
- 🌿 Sous-bassins (plusieurs exutoires, bilans par sous-bassin).
- 🌐 Autres producteurs de débits (Europe, Canada), API publiques sans clé.
- 📦 Paquet de bureau (`.deb`, `.AppImage`, Tauri) : seulement si l'application installable (PWA) ne suffit pas (poste géré
  par `apt`, accès direct aux fichiers). Le moteur web de Linux (WebKitGTK) imposerait de refaire les parcours navigateur.
- ⏱️ Débits instantanés et hauteurs (Hub'Eau temps réel) : demanderait un pas horaire ; hors objet tant que HydroR ne fait pas
  d'alerte.
- 🌧️ Scénarios d'épisodes (pluie de projet injectée dans un forçage), en séparant strictement hypothèse et observation.

### 6.4 À ne pas faire sans démonstration préalable

- Présenter des projections climatiques à partir de facteurs uniformes.
- Ajouter plusieurs modèles pluie–débit pour multiplier les fonctionnalités.
- Introduire un backend ou un compte.
- Communiquer une aptitude à l'alerte de crue ou aux études réglementaires.

## 7. 🔧 Reprendre le travail

Branche de développement : `claude/epic-sagan-08zuqo` (à jour avec `main`).

### 7.1 Scripts de validation

| Script | Rôle | Prérequis |
|---|---|---|
| `connecteurs.mts` | Contrôle des connecteurs Hub'Eau et USGS sur les services réels | Réseau |
| `mnt-copernicus.mts` | Surfaces délimitées sur une tuile Copernicus GLO-30 contre `surface_bv` | Tuile GLO-30 (≈ 45 Mo) |
| `usgs-surfaces.mts` | Unité de `drainage_area` USGS | Tuile GLO-30 N46W116 |
| `perf-analyse.mts`, `perf-modeles.mts` | Mesures de performance | Aucun réseau |
| `gr4j-reel.mts` | 5 bassins français de la V5 (GHCN + Hub'Eau) | `hubeau.eaufrance.fr`, bucket NOAA GHCN |
| `airgr-reference.R`, `airgr-recoupement.mts` | Recoupement avec airGR | R ≥ 4, gfortran, airGR depuis `cran/airgr` |
| `caravan-extraction.py` | Forçages ERA5-Land des 671 bassins CAMELS | Python 3, numpy, numcodecs ; `storage.googleapis.com` |
| `gr4j-echantillon.mts`, `gr4j-echantillon-synthese.mts` | Calage, contrôle et synthèse CAMELS | `api.waterdata.usgs.gov` |
| `gr4j-france-ghcn.mts`, `gr4j-france-ghcn-synthese.mts` | Bassins français, pluie GHCN mono / multi | `hubeau.eaufrance.fr`, `noaa-ghcn-pds.s3.amazonaws.com` ; ≈ 2 min |
| `airgr-cemaneige-reference.R`, `airgr-cemaneige-recoupement.mts` | Recoupement de CemaNeige-GR4J avec airGR ; régénère la fixture du test | R, airGR 1.7.9 ; dossier CAMELS de la V6.2 |
| `gr4j-cemaneige-hypso.mts` | Courbes hypsométriques des bassins CAMELS nivaux (GLO-90, `analyzeDem`) | `copernicus-dem-90m.s3.amazonaws.com` ; ≈ 17 min |
| `gr4j-cemaneige-echantillon.mts`, `gr4j-cemaneige-synthese.mts` | CemaNeige-GR4J sur l'échantillon CAMELS, 1 ou 5 bandes, et synthèse | Dossier CAMELS de la V6.2 (sans réseau) ; ≈ 20 min pour 644 bassins |
| `gr4j-sceua-echantillon.mts`, `gr4j-sceua-synthese.mts` | V6.5 : méthode locale contre SCE-UA (plusieurs graines), GR4J seul ou avec la neige, lots parallèles, et synthèse (Markdown, CSV) | Dossier CAMELS de la V6.2 (sans réseau) ; **non encore exécutés** |

Exécution : `npx tsx scripts/validation/<script>.mts <arguments>` (voir l'en-tête de chaque script).

### 7.2 Rapports de référence

- `reports/v5/LIMITES_SCIENTIFIQUES.md` : ce que l'outil démontre et ne démontre pas.
- `reports/v5/VALIDATION_MODELES.md` : formulation de GR4J et vérifications.
- `reports/v5/ROADMAP_V6.md` : feuille de route avec complexité et valeur.
- `reports/v6/RECOUPEMENT_AIRGR.md`, `ECHANTILLON_ELARGI.md`, `FRANCE_GHCN.md`, `CEMANEIGE.md` : résultats de la V6.
- `docs/guides/COMPARAISON.md` : utilisation du calage local ou SCE-UA et lecture du bloc « Équifinalité » (V6.5).

### 7.3 À mettre à jour à chaque étape

`CONTEXT.md` (ce fichier), `CHANGELOG.md`, `README.md`, `reports/v5/ROADMAP_V6.md` et `reports/v5/LIMITES_SCIENTIFIQUES.md`.
