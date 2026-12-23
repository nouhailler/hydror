# HydroR V5 — Modèles pluie–débit : étude comparative et vérification (module V5.3)

Date : 21 décembre 2026. Branche `claude/eager-wright-g16q7j`.

Les résultats des § 5 et 6 ont été obtenus par exécution. L'étude comparative du § 2 s'appuie sur la littérature citée : elle n'a pas été testée dans HydroR. Ce qui n'a pas été vérifié est dit au § 7.

**Rien dans ce rapport ne constitue une validation scientifique de GR4J sur un bassin réel.** Les vérifications portent sur l'implémentation : conformité aux équations, conservation de la masse, refus des entrées invalides. La confrontation à des débits observés relève de l'étape E (`COMPARAISON_OBSERVATIONS.md`).

## 1. Données effectivement disponibles

Le choix du modèle dépend d'abord des données que HydroR peut réellement fournir au modèle.

| Donnée | Disponible ? | Pas de temps | Source |
|---|---|---|---|
| Relief, surface et forme du bassin | Oui | — | MNT importé (V5.1) |
| Débits observés | Oui | **Journalier** (QmnJ Hub'Eau, 00060/00003 USGS) | V5.2, voir `SOURCES_DONNEES_HYDROLOGIQUES.md` |
| Pluie de bassin | **Non téléchargeable** | — | Import CSV par l'utilisateur |
| ETP ou température | **Non téléchargeable** | — | Import CSV ; ETP calculable à partir de la température (Oudin) |
| Pluie infra-journalière | Non | — | — |

Pourquoi aucune source de pluie n'est intégrée :
- **Open-Meteo** (réanalyses) n'est pas joignable depuis cet environnement : hôte hors de la liste autorisée.
- **Météo-France** exige une inscription : un compte ne peut pas être obligatoire.

La pluie passe donc par un **import CSV** ; c'est une limite assumée. Comme les débits observés sont journaliers, une simulation ne peut être confrontée aux observations qu'au **pas journalier**.

## 2. Étude comparative

| Méthode | Domaine d'application | Entrées | Paramètres | Pas de temps | Calage | Principales limites | Coût de calcul | Complexité d'implémentation |
|---|---|---|---|---|---|---|---|---|
| **Méthode rationnelle**<br>(déjà dans HydroR, V4) | Petits bassins (≲ 1 à 10 km² selon les guides), pluie de projet | Intensité de pluie (Montana), C, surface, tc | C, tc | Événement | Non (coefficients tabulés) | Débit de pointe seul ; pas de chronique ni de bilan ; hors domaine sur les grands bassins (signalé en V4) | Négligeable | Faite |
| **Hydrogramme unitaire** (Sherman ; SCS ; Clark) | Bassins de taille moyenne, crues isolées | Pluie **nette** d'un événement (pluie brute + fonction de production, p. ex. SCS-CN) | Forme de l'HU (tp, k) + fonction de production (CN…) | Infra-journalier en général | Sur des couples pluie–débit d'événements | Linéarité supposée ; pas d'état hydrique continu ; CN très sensible à l'humidité antécédente | Faible | Faible à moyenne |
| **Approches géomorphologiques** (GIUH, Rodríguez-Iturbe et Valdés, 1979 ; largeur hydraulique) | Réponse de crue déduite du réseau (Strahler, longueurs) | Réseau issu du MNT + vitesse d'écoulement + pluie nette | Vitesse (souvent calée), lois de Horton | Infra-journalier | Peu de paramètres, mais la vitesse doit être calée | Ne décrit que le transfert : il faut une fonction de production à part ; difficile à confronter à des débits journaliers | Faible | Moyenne (le réseau existe déjà dans HydroR) |
| **GR4J** (Perrin, Michel et Andréassian, 2003) | Bassins non influencés, de quelques dizaines à quelques milliers de km², régimes pluviaux | Pluie de bassin et ETP **journalières** | 4 (X1 à X4) | Journalier, simulation continue | Oui, sur une chronique de débits (critère NSE ou KGE) | Global, sans neige (CemaNeige à ajouter), pointes journalières et non instantanées, paramètres non mesurables | Très faible (≈ 1 ms pour 10 ans, § 6) | Faible : équations publiées, sans dépendance |
| **GR4H / GR5J / GR6J** (famille GR) | Comme GR4J : pas horaire (GR4H), meilleure représentation des étiages (GR5J, GR6J) | Pluie et ETP horaires (GR4H) ou journalières | 4 à 6 | Horaire ou journalier | Oui | GR4H exige des pluies et des débits horaires (absents ici) ; GR5J et GR6J ont plus de paramètres à caler pour le même jeu de données | Très faible | Faible |
| **HBV** (Bergström, 1976) | Bassins nivaux et pluviaux | Pluie, température, ETP | ≈ 10 à 15 | Journalier | Oui | Nombreux paramètres, donc risque d'équifinalité avec une seule chronique | Faible | Moyenne |
| **TOPMODEL** (Beven et Kirkby, 1979) | Bassins humides à aires contributives variables | Pluie, ETP, indice topographique (MNT) | ≈ 4 à 6 | Horaire ou journalier | Oui | Hypothèses de nappe peu valables en climat sec ou sur karst | Faible | Moyenne (indice calculable sur le MNT) |

### Choix : GR4J, et lui seul

1. **Il correspond aux données disponibles.** Il prend des entrées journalières et produit un débit journalier : exactement le pas de temps des débits observés. La comparaison de l'étape E est donc directe.
2. **C'est le modèle le plus parcimonieux du tableau qui simule une chronique continue avec un bilan hydrique.** Avec 4 paramètres, le calage sur une seule station reste raisonnable.
3. **Il est bien documenté et facile à vérifier.** Les équations sont publiées et le bilan se contrôle exactement (§ 5). Il n'apporte aucune dépendance.
4. **Les autres méthodes ne conviennent pas à ces données.** L'hydrogramme unitaire et le GIUH supposent des pluies nettes d'événements, au pas infra-journalier, qui ne sont pas disponibles. HBV et GR6J ajoutent des paramètres sans données supplémentaires pour les caler.

Conformément à la spécification, **un seul modèle** est ajouté. La méthode rationnelle reste disponible dans son domaine, avec ses limites affichées (écran « Estimation de crue », inchangé). Les deux répondent à des questions différentes : pointe de projet sur un petit bassin, ou chronique journalière continue.

## 3. Formulation implémentée

Source : Perrin, C., Michel, C., Andréassian, V. (2003). *Improvement of a parsimonious model for streamflow simulation*. Journal of Hydrology 279, 275–289. La forme numérique suit celle décrite dans la documentation du package airGR (INRAE) :
- tanh borné à l'argument 13 ;
- constante 25,62890625 = (9/4)⁴ ;
- échange effectif borné quand un réservoir se viderait.

Aucun code tiers n'a été copié.

| Étape | Équation (S : réservoir de production, R : réservoir de routage, en mm) |
|---|---|
| Neutralisation | Si P ≥ E : Pn = P − E, En = 0. Sinon En = E − P, Pn = 0. |
| Production | Ps = X1(1 − (S/X1)²)·tanh(Pn/X1) / (1 + S/X1·tanh(Pn/X1)) |
| Évaporation du sol | Es = S(2 − S/X1)·tanh(En/X1) / (1 + (1 − S/X1)·tanh(En/X1)) |
| Percolation | Perc = S·(1 − (1 + (4/9·S/X1)⁴)^(−1/4)) |
| Pluie efficace | Pr = Pn − Ps + Perc |
| Répartition | 90 % de Pr passe par HU1, de base X4 : SH1(t) = (t/X4)^2,5.<br>10 % passe par HU2, de base 2·X4 : SH2(t) = ½(t/X4)^2,5, puis 1 − ½(2 − t/X4)^2,5. |
| Échange | F = X2·(R/X3)^3,5 |
| Routage | R ← max(0, R + Q9 + F) ; Qr = R·(1 − (1 + (R/X3)⁴)^(−1/4)) |
| Débit | Qd = max(0, Q1 + F) ; Q = Qr + Qd |
| Bilan | P − ETR + échange effectif − Q = Δ(S + R + contenu des HU), contrôlé à chaque simulation |

**Paramètres.**

| Paramètre | Signification | Unité |
|---|---|---|
| X1 | capacité du réservoir de production | mm |
| X2 | échange souterrain (> 0 : gain, < 0 : perte) | mm/j |
| X3 | capacité à un jour du réservoir de routage | mm |
| X4 | temps de base de HU1 | j |

**Domaine de validité des paramètres.**
- **Refusés :** X1 ≤ 0, X3 ≤ 0, X4 < 0,5 j, X4 > 100 j, valeurs non numériques.
- **Avertissement**, sans refus, hors des intervalles à 80 % publiés par Perrin et al. (2003) : X1 100–1 200 mm, X2 −5 à 3 mm/j, X3 20–300 mm, X4 1,1–2,9 j.
- **Valeurs par défaut :** les médianes publiées (350 mm ; 0 ; 90 mm ; 1,7 j). Elles ne représentent aucun bassin particulier, ce que l'interface indique. Ces valeurs de référence sont reprises de la publication ; le texte de l'article n'a pas pu être relu depuis cet environnement.

**ETP.** Formule d'Oudin et al. (2005, Journal of Hydrology 303, 290–306) : ETP = Ra/(λρ)·(T + 5)/100 si T > −5 °C, sinon 0.
- Ra est le rayonnement extraterrestre selon FAO-56 (Allen et al., 1998, éq. 21 à 25).
- La température vient du CSV ; la latitude vient de l'exutoire du MNT importé, ou est saisie par l'utilisateur.

**Unités et conversion.**
- P, E et Q sont en mm/j.
- Q (m³/s) = Q (mm/j) × A (km²) / 86,4, avec A la surface du bassin : délimitée sur le MNT importé, ou celle du bassin synthétique.

## 4. Architecture

La spécification demande de séparer données d'entrée, paramètres, moteur, résultats, indicateurs et présentation.

| Rôle | Fichier |
|---|---|
| Données d'entrée : lecture CSV, lacunes, ETP d'Oudin, forçage synthétique | `src/lib/models/forcing.ts`, `oudin.ts` |
| Paramètres, domaine, moteur, bilan | `src/lib/models/gr4j.ts` (pur, sans dépendance) |
| Simulation : période, mise en route, conversion, pointe, volume, avertissements, hypothèses, limites | `src/lib/models/simulation.ts` |
| Indicateurs, calage, sensibilité, scénarios (étapes E et F) | `src/lib/models/metrics.ts`, `calibration.ts`, `sensitivity.ts`, `scenarios.ts` |
| Présentation de la comparaison, de la sensibilité et des scénarios | `src/components/model/ComparePanels.tsx`, `ScenarioPanel.tsx` |
| État et persistance locale (IndexedDB, magasin `models`) | `src/state/ModelState.tsx` |
| Présentation | `src/views/ModelView.tsx` |
| Exports CSV et JSON avec provenance | `src/lib/export.ts` (`exportGr4jCsv`, `exportGr4jJson`) |

Chaque simulation restitue :
- l'hydrogramme, en mm/j et en m³/s, avec la pluie et l'ETP ;
- la pointe (moyenne journalière) et sa date ;
- le volume (hm³) et la lame écoulée ;
- le débit moyen ;
- le bilan ;
- la durée du calcul ;
- les paramètres, l'état initial et la mise en route effective ;
- les avertissements ;
- les hypothèses et les limites ;
- la provenance du forçage (importé ou synthétique, méthode d'ETP, notes du fichier).

Le débit simulé porte le statut **calculé**. Un forçage synthétique est étiqueté comme tel à chaque niveau : badge, avertissement de la simulation, en-tête CSV, document JSON.

Les lacunes ne sont jamais comblées :
- une période simulée qui contient une lacune est refusée, avec ses dates ;
- une mise en route qui en contiendrait une est raccourcie, et l'utilisateur en est averti.

## 5. Vérifications de l'implémentation (exécutées)

36 tests sont regroupés dans `src/__tests__/gr4j.test.ts`, tous réussis.

| Vérification | Référence | Résultat |
|---|---|---|
| Ordonnées HU1 et HU2 pour X4 = 1,7 j | Calcul à la main depuis SH1 et SH2 | Égalité à 10⁻¹² |
| Somme des ordonnées = 1 (X4 = 0,5 ; 1 ; 1,7 ; 2,208 ; 7,3 ; 19,6) | Définition des HU | Égalité à 10⁻¹² |
| Premier pas pour X = (350 ; 0 ; 90 ; 1,7), S0 = 0,3·X1, R0 = 0,5·X3, P = 20, E = 2 | Calcul indépendant en Python, à partir des équations du § 3 | S, Qr, Qd, Q et R identiques à 10⁻¹⁰ |
| Jour sec : ETR = P + Es | Équation de l'évaporation du sol | Égalité à 10⁻¹² |
| Conservation de la masse sur 10 ans, pour 5 jeux de paramètres (médianes, X2 > 0, X2 = −5 avec X4 = 0,5, X3 = 300 avec X4 = 7,3, X4 = 19,6) | Bilan exact | Résidu < 10⁻⁸ × ΣP. Q ≥ 0, 0 ≤ S ≤ X1, R ≥ 0, ETR ≤ E. Signe de l'échange cumulé = signe de X2. |
| Régime permanent (P = 3 mm/j constante, E = 0, X2 = 0, 20 000 j) | Conservation : Q → P | Q final = 3,000 mm/j |
| Tarissement sans pluie | Décroissance monotone attendue | Vérifié après le passage des HU |
| Continuité de l'état (deux demi-simulations = une simulation) | Propriété du schéma | Égalité à 10⁻¹² |
| Pluie isolée, X4 = 4 j : maximum du débit direct | Forme de HU2 | Atteint au jour 3 ou 4 |
| Refus : P ou E manquante ou négative, séries de longueurs différentes, série vide, X1 ≤ 0, X3 ≤ 0, X4 < 0,5, X2 non numérique, état initial incompatible avec X4 | — | Erreurs explicites |
| Rayonnement extraterrestre, 3 septembre à 20° S | FAO-56, exemple 8 : 32,2 MJ m⁻² j⁻¹ | 32,19 MJ m⁻² j⁻¹ |
| ETP d'Oudin | ETP nulle si T ≤ −5 °C ; nuit polaire ; été et hiver en France | Vérifié |
| Lecture CSV | — | Virgule décimale, commentaires, doublons écartés, lacunes conservées, refus des valeurs invraisemblables (pluie > 1 000 mm/j, T hors ±60 °C, valeurs négatives) |
| Simulation sur un bassin | — | Mise en route ; conversion m³/s ; pointe = maximum ; volume = lame × surface ; bilan de la période fermé ; restitution identique à la simulation complète tronquée ; refus d'une période lacunaire ; mise en route raccourcie et signalée |

**Non-régression** (même état du code) :
- `tsc` sans erreur ;
- 201 tests sur 201 réussis (9 fichiers) ;
- sortie numérique des bassins V4 identique à la référence ;
- parcours V4 : 21/21 (dont l'absence de débordement sur mobile avec la nouvelle entrée de navigation) ;
- parcours d'import de MNT : 25/25.

## 6. Parcours dans le navigateur et performances (exécutés)

Parcours `model`, sur le build de production dans Chromium : **19/19**.

| Étape | Résultat |
|---|---|
| Navigation | Écran accessible depuis la navigation. |
| Bassin synthétique | La latitude est exigée pour l'ETP. Le forçage de démonstration est étiqueté « Synthétique — aucune observation ». La période est proposée après un an de mise en route. |
| Simulation | Pointe, volume, débit moyen et durée affichés. Résidu du bilan affiché : 5,8·10⁻¹² mm. Avertissement « forçage synthétique ». |
| Exports | CSV : provenance en en-tête, 1 826 lignes de jours. JSON : `hydror-simulation-gr4j`, statut `calculee`, bilan fermé. |
| Import CSV (température, lacune de 5 jours) | ETP calculée par Oudin ; lacune signalée ; période proposée sans lacune. |
| Période traversant la lacune | Refusée avec ses dates. |
| X1 = 2 000 | Simulation lancée, avec un avertissement. |
| Mise en route après la lacune | Raccourcie à 16 j, et signalée. |
| X1 = 0 | Refusé. |
| Rechargement de la page | Forçage et paramètres conservés (IndexedDB). |
| Mobile (390 px) | Aucun débordement horizontal. |
| MNT réel importé (Copernicus N44E004) | Latitude lue à l'exutoire (44,001°). Aucun forçage hérité d'un autre bassin. Surface délimitée utilisée. |
| Console | Aucune erreur. |

**Performances** (Node 22, `runGr4j`, moyenne sur 100 à 200 exécutions) :

| Cas | Durée par simulation |
|---|---|
| 10 ans (3 652 j) | 1,0 ms |
| 50 ans (18 262 j) | 5,1 ms |
| X4 = 0,5 / 20 / 60 j, 10 ans | 1,1 / 1,4 / 2,3 ms |

Le résidu du bilan reste sous 5·10⁻¹⁰ mm pour 49 683 mm de pluie (50 ans). Dans le navigateur, une simulation de 6 ans (2 191 pas) a pris 2,6 à 4,1 ms. Le calcul reste donc sur le fil principal : un Worker n'apporterait rien.

## 7. Ce qui n'est pas vérifié

> **Mise à jour V6 (recoupement réalisé).** GR4J HydroR a été comparé à airGR 1.7.9 (INRAE), compilé depuis ses sources :
> 14 cas, 115 056 jours (jeu L0123001 d'airGR et 5 bassins réels de l'étape E, valeurs extrêmes, états initiaux variés).
> Écart maximal sur le débit : 1,04e-6 mm/j ; écart relatif de l'ordre de 1e-7. La cause est identifiée : airGR déclare le
> coefficient 0,9 en simple précision ; avec ce coefficient reproduit, l'écart tombe à 8e-14 mm/j. Les calages KGE et NSE des
> deux outils sur L0123001 atteignent le même optimum (à 1e-4 près). Détails, reproduction et test de non-régression :
> `reports/v6/RECOUPEMENT_AIRGR.md`. Les deux premiers points ci-dessous décrivent la situation à la fin de la V5.

- **Recoupement avec une implémentation indépendante.**
  - Un essai était prévu avec le cœur compilé de hydrogr (Python/Rust, port d'airGR, licence GPL v2), utilisé seulement comme référence externe, hors du dépôt.
  - **Il n'a pas été exécuté** : l'exécution de ce binaire téléchargé n'a pas été autorisée dans cette session.
  - Le premier pas, recalculé à la main, et les invariants ne remplacent pas complètement ce recoupement sur une longue chronique.
- **Jeu de référence publié.** Le jeu d'exemple d'airGR (bassin L0123001) n'est pas joignable depuis cet environnement : CRAN hors de la liste autorisée. Il n'a donc pas été utilisé.
- **Performance sur un bassin réel.** *Mise à jour à l'étape E :* calage et comparaison aux débits observés ont été faits sur 5 bassins réels (COMPARAISON_OBSERVATIONS.md). Ils ne remplacent pas le recoupement avec une implémentation de référence. Une simulation avec les paramètres médians ne dit rien de la justesse du modèle pour un bassin donné. *Mise à jour V6.2 :* 644 bassins CAMELS (États-Unis) calés et contrôlés avec une pluie de bassin ERA5-Land. KGE de contrôle médian : 0,61 dans le domaine visé, 0,68 en climat humide, 0,22 en climat aride, 0,30 au-delà de 30 % de part nivale (`reports/v6/ECHANTILLON_ELARGI.md`).
- **Pluie réelle.** Aucune source de pluie n'est intégrée ; la qualité de la simulation dépend entièrement du fichier fourni.

## 8. Limites du modèle, affichées dans l'interface

- **Modèle global.** Aucune variabilité spatiale.
- **Pas journalier.** La pointe simulée est un débit moyen journalier, inférieur à la pointe instantanée des crues rapides.
- **Pas de neige.** CemaNeige (Valéry et al., 2014) serait nécessaire en montagne. Les bassins de démonstration « montagne nivale » sont donc hors domaine pour GR4J seul. *Mise à jour V6.4 :* module neige CemaNeige ajouté, recoupé avec `RunModel_CemaNeigeGR4J` d'airGR 1.7.9 (11 cas, écart ≤ 7,7e-7 mm/j) et validé sur 644 bassins CAMELS (`reports/v6/CEMANEIGE.md`).
- **Bassins influencés** (barrages, prélèvements, karst, glaciers) : structure inadaptée.
- **Extrêmes.** Hors du domaine de calage, la simulation est une extrapolation.
- **Usage.** Ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision de sécurité.

## 9. Reproduire

Tests :

```bash
npm test -- src/__tests__/gr4j.test.ts
```

Recoupement avec airGR (V6) : `npm test -- src/__tests__/gr4jAirgr.test.ts` ; procédure complète au § 6 de
`reports/v6/RECOUPEMENT_AIRGR.md`.

Performances : appeler `runGr4j` sur `syntheticForcing(45, 10)` (fichier `src/lib/models/forcing.ts`).
