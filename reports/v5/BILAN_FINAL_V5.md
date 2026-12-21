# HydroR V5 — Bilan final

Date : 21 décembre 2026. Version du moteur : 5.0.0. Branche `claude/eager-wright-g16q7j`.
Toutes les vérifications citées ont été **exécutées** ; les preuves sont dans les rapports de `reports/v5/`.

> **HydroR n'est pas opérationnel** pour des études réglementaires, l'alerte de crue ou des décisions de sécurité. Aucune
> validation indépendante n'a été menée. La V5 est techniquement, fonctionnellement et numériquement vérifiée, et partiellement
> confrontée à des données réelles. Elle n'est **pas scientifiquement validée**.

## 1. Statut des fonctionnalités

Statuts :

- **Terminé** : implémenté et vérifié par des tests automatisés et un parcours navigateur.
- **Partiel** : une partie de l'exigence n'est pas couverte (précisée).
- **Non implémenté**.
- **Bloqué** : empêché par une contrainte extérieure (précisée).

### V5.1 — Import de MNT (P0)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| GeoTIFF, compressé ou non | Terminé | `geotiff.test.ts` (35), parcours import 25/25 |
| Métadonnées, CRS, résolution, dimensions, unités, NoData, intégrité, emprise | Terminé | `geotiff.test.ts` (11 cas d'erreur, NoData sous 4 formes) |
| Aucune distance métrique sur des degrés | Terminé | Tables WGS 84 vérifiées |
| Prévisualisation, découpe, messages explicites | Terminé | Parcours import (I1 à I7) |
| Limite de taille, estimation mémoire, traitement par blocs, progression | Terminé | Plan à 1 048 576 cellules ; lecture par bandes ; Worker. L'estimation mémoire sous-évalue d'environ 2,5 fois et l'interface le signale (une seule mesure) |
| Gestion des erreurs mémoire | Partiel | Prévention par le plafond et l'estimation ; aucun rattrapage d'un dépassement mémoire réel du navigateur |
| Écoulement, accumulation, comblement, réseau, bassin, pentes, Strahler | Terminé | `dem.test.ts` (22), moteur V4 généralisé |
| Sous-bassins | Non implémenté | Un seul bassin par exutoire ; changer d'exutoire redélimite |
| Comparaison à un jeu de référence connu | Terminé (géométrie) | 6 bassins Copernicus, de −3,6 % à +4,5 % de la surface publiée (IMPORT_MNT § 5) |
| Modèle synthétique V4 disponible | Terminé | Sortie numérique identique ; parcours V4 21/21 |
| Mosaïque de tuiles | Non implémenté | Documenté (guide IMPORT_MNT) |

### V5.2 — Connecteurs hydrologiques (P0)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Recherche géographique, carte, métadonnées, sélection | Terminé | Parcours stations 21/21, USGS 7/7 |
| Chroniques, période, lacunes, conversion d'unités | Terminé | `obs.test.ts` (18) ; restitution fidèle : QmM Hub'Eau à 0,021 % près au plus ; USGS identique à `nwis/dv` |
| Provenance par observation (station, organisme, unité, date de récupération, statut, période) | Terminé | Exports CSV et JSON (S9 à S12) |
| Paramètres mesurés | Partiel | Débit moyen journalier seulement ; ni hauteurs ni autres paramètres |
| Erreurs réseau, cache local, actualisation, hors ligne | Terminé | Parcours S15 à S19 ; erreurs typées (429, panne, délai) |
| API USGS anonyme | Fonctionnel, avec réserve | Quota HTTP 429 observé pendant l'étape C ; affiché sans relance |

### V5.3 — Modèle pluie–débit (P1)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Étude comparative préalable, choix argumenté | Terminé | VALIDATION_MODELES § 2 : rationnelle, hydrogramme unitaire, GIUH, GR4J, famille GR, HBV, TOPMODEL |
| GR4J (un seul modèle, architecture séparée) | Terminé | `src/lib/models/` ; `gr4j.test.ts` (36) |
| Résultats : hydrogramme, pointe, volume, durée, paramètres, hypothèses, entrées, limites, provenance | Terminé | Parcours model 19/19 ; exports |
| Bilan de volume contrôlé | Terminé | Résidu affiché ; conservation de la masse testée |
| Reproductibilité, jeux de référence | Partiel | Cas calculés à la main et invariants. Pas de recoupement avec airGR ou hydrogr : **bloqué**, exécution non autorisée et jeu inaccessible |
| Méthode rationnelle conservée avec ses limites | Terminé | Inchangée ; avertissement hors domaine |
| Source de pluie intégrée | Non implémenté | Pluie et ETP à fournir en CSV (choix documenté : aucune source sans compte n'était joignable) |

### V5.4 — Comparaison observations / simulations (P1)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Station, période, alignement temporel, valeurs manquantes | Terminé | `compare.test.ts` ; parcours compare 17/17 |
| Graphiques superposés, pointes, volumes, régime, écarts | Terminé | Parcours compare (C7, C8) |
| NSE, KGE, RMSE, MAE, biais, PBIAS : définition, lecture, conditions, refus si données inadaptées | Terminé | Valeurs calculées à la main ; refus testés (C15 et unitaires) |
| Export | Terminé | CSV et JSON (C11, C12) |
| Calage avec test en deux périodes | Terminé | Paramètres connus retrouvés ; 5 bassins réels |
| Confrontation réelle | Terminé (portée limitée) | 5 bassins océaniques : NSE de contrôle de 0,67 à 0,89, supérieur à la référence (COMPARAISON_OBSERVATIONS) |

### V5.5 — Sensibilité et incertitudes (P1)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Variation contrôlée, paramètres influents, pointes, volumes, visualisation | Terminé | `sensitivity.ts` ; tableaux sur 5 bassins (ANALYSE_SENSIBILITE) |
| Jeux de paramètres, comparaison de simulations | Terminé | Via les scénarios (V5.6) |
| Distinction paramétrique / données / structurelle / initiale | Terminé (documentée) | ANALYSE_SENSIBILITE § 2 ; mention dans l'interface |
| Analyse d'incertitude probabiliste | Non implémenté (volontaire) | Aucune méthode statistique justifiée : il n'y a donc pas de résultat probabiliste |

### V5.6 — Scénarios (P2)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Création, duplication, modification indépendante, comparaison, sauvegarde locale, export | Terminé | `gr4jScenarios.test.ts` (13) ; parcours scénarios 15/15 |
| Conditions initiales différentes, paramètres météorologiques modifiés | Terminé | État initial S/X1 et R/X3 ; facteurs pluie / ETP (hypothèses) |
| Épisode pluvieux intense, pluie prolongée | Partiel | Seuls des facteurs uniformes existent ; un épisode synthétique doit être fourni dans le CSV de forçage |
| Conserver les données ayant servi au calcul | Partiel | Les paramètres sont conservés ; les données sont référencées par une empreinte, et le recalcul est refusé si elles changent. Le forçage n'est pas copié dans le scénario |
| Historique | Partiel | Date de création seulement ; pas d'historique des versions d'un scénario |

### V5.7 — Provenance (P0)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Statuts réelle, calculée, synthétique, reconstituée, importée, hypothèse | Terminé | Catalogue et statuts par observation |
| Source, date, licence, résolution, unité, méthode, période, CRS, limites | Terminé | Fiches MNT et station ; en-têtes et champs des exports |
| Visible dans l'interface, les fiches, les simulations, les exports JSON | Terminé | Parcours import, stations, model, compare, scénarios |
| Visible dans les rapports A4 | Partiel | MNT, station à l'exutoire et hypothèses présents ; résultats GR4J absents du rapport A4 (ils ont leurs propres exports) |
| Aucune donnée synthétique présentée comme une observation | Terminé | Forçage synthétique étiqueté ; comparaison bloquée sur le bassin de démonstration (C1) |

## 2. Tests exécutés et résultats réels

| Vérification | Résultat |
|---|---|
| `tsc --noEmit` | 0 erreur |
| `npm test` | 229 / 229 (11 fichiers) |
| `npm run build` | Réussi |
| `npm audit` | 0 vulnérabilité |
| Non-régression numérique V4 | Identique |
| Parcours navigateur | 125 / 125 (V4 21, import 25, stations 21, USGS 7, GR4J 19, comparaison 17, scénarios 15) |
| Scripts sur données réelles | MNT Copernicus (6 bassins), connecteurs (Hub'Eau, USGS), GR4J sur 6 bassins (5 évalués) |

Détail : AUDIT_TESTS.md.

## 3. Régressions

**Aucune régression constatée.** La sortie numérique V4 est identique, et les 21 contrôles des parcours V4 sont réussis.

Seul changement visible sur un rapport V4 rouvert : le pied de page indique « moteur v4.0.0 (actuel v5.0.0) ».

## 4. Performances mesurées

| Opération | Mesure |
|---|---|
| Analyse d'un MNT de 1 M de cellules (Node) | 1,5 s |
| Tuile réelle de 864 000 cellules (navigateur, Worker) | 7,5 s à l'import, 3,1 s au rechargement |
| Simulation GR4J de 100 ans | 15 ms |
| Calage sur 10 ans / 50 ans | 0,8 s / 5,0 s, **interface figée** pendant ce temps |
| Comparaison de 4 scénarios sur 100 ans | 0,11 s |
| Bundle principal | 605 kB (195 kB gzip) |

Détail : AUDIT_PERFORMANCES.md.

## 5. Limites scientifiques (résumé)

- Débits journaliers ; pluie fournie par l'utilisateur ; GR4J global et sans neige.
- Confrontation réelle limitée à 5 bassins océaniques de plaine. Le volume y est sous-estimé en contrôle, de −3,9 % à −19,4 %.
- Aucun recoupement avec une implémentation de référence de GR4J.
- Sensibilité locale, non probabiliste.
- Méthode rationnelle hors domaine sur les grands bassins ; HAND non fiable en plaine (limites V4).

Détail : LIMITES_SCIENTIFIQUES.md.

## 6. Dépendances externes

| Dépendance | Nature | Licence | Obligatoire ? |
|---|---|---|---|
| `geotiff` 3.0.5 | Bibliothèque, dans le Worker | MIT | Seulement pour importer un MNT |
| Hub'Eau Hydrométrie v2 | API publique, sans clé | Licence Ouverte Etalab | Non (hors ligne possible) |
| USGS Water Data OGC API v1 | API publique, sans clé, quota non publié | Domaine public | Non |
| NOAA GHCN-Daily, Copernicus DEM | Données utilisées pour la validation seulement, hors application | Ouvertes | Non |

Aucun backend, aucun compte, aucun service cloud obligatoire.

## 7. Points restant à traiter

1. Recoupement de GR4J avec airGR ou hydrogr sur une longue chronique. C'est la priorité scientifique. *Réalisé en V6.1 (reports/v6/RECOUPEMENT_AIRGR.md).*
2. Calage dans un Web Worker, pour ne plus figer l'interface.
3. Résultats GR4J dans le rapport A4 (forçage figé dans le rapport).
4. Réimport des scénarios et des comparaisons.
5. Versionnage des parcours navigateur.
6. Sous-bassins ; mosaïque de MNT ; neige (CemaNeige).

## 8. Critères de validation finale (cahier des charges § 17)

| Critère | État |
|---|---|
| Acquis V4 préservés | Oui (sortie identique, 21/21) |
| Import MNT fonctionnel et exploité dans les calculs | Oui |
| Connecteurs fonctionnels ou limitations documentées | Oui (quota USGS documenté) |
| Données réelles et synthétiques distinguées | Oui |
| Moteur hydrologique documenté et testé | Oui (GR4J) ; recoupement externe bloqué |
| Comparaisons avec observations possibles | Oui |
| Indicateurs correctement calculés | Oui (cas calculés à la main) |
| Scénarios fonctionnels | Oui, avec les limites du § 1 |
| Exports avec provenance | Oui |
| Tests automatisés et build | Oui |
| Aucun défaut critique connu masqué | Oui : défauts et limites listés dans CORRECTIONS_V5 et LIMITES_SCIENTIFIQUES |
| Documentation conforme à la version livrée | Oui (README, CHANGELOG, architecture, guides, rapports mis à jour à l'étape G) |

### Niveaux de validation

| Niveau | Atteint |
|---|---|
| 1. Technique | Oui |
| 2. Fonctionnelle | Oui (parcours exécutés) |
| 3. Numérique | Oui |
| 4. Sur données réelles | Partielle |
| 5. Scientifique | **Non** |

## 9. Recommandations pour la V6

Voir ROADMAP_V6.md.
