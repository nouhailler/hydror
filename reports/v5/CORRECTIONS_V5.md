# HydroR V5 — Corrections et modifications de l'existant

Ce rapport suit le principe de la V5 : **ajouter sans réécrire**. Il recense :

- les modifications apportées au code V4, avec leur justification ;
- les défauts trouvés et corrigés pendant la V5 ;
- ce qui reste volontairement non corrigé.

Aucune fonctionnalité V4 n'a été supprimée. Après chaque étape, la sortie numérique complète des trois bassins de démonstration
a été comparée à la référence V4 : elle est **identique**.

## 1. Modifications du code V4 (justifiées par un besoin V5)

| # | Modification | Besoin V5 | Vérification | Commit |
|---|---|---|---|---|
| M1 | **Moteur de terrain généralisé.**<ul><li>Grilles W × H quelconques, mailles dx ≠ dy, longueurs D8 réelles.</li><li>Masque NoData dans Priority-Flood.</li><li>`buildTerrain` scindé en génération synthétique et analyse commune (`finishTerrain`).</li><li>Nouvel `analyzeDem` pour un MNT réel.</li></ul> | V5.1 : un MNT réel n'est ni carré, ni à mailles carrées, ni sans NoData | 16 puis 22 tests `dem.test.ts` ; sortie V4 identique | ae3c239 |
| M2 | Carte 2D et 3D, rendus, contours, exports GeoJSON, provenance et rapports lisent la grille du modèle au lieu de la constante 144 | V5.1 | Parcours V4 21/21 et import 25/25 | ae3c239 |
| M3 | Exutoire : rayon de recalage paramétrable ; détection d'un bassin tronqué (`edgeContactCells`) | V5.1 : exutoire choisi sur un MNT réel | `dem.test.ts` | c3241de |
| M4 | **Provenance.**<ul><li>Statuts `calculee` et `hypothese` ajoutés aux 6 statuts V4, conservés.</li><li>Catalogue propre aux MNT importés : rien d'inventé (occupation du sol, zonages, stations fictives et enjeux sont « indisponibles »).</li></ul> | V5.7 | `data.test.ts`, parcours import (I10, I15) | 7e2280e |
| M5 | Exports GeoJSON d'un MNT importé : WGS 84 pour un MNT géographique ; sinon CRS du fichier, avec un membre `crs` hors RFC 7946, signalé | V5.1 : coordonnées réelles | Parcours import (I12, I13) | 7e2280e |
| M6 | Écrans Sols et Crues, couches, barre supérieure : adaptés à un MNT importé (pas d'occupation du sol inventée, hypothèses affichées) | V5.1, V5.7 | Parcours import (I15, I16) | 7e2280e |
| M7 | Carte : taille des symboles constante pour un MNT importé ; recadrage après un changement d'exutoire | V5.2 : symboles démesurés après un changement d'exutoire (défaut constaté) | Parcours stations | e2608d0 |
| M8 | Graphiques : les valeurs non finies interrompent le tracé, sans interpolation | V5.2 : lacunes des séries observées | Parcours stations (S8) | e2608d0 |
| M9 | `ENGINE_VERSION` et `package.json` passent de 4.0.0 à 5.0.0. Le pied de page d'un rapport V4 rouvert indique « moteur v4.0.0 (actuel v5.0.0) » | Traçabilité des résultats V5 (mécanisme V4 inchangé) | `data.test.ts` (version dans le GeoJSON) | étape G |

## 2. Défauts trouvés et corrigés pendant la V5

| # | Défaut | Mise en évidence | Correction | Commit |
|---|---|---|---|---|
| D1 | **Recalage de l'exutoire sur une station.** La cellule la plus drainante à moins de 300 m faisait basculer des affluents sur la rivière voisine. | Script `usgs-surfaces.mts`, tuile N46W116 : Gedney 124,7 → 543,3 km² (+336 %), Fish 227,9 → 689,3, Clear Creek 264,2 → 2 688,4 (+918 %) | Si la surface publiée est connue, la cellule retenue est celle dont la surface drainée est la plus proche (rapport logarithmique, égalité départagée par la distance). Gedney −0,9 %, Fish +0,2 %. Le mode est affiché, avec la perte d'indépendance de la comparaison | 1288f8a |
| D2 | **Mémoire d'import sous-estimée.** Le dialogue affichait 131 Mo ; le navigateur en a consommé environ 2,5 fois plus. | Mesure sur la tuile Copernicus réelle | Libellé « Mémoire de calcul estimée », avec la mention « le navigateur peut consommer 2 à 3 fois plus » | 207d88e |
| D3 | Symboles de carte démesurés après un changement d'exutoire sur un MNT importé | Parcours stations | Voir M7 | e2608d0 |
| D4 | **Graphiques de l'écran GR4J étirés** sur grand écran | Capture d'écran | Graphiques placés dans une grille à côté du bilan | c4debe9 |
| D5 | Calage : une recherche par coordonnées s'arrêtait avant l'optimum (KGE 0,9965, X2 bloqué à −1) | Test de calage sur des paramètres connus | Hooke–Jeeves suivi de redémarrages Nelder–Mead : paramètres exacts retrouvés. Corrigé avant livraison | fb68aa2 |

D4 et D5 sont des défauts de développement, corrigés avant le commit de leur étape.

## 3. Corrections de documentation (étape G)

| Document | Correction |
|---|---|
| `VALIDATION_MODELES.md` § 4 et § 7 | « Étape E, à venir » remplacé par les modules livrés et un renvoi à COMPARAISON_OBSERVATIONS |
| `SOURCES_DONNEES_HYDROLOGIQUES.md` § 7 | « Pas de pluie… devra en trouver une source » mis à jour : CSV fourni par l'utilisateur, GHCN-Daily pour la validation |
| `README.md` | Réécrit pour la V5 : écrans, guides, méthodes, 229 tests, avertissement d'usage |
| `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/guides/` | Créés |

## 4. Non corrigé (volontairement ou faute de moyens)

| Point | Raison | Suite |
|---|---|---|
| Calage sur le fil principal (environ 5 s figées pour 50 ans) | Acceptable jusqu'à une vingtaine d'années ; le passage en Worker demande de sérialiser le forçage et les observations | ROADMAP_V6 |
| Bundle principal de 605 kB (avertissement Vite) | Le découpage par écran n'a pas été jugé prioritaire ; le Worker et les décodeurs sont déjà séparés | ROADMAP_V6 |
| Pas de réimport de scénarios, de comparaisons ni de séries observées | Non demandé explicitement ; seul le CSV de simulation se relit comme forçage | ROADMAP_V6 |
| Recoupement de GR4J avec airGR ou hydrogr | Exécution du binaire de référence non autorisée ; jeu airGR inaccessible depuis l'environnement | ROADMAP_V6, priorité haute |
| Rapport A4 sans section GR4J | Le rapport recalcule ses résultats à l'ouverture. GR4J dépend d'un forçage local qu'il faudrait figer dans le rapport | ROADMAP_V6 |
| Pas de relance automatique après un HTTP 429 | Choix : ne pas solliciter un service qui refuse ; l'erreur est affichée | — |
| Scripts de parcours navigateur non versionnés | Comme en V4 : ils dépendent de fichiers téléchargés volumineux | ROADMAP_V6 |
| Limites V4 (méthode rationnelle hors domaine, HAND en plaine) | Hors périmètre V5 ; limites affichées | LIMITES_SCIENTIFIQUES |
