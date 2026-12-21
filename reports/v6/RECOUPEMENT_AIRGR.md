# HydroR V6.1 — Recoupement de GR4J avec airGR

Le GR4J de HydroR (`src/lib/models/gr4j.ts`) est comparé ici à **airGR 1.7.9**, le package R de l'INRAE qui sert de référence
pour les modèles GR. Les deux implémentations reçoivent exactement les mêmes entrées :

- mêmes pluie et ETP journalières ;
- mêmes paramètres ;
- même période de mise en route ;
- mêmes taux de remplissage initiaux.

On compare ensuite leurs sorties jour par jour. Tous les chiffres de ce document ont été **mesurés** dans cette session ; aucun
n'est supposé.

**Ce que le recoupement démontre :** HydroR calcule les mêmes équations qu'airGR, dans le même ordre et avec les mêmes
seuils, sur de longues chroniques et dans des cas extrêmes.

**Ce qu'il ne démontre pas :** que GR4J représente correctement un bassin donné. Ce point relève de la comparaison aux
observations (reports/v5/COMPARAISON_OBSERVATIONS.md) et de ses limites.

## 1. Moyens

| Élément | Valeur |
|---|---|
| Référence | airGR 1.7.9 (INRAE, licence GPL-2). Sources lues depuis le miroir GitHub `cran/airgr` (commit `4bb401c`, « version 1.7.9 ») et compilées localement avec `R CMD INSTALL` |
| Environnement R | R 4.3.3, gfortran (paquets Ubuntu) |
| Fonction appelée | `RunModel_GR4J`, avec `CreateRunOptions(IndPeriod_WarmUp, IndPeriod_Run, IniResLevels, Outputs_Sim = "all")` |
| HydroR | `runGr4j` (moteur 5.0.0, inchangé par ce recoupement) |
| Script R | `scripts/validation/airgr-reference.R` : produit les cas, les calages airGR et l'extrait du test |
| Script de comparaison | `scripts/validation/airgr-recoupement.mts` : rejoue les cas avec HydroR et mesure les écarts |
| Test de non-régression | `src/__tests__/gr4jAirgr.test.ts` + `src/__tests__/fixtures/airgr/gr4j-airgr-1.7.9.json` |

Aucun code d'airGR n'est copié dans le dépôt. Le dépôt contient seulement :

- un script R qui appelle le package ;
- un extrait de **sorties** d'airGR, calculées sur un forçage du domaine public (NOAA GHCN-Daily).

En V5, ce recoupement était bloqué : CRAN n'était pas joignable et l'exécution d'un binaire téléchargé n'était pas autorisée
(VALIDATION_MODELES § 7). Ici, airGR a été compilé depuis ses sources ; aucun binaire tiers n'a été exécuté.

### Correspondance des conventions

| Convention | airGR | HydroR |
|---|---|---|
| États initiaux | `IniStates[1] = IniResLevels[1]·X1`, `IniStates[2] = IniResLevels[2]·X3` ; hydrogrammes unitaires vides | `s0Ratio·X1`, `r0Ratio·X3` ; hydrogrammes unitaires vides |
| Valeurs par défaut | `IniResLevels = c(0.3, 0.5)` | `s0Ratio = 0,3`, `r0Ratio = 0,5` |
| Mise en route | `IndPeriod_WarmUp`, suivie sans rupture de `IndPeriod_Run` | La série commence au premier jour de mise en route ; les sorties sont lues à partir du premier jour restitué |
| Variables comparées | `Qsim`, `QR`, `QD`, `Prod`, `Rout`, `AE`, `AExch` | `q`, `qr`, `qd`, `s`, `r`, `ae`, `exch` |

## 2. Cas comparés

### Jeu d'exemple d'airGR : L0123001

Données journalières de pluie, d'ETP et de débit fournies avec le package :

- 1984–2012 ;
- nom de bassin fictif « Blue River at Nourlangie Rock » ;
- 360 km² ;
- 802 jours sans débit observé.

Chaque cas a une mise en route sur 1990 et une période restituée du 1991-01-01 au 2012-12-31, soit **8 036 jours**.

| Cas | X1 / X2 / X3 / X4 | S0/X1, R0/X3 | Rôle |
|---|---|---|---|
| ex_airgr | 257,24 / 1,012 / 88,23 / 2,208 | 0,3 ; 0,5 | Jeu de paramètres de l'exemple d'airGR |
| medianes | 350 / 0 / 90 / 1,7 | 0,3 ; 0,5 | Médianes de Perrin et al. (2003), jeu de départ d'HydroR. X2 = 0 : aucun échange |
| flume | 273,29 / 0,002115 / 24,589 / 1,498 | 0,3 ; 0,5 | Jeu calé sur La Flume (étape E) |
| brenne | 177,17 / −1,475 / 28,384 / 1,753 | 0,3 ; 0,5 | Jeu calé sur La Brenne : perte souterraine |
| extreme_petits | 20 / −8 / 5 / 0,6 | 0,3 ; 0,5 | Petits réservoirs et forte perte : la troncature de l'échange (`AEXCH1`, `AEXCH2`) est active |
| extreme_grands | 2500 / 4 / 800 / 7,3 | 0,3 ; 0,5 | Grands réservoirs, fort gain, hydrogrammes unitaires longs (8 et 15 ordonnées) |
| ini_vides | jeu ex_airgr | 0,05 ; 0,05 | États initiaux presque vides |
| ini_pleins | jeu ex_airgr | 1 ; 1 | États initiaux pleins |
| sans_miseenroute | jeu ex_airgr | 0,3 ; 0,5 | `IndPeriod_WarmUp = 0L` ; 10 593 jours comparés dès le premier pas |

### Bassins réels de l'étape E

Les données de forçage sont celles de l'étape E :

- pluie NOAA GHCN-Daily ;
- ETP d'Oudin, préparée par `scripts/validation/gr4j-reel.mts`.

Chaque cas utilise les paramètres calés par HydroR en V5, une mise en route sur 2001 et une période restituée de 2002 à 2023,
soit **8 035 jours**.

Bassins : J7214010 (La Flume), J7483010 (La Seiche), J7353010 (Le Meu), J3413030 (L'Elorn) et K4873120 (La Brenne).

## 3. Résultats : simulation

Écarts HydroR − airGR sur la période restituée. Pour chaque cas, le tableau donne le maximum sur tous les jours.

| Cas | Jours | max \|ΔQ\| (mm/j) | max \|ΔQ\|/Q (Q > 0,01) | max \|ΔS\|, \|ΔR\| (mm) | max \|ΔETR\|, \|Δéchange\| (mm/j) | Écart relatif du cumul de Q | Résidu de bilan HydroR |
|---|---|---|---|---|---|---|---|
| L0123001 brenne | 8 036 | 2,7e-7 | 2,7e-7 | 6,5e-13 ; 2,2e-7 | 1,4e-14 ; 2,6e-7 | 1,8e-8 | −8,7e-11 mm |
| L0123001 ex_airgr | 8 036 | 1,0e-7 | 7,9e-8 | 6,5e-13 ; 5,7e-7 | 1,7e-14 ; 2,2e-8 | 2,5e-9 | −1,8e-10 mm |
| L0123001 extreme_grands | 8 036 | 5,9e-8 | 3,3e-8 | 8,4e-12 ; 2,1e-6 | 1,1e-13 ; 8,3e-9 | 2,6e-9 | −1,2e-10 mm |
| L0123001 extreme_petits | 8 036 | 1,0e-6 | 1,8e-6 | 5,9e-14 ; 2,3e-7 | 6,2e-15 ; 1,0e-6 | 6,5e-9 | −1,3e-10 mm |
| L0123001 flume | 8 036 | 1,4e-7 | 1,4e-7 | 6,8e-13 ; 1,7e-7 | 1,9e-14 ; 5,7e-11 | 1,4e-11 | −7,2e-11 mm |
| L0123001 ini_pleins | 8 036 | 1,0e-7 | 7,9e-8 | 6,5e-13 ; 5,7e-7 | 1,7e-14 ; 2,2e-8 | 2,5e-9 | −1,7e-10 mm |
| L0123001 ini_vides | 8 036 | 1,0e-7 | 7,9e-8 | 6,5e-13 ; 5,7e-7 | 1,7e-14 ; 2,2e-8 | 2,5e-9 | −1,8e-10 mm |
| L0123001 medianes | 8 036 | 1,4e-7 | 1,2e-7 | 7,4e-13 ; 5,6e-7 | 2,2e-14 ; 0 | 1,3e-11 | −1,1e-10 mm |
| L0123001 sans_miseenroute | 10 593 | 1,0e-7 | 7,9e-8 | 6,5e-13 ; 5,7e-7 | 1,8e-14 ; 2,2e-8 | 2,5e-9 | −3,0e-10 mm |
| J3413030 L'Elorn | 8 035 | 2,7e-7 | 1,4e-7 | 9,1e-13 ; 9,8e-7 | 3,0e-14 ; 3,8e-9 | 3,9e-10 | 4,6e-10 mm |
| J7214010 La Flume | 8 035 | 6,9e-8 | 1,6e-7 | 6,8e-13 ; 1,8e-7 | 1,8e-14 ; 5,4e-11 | 1,7e-11 | 1,4e-10 mm |
| J7353010 Le Meu | 8 035 | 1,8e-7 | 1,5e-7 | 6,3e-13 ; 1,1e-7 | 1,5e-14 ; 5,6e-9 | 2,5e-10 | 1,3e-10 mm |
| J7483010 La Seiche | 8 035 | 1,5e-7 | 1,6e-7 | 6,4e-13 ; 2,2e-7 | 1,5e-14 ; 2,8e-8 | 2,2e-9 | 1,3e-10 mm |
| K4873120 La Brenne | 8 035 | 1,9e-7 | 3,2e-7 | 5,8e-13 ; 2,4e-7 | 1,4e-14 ; 1,7e-7 | 1,7e-8 | 1,6e-11 mm |

Sur les 14 cas, soit 115 056 jours comparés, l'écart absolu maximal sur le débit est de **1,04e-6 mm/j**. Il est atteint dans
le cas extrême à forte perte. Partout ailleurs, l'écart relatif sur le débit reste au plus de l'ordre de **3e-7**.

### Origine de l'écart résiduel

Le réservoir de production S coïncide à 1e-12 mm près. Les écarts n'apparaissent qu'en aval du partage de la pluie efficace
entre les deux hydrogrammes unitaires : sur R, QR, QD et Q.

Dans `src/frun_GR4J.f90`, airGR déclare ce coefficient ainsi :

```fortran
doubleprecision, parameter :: B=0.9
```

Le littéral `0.9`, sans suffixe `d0`, est en **simple précision** en Fortran. La variable reçoit donc 0,899999976158…, et non
0,9 : l'écart relatif est de 2,6e-8 sur 90 % de la pluie efficace et de 2,4e-7 sur les 10 % restants. C'est exactement l'ordre
de grandeur mesuré.

**Contre-épreuve exécutée.** Le module a été copié dans le dossier de travail, hors du dépôt, et le coefficient y a été remplacé
par `Math.fround(0.9)` (0,9 arrondi en simple précision). Le même script de comparaison donne alors, sur les 14 cas :

- un écart absolu maximal sur Q de **8,2e-14 mm/j** ;
- un écart relatif sur Q d'au plus 1,7e-13 ;
- un écart sur R d'au plus 1,4e-12 mm.

C'est le bruit d'arrondi en double précision : ces écarts viennent par exemple d'une formulation de tanh différente.

**Décision : HydroR n'est pas modifié.** Le modèle publié (Perrin et al., 2003) utilise 0,9. HydroR garde la valeur exacte et la
fermeture de son bilan hydrique. L'écart avec airGR est documenté ici et pris en compte dans la tolérance du test.

## 4. Résultats : calage sur L0123001

Les deux outils ont calé GR4J sur la même période (1991–2012, mise en route sur 1990, états initiaux 0,3 et 0,5, jours sans
débit observé ignorés) :

- **airGR** : `Calibration_Michel` (criblage puis recherche locale), avec ses bornes par défaut ;
- **HydroR** : `calibrateGr4j` (criblage 3⁴ puis Hooke et Jeeves).

Les deux colonnes KGE et NSE sont recalculées par HydroR (`computeMetrics`), pour chaque jeu de paramètres obtenu.

| Critère optimisé | Outil | X1 / X2 / X3 / X4 | Valeur atteinte | KGE | NSE | Simulations | Durée |
|---|---|---|---|---|---|---|---|
| KGE | airGR | 154,9 / 0,05606 / 66,20 / 2,342 | 0,8633 | 0,8633 | 0,7488 | 303 | 0,51 s (R) |
| KGE | HydroR | 154,6 / 0,06059 / 66,44 / 2,336 | 0,8633 | 0,8633 | 0,7489 | 438 | 1,39 s (Node) |
| NSE | airGR | 252,1 / 0,3892 / 91,84 / 2,218 | 0,8043 | 0,7923 | 0,8043 | 226 | 0,35 s (R) |
| NSE | HydroR | 252,2 / 0,3857 / 91,94 / 2,216 | 0,8043 | 0,7920 | 0,8043 | 472 | 1,43 s (Node) |

### Constats

- **Même optimum.** Les deux calages atteignent la même valeur du critère à 1e-4 près. Les paramètres diffèrent de moins de
  0,3 % sur X1, X3 et X4.
- **X2 est le paramètre le moins contraint.** Avec le critère KGE, il vaut 0,056 pour airGR et 0,061 pour HydroR, sans effet sur
  le score.
- **Même indicateur.** Le KGE d'airGR (`ErrorCrit_KGE`, Gupta et al., 2009) et celui d'HydroR donnent la même valeur pour le jeu
  calé par airGR.
- **Coût.** Le calage d'HydroR fait 1,4 à 2 fois plus de simulations. En temps, il est environ 3 fois plus long (Node contre
  Fortran compilé). Ces durées ne viennent que d'une exécution sur cette machine.
- **Portée limitée.** Il s'agit d'un seul bassin, de deux critères et d'un seul départ par outil. Rien ne garantit que les deux
  algorithmes trouvent le même optimum sur un autre bassin, en particulier si plusieurs optima voisins existent.

## 5. Test de non-régression

Le fichier `src/__tests__/gr4jAirgr.test.ts` compte 6 tests. Il rejoue un extrait produit par airGR :

- forçage : 2 ans de La Flume, données GHCN du domaine public, 2001–2002 ;
- mise en route sur 2001 ;
- sorties d'airGR sur 2002, stockées avec 12 chiffres significatifs.

L'extrait couvre quatre cas :

- les paramètres calés de La Flume ;
- des petits réservoirs avec forte perte ;
- des grands réservoirs avec gain, réservoirs initialement pleins ;
- les médianes avec réservoirs initialement vides.

Pour Q, S, R et l'échange, il vérifie un écart absolu inférieur à 1e-5 mm/j et un écart relatif inférieur à 1e-5. Il vérifie
aussi que le bilan d'HydroR reste fermé (résidu inférieur à 1e-8 mm).

Un dernier test contrôle que cette tolérance détecte bien une modification réelle : avec X2 décalé de 1 %, le débit dépasse la
tolérance.

L'extrait pèse 89 ko. Le script R a été exécuté deux fois avec les mêmes réglages :

- l'extrait et toutes les sorties de simulation sont identiques octet pour octet ;
- dans les calages, seule la durée mesurée change (0,51 s puis 0,57 s pour le KGE).

## 6. Reproduire

Il faut R ≥ 4 et gfortran. Le CRAN n'étant pas joignable depuis cet environnement, airGR est installé depuis le miroir GitHub :

```bash
git clone --depth 1 https://github.com/cran/airgr
```

```bash
R CMD INSTALL --no-docs --no-html --library=<bibliothèque> airgr
```

Il faut aussi les forçages `forcage_<station>.csv` produits par `scripts/validation/gr4j-reel.mts` (étape E).

Pour produire les cas de référence (et, avec le 3ᵉ argument, l'extrait du test) :

```bash
R_LIBS=<bibliothèque> Rscript scripts/validation/airgr-reference.R <sorties> <dossier GHCN> src/__tests__/fixtures/airgr/gr4j-airgr-1.7.9.json
```

Pour rejouer les cas avec HydroR et mesurer les écarts :

```bash
npx tsx scripts/validation/airgr-recoupement.mts <sorties>
```

Pour lancer le test de non-régression seul :

```bash
npm test -- src/__tests__/gr4jAirgr.test.ts
```

## 7. Ce qui reste hors de ce recoupement

- **Validation hydrologique.** Ce recoupement vérifie l'implémentation, pas l'aptitude du modèle à représenter un bassin. Les
  limites de GR4J restent entières : modèle global, pas journalier, pas de neige, bassins influencés exclus.
- **Autres fonctions d'HydroR.** L'ETP d'Oudin, la lecture des CSV, la sensibilité et les scénarios n'ont pas été recoupés avec
  airGR. Pour l'ETP, la fonction `PE_Oudin` d'airGR serait le recoupement naturel.
- **Calage.** Un seul bassin a été recoupé (§ 4), sans étude de la robustesse de l'optimum.
- **Revue indépendante.** Aucune revue scientifique externe d'HydroR n'a été faite. L'outil ne convient ni à une étude
  réglementaire, ni à l'alerte de crue, ni à une décision de sécurité.
