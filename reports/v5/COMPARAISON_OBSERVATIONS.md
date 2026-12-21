# HydroR V5 — Comparaison observations / simulations (V5.4)

Statut : **implémenté, testé (tests unitaires + parcours navigateur), confronté à 5 bassins réels**.
Ce rapport ne contient que des résultats effectivement calculés ; chaque chiffre provient
soit de `npm test`, soit du parcours `e2e/compare.cjs`, soit du script
`scripts/validation/gr4j-reel.mts` exécuté pendant l'étape E.

> HydroR n'est pas un outil d'étude réglementaire, d'alerte crue ni d'aide à une décision de
> sécurité. Les indicateurs décrits ici mesurent l'accord entre une simulation et une série
> observée **sur une période donnée** ; ils ne valident pas le modèle hors de cette période,
> hors de ce bassin, ni pour un usage particulier.

## 1. Ce qui a été ajouté

| Élément | Fichier | Rôle |
|---|---|---|
| Alignement et indicateurs | `src/lib/models/metrics.ts` | appariement par date, NSE, KGE (r, α, β), RMSE, MAE, biais, PBIAS, référence « régime moyen », pointes annuelles, volumes, régime mensuel, textes d'aide (`METRIC_DOCS`) |
| Calage | `src/lib/models/calibration.ts` | optimisation de X1–X4 sur KGE ou NSE, test en deux périodes |
| Interface | `src/components/model/ComparePanels.tsx`, `src/state/ModelState.tsx` | carte « Comparaison » de l'écran GR4J : graphique superposé, indicateurs, volumes, pointes, régime, exports, calage |
| Exports | `src/lib/export.ts` | CSV (`date;debit_observe_m3s;debit_simule_m3s;ecart_m3s`, en-tête `#` avec indicateurs et provenance) et JSON (`hydror-comparaison`, statut `reelle` pour l'observation, `calculee` pour la simulation) |
| Tests | `src/__tests__/compare.test.ts` | 15 tests |
| Validation réelle | `scripts/validation/gr4j-reel.mts` | script hors application, réseau requis |

Aucune dépendance ajoutée. Aucun composant existant remplacé : la carte s'insère dans l'écran
GR4J créé à l'étape D ; la série observée provient du cache des stations (étape C), sans
second téléchargement ni second connecteur.

### Correspondance avec la demande V5.4

| Exigence | Réponse |
|---|---|
| Sélection de station | station d'exutoire choisie à l'étape C (Hub'Eau ou USGS) ; la carte est bloquée, avec explication, pour le bassin de démonstration, sans station d'exutoire ou sans série chargée |
| Sélection de période | période de simulation de l'écran GR4J ; la comparaison porte sur l'intersection avec les observations, signalée si elle est tronquée |
| Alignement temporel | appariement par date ISO (jour) ; les jours sans observation sont exclus et comptés (`missingObs`, couverture affichée) — aucune interpolation |
| Graphiques superposés | hydrogramme observé / simulé, régime mensuel moyen |
| Pointes et volumes | maximum annuel par année civile (≥ 330 couples), écart relatif et décalage en jours ; volumes en hm³ sur les seuls jours appariés |
| Export | CSV et JSON |
| Indicateurs | NSE, KGE, RMSE, MAE, biais, PBIAS, chacun avec définition, lecture et précaution affichées (dépliables) |
| Données inadaptées | pas de calcul, motif affiché (§ 2.3) |

## 2. Indicateurs

### 2.1 Définitions (Qo observé, Qs simulé, sur les n jours appariés)

| Indicateur | Formule | Lecture | Précaution |
|---|---|---|---|
| NSE (Nash et Sutcliffe, 1970) | 1 − Σ(Qs − Qo)² / Σ(Qo − moy Qo)² | 1 parfait ; 0 = pas mieux que la moyenne observée | dominé par les forts débits ; élevé sur un régime très saisonnier même pour un modèle médiocre → lire avec la référence « régime moyen » |
| KGE (Gupta et al., 2009) | 1 − √((r − 1)² + (α − 1)² + (β − 1)²), α = σs/σo, β = moy Qs / moy Qo | 1 parfait ; −0,41 = prédire la moyenne observée (Knoben et al., 2019) | ne pas comparer un KGE à un NSE ; lire r, α, β séparément |
| RMSE | √moy((Qs − Qo)²) | m³/s | dépend de la taille du bassin |
| MAE | moy(\|Qs − Qo\|) | m³/s | idem, moins sensible aux pointes |
| Biais | moy Qs − moy Qo | m³/s, > 0 = surestimation | compensation d'erreurs de signes opposés |
| PBIAS | 100 · Σ(Qs − Qo) / ΣQo | %, > 0 = surestimation | **convention de signe inverse de Moriasi et al. (2007)** ; affichée dans l'interface |

Écarts-types et covariance du KGE : formule « population » (division par n).

### 2.2 Référence « régime moyen »

Le NSE d'un modèle qui donnerait, chaque jour, la moyenne observée du même jour calendaire
(Schaefli et Gupta, 2007) est calculé sur les mêmes couples et affiché sous le NSE. Elle est un
peu optimiste (elle voit les observations qu'elle prévoit). Un NSE qui ne la dépasse pas
n'apporte rien au-delà de la saisonnalité.

### 2.3 Conditions de calcul (choix HydroR)

Les indicateurs **ne sont pas calculés** et le motif est affiché si :

- moins de **365** jours appariés (`MIN_PAIRS`) ;
- observations disponibles sur moins de **70 %** des jours simulés (`MIN_COVERAGE`) ;
- débit observé constant (NSE et KGE non définis) ;
- débit observé moyen nul (KGE et PBIAS non définis).

Ces seuils sont des choix de prudence, pas des normes publiées. Les valeurs manquantes ne sont
jamais remplacées : un jour sans observation sort de tous les calculs (indicateurs, volumes,
régime). Les volumes comparés portent donc sur les mêmes jours pour les deux séries.

### 2.4 Vérifications automatisées (`compare.test.ts`)

- exemple calculé à la main : Qo = (1, 2, 3, 4), Qs = (2, 2, 4, 4) → NSE 0,6, RMSE, MAE, biais,
  PBIAS attendus ;
- simulation parfaite → NSE = KGE = 1, erreurs nulles ;
- prédiction de la moyenne → NSE = 0 ;
- Qs = 1,1·Qo → KGE = 1 − √0,02 et PBIAS = +10 % ;
- refus : moins de 365 couples, couverture < 70 %, série constante ;
- alignement par date avec trous, référence saisonnière, pointes annuelles, volumes ;
- calage sur une série synthétique produite par GR4J avec {X1 480, X2 −0,7, X3 65, X4 2,4} :
  paramètres retrouvés aux tolérances du test, KGE de calage > 0,995, KGE de contrôle > 0,99,
  résultat reproductible ; objectif NSE ; refus si la période n'a pas d'observations ;
- sensibilité (voir ANALYSE_SENSIBILITE.md).

Résultat : `npm test` → **216 tests, 216 réussis** (10 fichiers).

## 3. Calage et test en deux périodes

- Paramètres optimisés en espace transformé (ln X1, X2, ln X3, ln X4), bornes X1 10–5000 mm,
  X2 −10 à 10 mm/j, X3 1–2000 mm, X4 0,5–20 j.
- Algorithme : criblage 3⁴, puis Hooke–Jeeves, puis redémarrages Nelder–Mead ; au plus
  1 500 simulations. Déterministe (pas d'aléa).
- Objectif KGE (défaut) ou NSE, mise en route de 365 j avant la période de calage.
- Dans l'interface, la période comparée est coupée en deux moitiés **par nombre de jours** :
  calage sur la première, contrôle sur la seconde (Klemeš, 1986). Seuls les indicateurs de
  contrôle renseignent sur la capacité du jeu calé hors de sa période de calage — et seulement
  pour ce bassin et ce climat.
- Un paramètre calé contre une borne est signalé.
- Les paramètres calés ne sont pas appliqués automatiquement : bouton explicite
  « Appliquer ces paramètres ».

Limite assumée : un optimum local reste possible (pas de méthode globale de type SCE-UA). Le
test synthétique montre que la vraie valeur est retrouvée dans un cas sans erreur de mesure ;
il ne le démontre pas en général.

## 4. Confrontation à des bassins réels

### 4.1 Méthode

- **Débits** : Hub'Eau, débits moyens journaliers (QmnJ), 2002–2023.
- **Pluie et température** : NOAA GHCN-Daily (copie publique S3), stations synoptiques
  Météo-France : Rennes-Saint-Jacques (FR000007130), Brest-Guipavas (FRE00104484), Tours
  (FRE00106190), situées à 6–19 km des stations hydrométriques. Valeurs avec indicateur de
  qualité rejetées.
- **Préparation des forçages, faite par le script hors de l'application** : pluie PRCP
  ponctuelle telle quelle (complète sur 1999–2023 pour les trois stations) ; ETP d'Oudin sur
  (TMAX + TMIN)/2 puis **régime interannuel** (moyenne par jour calendaire), car 26 à 58 jours
  de température manquaient selon la station. Le CSV produit est relu par le lecteur de
  l'application (`parseForcingCsv`).
- **Surface** : surface publiée de la station (le script ne délimite pas le bassin).
- **Calage** 2002–2012 (mise en route 1999–2001), **contrôle** 2013–2023, objectif KGE.
- Témoin : paramètres médians de Perrin et al. (2003) {350, 0, 90, 1,7}, non calés.

Commande : `npx tsx scripts/validation/gr4j-reel.mts <dossier_cache>` (réseau requis ; ce
n'est pas un test automatisé).

### 4.2 Résultats (exécution du script, étape E)

| Station | Surface (km²) | Pluie | Calage KGE / NSE | **Contrôle KGE / NSE** | NSE référence « régime » (contrôle) | PBIAS contrôle | Pointes annuelles, écart médian (contrôle) | Paramètres médians non calés, contrôle KGE / NSE | X1 / X2 / X3 / X4 calés |
|---|---|---|---|---|---|---|---|---|---|
| J7214010 Flume à Pacé | 91,71 | Rennes | 0,85 / 0,70 | **0,80 / 0,80** | 0,33 | −6,9 % | −15 % (11 ans) | 0,57 / 0,66 | 273,3 / 0,002 / 24,6 / 1,50 |
| J7483010 Seiche à Bruz | 786,5 | Rennes | 0,88 / 0,78 | **0,87 / 0,79** | 0,35 | −3,9 % | +19 % (9 ans) | 0,66 / 0,76 | 191,8 / −0,37 / 28,7 / 3,22 |
| J7353010 Meu à Montfort | 473,1 | Rennes | 0,86 / 0,72 | **0,85 / 0,82** | 0,31 | −3,9 % | −5 % (11 ans) | 0,52 / 0,64 | 208,2 / −0,06 / 15,1 / 2,23 |
| J3413030 Elorn à Plouédern | 260,5 | Brest | 0,93 / 0,87 | **0,84 / 0,89** | 0,53 | −9,5 % | −29 % (11 ans) | 0,88 / 0,86 | 514,4 / 0,22 / 159,8 / 1,35 |
| K4873120 Brenne à Villedômer | 263 | Tours | 0,83 / 0,65 | **0,67 / 0,67** | 0,26 | −19,4 % | −27 % (11 ans) | 0,46 / 0,46 | 177,2 / −1,48 / 28,4 / 1,75 |
| K4920001 Choisille à Mettray | 176 | Tours | **non calé** : 0 valeur publiée sur 2002–2023 ; refus « 0 jour(s) avec observation et simulation : au moins 365 sont requis » | | | | | | |

Détails de contrôle : couverture 100 % sauf Seiche (87,8 %, 3 526 couples) ; r de 0,82 (Brenne)
à 0,95 (Elorn) ; rapport de volume simulé/observé de 0,81 (Brenne) à 0,96 (Seiche, Meu).
Chaque calage : 489 à 687 simulations, 0,7 à 1,0 s (Node, conteneur de développement).

### 4.3 Lecture

- Sur les 5 bassins comparables, le contrôle donne un NSE de 0,67 à 0,89, **supérieur** à la
  référence « régime moyen » (0,26 à 0,53) : la simulation apporte une information au-delà de
  la saisonnalité, sur ces bassins et cette période.
- Le calage améliore nettement le contrôle par rapport aux paramètres médians, sauf pour
  l'Elorn (0,88 → 0,84 en KGE, 0,86 → 0,89 en NSE), où les médianes étaient déjà proches.
- **Le volume est sous-estimé partout en contrôle** (PBIAS −3,9 % à −19,4 %). Pour la Brenne
  (KGE 0,83 en calage, 0,67 en contrôle), l'écart entre périodes est marqué. Plusieurs causes
  sont possibles et **n'ont pas été départagées** : pluie ponctuelle d'une station éloignée du
  bassin, ETP de régime, non-stationnarité entre les deux décennies, structure du modèle.
- Les pointes annuelles journalières sont le plus souvent sous-estimées (écart médian de
  −29 % à −5 %), sauf la Seiche (+19 %). Il s'agit de **moyennes journalières**, pas de débits
  instantanés de pointe.
- Ces 5 bassins sont océaniques, de plaine, de 92 à 787 km² ; aucun bassin de montagne, à
  neige, karstique, méditerranéen ou urbain n'a été testé.

### 4.4 Parcours navigateur (`e2e/compare.cjs`, 17 vérifications, toutes réussies)

Sur le bassin réel de la Flume délimité à l'étape B (dalle Copernicus GLO-30 N48W002,
sha256 e4b9d945dc09f3eb…), exutoire recalé à l'étape C, forçage CSV importé :

- surface délimitée 92,2 km² contre 91,7 km² publiés (+0,5 %), sélection de la surface
  utilisée (MNT ou publiée) ;
- paramètres médians sur 2002–2023 : NSE 0,64, KGE 0,59 ;
- calage dans l'interface (moitiés par nombre de jours : calage jusqu'au 2012-12-30, contrôle
  2012-12-31 → 2023-12-31) : X1 274,59, X2 −0,0033, X3 24,58, X4 1,495 ; KGE de calage 0,85 ;
  633 simulations en 0,8 s ;
- contrôle : NSE 0,80, KGE 0,80 (r 0,90, α 0,85, β 0,93), PBIAS −6,8 %, référence 0,33 —
  cohérent avec le script (coupure au 1er janvier 2013 : 0,80 / 0,80, PBIAS −6,9 %) ;
- après application des paramètres, NSE sur la période complète 0,64 → 0,77 ;
- exports CSV et JSON vérifiés (en-tête, colonnes, statuts) ;
- refus motivés vérifiés : bassin de démonstration, MNT sans station d'exutoire, période de
  214 jours (indicateurs non calculés) ; aucune erreur console.

Autres parcours rejoués sur le même code : V4 21/21, import 25/25, modèle 19/19,
stations 21/21, USGS 7/7. Référence numérique V4 inchangée.

## 5. Limites

1. **Pluie ponctuelle** d'une station d'aéroport, à 6–19 km de la station hydrométrique (plus loin
   des parties amont des bassins), utilisée comme pluie de bassin ; aucune spatialisation, aucune correction de captation.
2. **ETP de régime interannuel** : la variabilité d'une année à l'autre est perdue.
3. **Débits journaliers moyens** seulement ; aucune comparaison de pointes instantanées.
4. **Indicateurs agrégés** : un bon NSE ou KGE peut cacher des erreurs sur les étiages ou sur
   certaines crues ; lire graphiques, pointes et régime avec les chiffres.
5. Les seuils 365 couples / 70 % sont des choix HydroR, pas des normes.
6. Le test en deux périodes ne garantit rien hors de la période de contrôle, en particulier
   sous un climat différent.
7. Validation réelle limitée à 5 bassins océaniques ; la Choisille n'a pas pu être testée
   (pas de données publiées sur la période).
8. Aucune comparaison croisée avec une implémentation de référence (airGR, hydrogr) n'a pu
   être faite dans cet environnement (voir VALIDATION_MODELES.md § 7) ; la conformité de GR4J
   repose sur les tests d'équations et de bilan de l'étape D.
9. L'API USGS limite le nombre de requêtes anonymes (HTTP 429 observé pendant l'étape C, puis
   rétabli) ; HydroR l'affiche sans réessayer automatiquement.

## Références

- Gupta H.V., Kling H., Yilmaz K.K., Martinez G.F. (2009). *J. Hydrol.* 377, 80–91.
- Klemeš V. (1986). Operational testing of hydrological simulation models. *Hydrol. Sci. J.* 31(1), 13–24.
- Knoben W.J.M., Freer J.E., Woods R.A. (2019). *HESS* 23, 4323–4331.
- Moriasi D.N. et al. (2007). *Trans. ASABE* 50(3), 885–900.
- Nash J.E., Sutcliffe J.V. (1970). *J. Hydrol.* 10(3), 282–290.
- Perrin C., Michel C., Andréassian V. (2003). *J. Hydrol.* 279, 275–289.
- Schaefli B., Gupta H.V. (2007). Do Nash values have value? *Hydrol. Process.* 21, 2075–2080.
