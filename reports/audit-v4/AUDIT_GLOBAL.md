# HydroSphere (dépôt hydror) — Audit global V4

Date : 20 décembre 2026 · Version du moteur après audit : 4.0.0

## 1. Démarche

1. **Audit** sans modification :
   - lecture du README et du code complet (`hydro.ts`, `flood.ts`, `render.ts`, `telemetry.ts`, `AppState.tsx`, vues et exports) ;
   - historique git (prototype d’origine `83cc0b3`) ;
   - vérification en ligne des identifiants géographiques ;
   - scénarios numériques de référence avant correction.
2. **Consolidation** : corrections P0, puis P1, puis P2, sans réécriture ni suppression de fonctionnalité.
3. **Validation** : TypeScript, 77 tests automatisés, build, 13 parcours Playwright sur le build de production, rendu PDF.
4. **Documentation** : les 11 documents de ce dossier et le README.

## 2. Classement initial des fonctionnalités

| Catégorie | Fonctionnalités |
|---|---|
| Opérationnelles | Traitement du MNT (comblement, D8, accumulation, délimitation, Strahler, pentes, HAND) ; morphométrie ; hypsométrie ; méthode rationnelle et Manning (en tant que formules) ; carte interactive ; rapports et impression ; exports PNG, SVG et CSV ; persistance de base |
| Simulées ou synthétiques | Relief, occupation du sol, zonages, enjeux, pluie de projet, débit de base, stations et télémétrie : **tout le contenu des bassins est généré** |
| Non vérifiées (avant V4) | Tous les calculs : aucun test n’existait ; identifiants géographiques |
| Annoncées mais absentes ou fausses | « CORINE Land Cover », « télémétrie temps réel », « DEM 10 m USGS 3DEP », « UTM 11N », codes HUC, Natura 2000 et ZNIEFF, stations USGS et SNOTEL ; orientation (aspect) ; pédologie |

## 3. Principaux constats

1. **P0 — Données.** Des bassins entièrement synthétiques portaient des identifiants réels (USGS, HUC, Natura 2000 français) et des mentions de sources réelles (3DEP, CORINE). Certains étaient même erronés : une station du Montana, une rivière mal nommée. → AUDIT_DONNEES_GEO.
2. **P0 — Calcul.** L’hydrogramme retranchait le débit de base au lieu de l’ajouter. Son volume était inférieur d’environ 10 % au volume de la méthode rationnelle. → VALIDATION_SCIENTIFIQUE §3.4.
3. **P0 — Domaine des méthodes.** La méthode rationnelle (domaine ≤ 10 km²) était appliquée à des bassins de 980 à 1 430 km² sans avertissement. L’emprise HAND était présentée comme une « surface inondée », avec des « vigilances » au vocabulaire officiel.
4. **P0 — Visualisation.** Le mini-hydrogramme de la synthèse était une courbe décorative.
5. **P1.** Persistance non validée ; télémétrie trouée après une mise en veille ; coefficients C dupliqués ; export JSON sans statut ; pas de version du moteur dans les rapports.
6. **Qualité.** Aucun test automatisé avant la V4.

## 4. Résultat

- Tous les défauts P0 et P1 listés ci-dessus sont corrigés (CORRECTIONS_V4).
- Chaque jeu de données porte un statut. Aucun n’est présenté comme réel.
- 77 tests automatisés vérifient des valeurs attendues ; 21 contrôles de parcours réussissent.
- Les calculs sont **numériquement vérifiés**. Ils ne sont **pas validés scientifiquement** : aucune observation n’existe pour des bassins fictifs, et la méthode de crue est utilisée hors de son domaine.

## 5. Documents

| Document | Contenu |
|---|---|
| MATRICE_FONCTIONNALITES.md | Inventaire et statut de chaque fonctionnalité |
| AUDIT_DONNEES_GEO.md | Identifiants vérifiés, corrections, structure de provenance |
| VALIDATION_SCIENTIFIQUE.md | Formules, unités, hypothèses, limites, scénarios de référence |
| AUDIT_TELEMETRIE.md | Génération, saisonnalité, corrections |
| AUDIT_INTERFACE.md | Correspondance entre visuels et calculs, libellés, états, accessibilité |
| AUDIT_EXPORTS.md | Contenu des rapports et des exports |
| AUDIT_TESTS.md | Outillage, résultats exécutés, couverture |
| CORRECTIONS_V4.md | Liste des corrections P0, P1 et P2 |
| ROADMAP_V5.md | Évaluation des évolutions possibles |
| BILAN_FINAL_V4.md | Réponses aux 10 questions et critères d’acceptation |
