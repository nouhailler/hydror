# Bilan final V4

## Niveaux de validation atteints

| Niveau | Atteint ? | Preuve |
|---|---|---|
| Technique | ✅ | `tsc` sans erreur ; build OK ; 0 vulnérabilité `npm audit` |
| Fonctionnel | ✅ (13 parcours) | AUDIT_TESTS §4 : 21 contrôles sur 21 |
| Numérique | ✅ | 77 tests : valeurs de référence, invariants, conservation, monotonies |
| Scientifique | ⚠️ Partiel | Méthodes classiques correctement codées, mais méthode rationnelle hors domaine et HAND non fiable en plaine |
| Contre observations | ❌ | Impossible : bassins fictifs, aucune observation |

**HydroSphere n’est pas scientifiquement validé.** Les tests logiciels passent, mais cela démontre seulement que le code fait ce que ses formules annoncent.

## Réponses aux 10 questions

**1. Le périmètre initial est-il implémenté ?**
Oui, pour les écrans et les traitements : carte, relief, sols, crues, rapports, exports, persistance. En revanche, trois éléments du périmètre *tel qu’il était présenté* n’existaient pas réellement : les données réelles (MNT 3DEP, CORINE, stations USGS et SNOTEL, zonages Natura 2000 et ZNIEFF), la télémétrie « temps réel » et la pédologie. Ils sont désormais présentés comme procéduraux, simulés ou indisponibles.

**2. Quelles fonctionnalités sont opérationnelles ?**

- Traitement du MNT : comblement, D8, accumulation, délimitation, réseau de Strahler, pentes, HAND.
- Morphométrie et hypsométrie.
- Chaîne de crue en tant que formules : Montana, ARF, rationnelle, hydrogramme corrigé, Manning, HAND.
- Simulateur d’urbanisation.
- Carte interactive et légendes.
- Rapports A4 et impression.
- Exports GeoJSON, CSV, PNG, SVG et JSON.
- Persistance validée.

Détail et cas non vérifiés en V4 : MATRICE_FONCTIONNALITES.

**3. Lesquelles reposent sur des données synthétiques ?**
Toutes celles qui produisent un résultat. Relief, occupation du sol, zonages, enjeux, pluie de projet, débit de base, stations et télémétrie sont générés. Aucun jeu n’a le statut « réel » ou « importé ».

**4. Les calculs sont-ils cohérents et vérifiés ?**
Oui, numériquement :

- conservation de la masse (accumulation, volume de l’hydrogramme) ;
- absence de boucle et descente stricte ;
- valeurs de référence (27,78 m³/s ; ARF de 0,646 ; Manning inverse) ;
- monotonies garanties ;
- valeurs finies et positives dans 10 scénarios ;
- reproductibilité.

Deux incohérences ont été trouvées et corrigées : le débit de base dans l’hydrogramme et le volume non conservé.

**5. Les résultats sont-ils scientifiquement fiables, et avec quelles limites ?**
Non, au sens d’une étude. Ce sont des ordres de grandeur pédagogiques. Limites principales :

- méthode rationnelle appliquée à environ 1 000 km² au lieu de ≤ 10 km² ;
- coefficients de Montana illustratifs et rapports entre périodes de retour fixes ;
- Giandotti empirique ;
- maille de 380 à 450 m, qui sous-estime les pentes ;
- seuils exprimés en cellules ;
- HAND sans hydraulique, très surestimée en terrain plat (28 % du bassin inondé dans le scénario plat) ;
- aucune pédologie ;
- aucune observation.

**6. Quelles anomalies ont été corrigées ?**
13 défauts P0, 11 défauts P1 et 6 défauts P2 (CORRECTIONS_V4). Les principaux :

- identifiants réels supprimés ;
- sources fausses requalifiées ;
- hydrogramme corrigé ;
- avertissement de hors domaine ;
- vocabulaire d’alerte retiré ;
- courbe décorative remplacée ;
- persistance validée ;
- télémétrie continue ;
- provenance des données ;
- 77 tests.

**7. Quels problèmes restent ouverts ?**

- Méthode de crue inadaptée aux grands bassins : nécessite un autre modèle, hors du périmètre V4.
- Télémétrie sans saisonnalité ni lien avec la pluie ; vigilance du nivomètre due au seul cycle diurne.
- Période de retour et scénario d’urbanisation non persistés.
- Rapports recalculés avec le moteur courant (la version est affichée).
- Pied de page du rapport isolé sur la dernière page imprimée.
- Cellules CSV non protégées contre l’injection de formules (risque nul sans import).
- Non vérifiés en V4 : vue 3D, animation de crue, outils de mesure, palette de commandes, accessibilité complète.
- Calcul du terrain sur le fil principal (75 à 150 ms).

**8. L’application est-elle prête pour des démonstrations, des analyses exploratoires ou des études opérationnelles ?**

- **Démonstrations et enseignement : oui.** Les données fictives sont clairement signalées.
- **Analyses exploratoires : non, pas sur des territoires réels**, puisqu’aucune donnée réelle ne peut être importée. On peut seulement explorer la sensibilité des méthodes sur des bassins fictifs.
- **Études opérationnelles : non.**

**9. Manque-t-il des fonctionnalités indispensables ?**
Pour un usage au-delà de la démonstration, oui :

- l’import d’un MNT réel (et d’un CRS) ;
- un modèle pluie–débit adapté aux grands bassins ;
- des données hydrométriques observées.

Pour la démonstration, rien d’indispensable ne manque.

**10. Quelles évolutions justifieraient une V5 ?**
Par ordre de priorité :

1. Import d’un MNT avec Web Worker.
2. Sources hydrométriques ouvertes (Hub’Eau, USGS NWIS).
3. Comparaison entre observation et simulation.
4. Sensibilité et incertitudes.

Puis export géoréférencé et multi-scénarios. Voir ROADMAP_V5.

## Critères d’acceptation (phase 10)

| Critère | État |
|---|---|
| Fonctionnalités classées par statut réel | ✅ MATRICE_FONCTIONNALITES |
| Plus aucune donnée fictive présentée comme réelle | ✅ (tests `data.test.ts` + revue des libellés) |
| Identifiants environnementaux incohérents corrigés sans en inventer | ✅ supprimés ; codes `DEMO-…` explicitement fictifs |
| Bassins de démonstration signalés comme tels dans l’application | ✅ |
| Statut de chaque jeu de données | ✅ `provenance.ts` |
| Séries synthétiques signalées dans les graphiques, tableaux, rapports et exports | ✅ |
| Méthodes documentées (formule, entrées, unités, hypothèses, limites, contrôles, références) | ✅ VALIDATION_SCIENTIFIQUE |
| Scénarios de référence exécutés | ✅ 10 scénarios |
| Pas de surprécision ; zones potentielles distinguées de la simulation hydraulique | ✅ |
| Rapports complets (bassin, sources, date, paramètres, méthodes, résultats, unités, limites, statut) | ✅ |
| Tests vérifiant des résultats attendus, réellement exécutés | ✅ 77 sur 77 |
| install / TypeScript / lint / tests / build exécutés | ✅ (lint = `tsc` : ESLint n’existe pas dans le projet et n’a pas été ajouté) |
| Aucune fonctionnalité supprimée, aucune dépendance payante, aucun backend | ✅ |
| Validation contre des observations réelles | ❌ **Non atteignable** : aucune donnée réelle dans le périmètre |
| Parcours non automatisés (3D, animation, mesure, palette) | ⚠️ Non vérifiés en V4 |
