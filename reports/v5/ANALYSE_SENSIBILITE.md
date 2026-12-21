# HydroR V5 — Analyse de sensibilité (V5.5)

Statut : **implémentée (carte « Sensibilité » de l'écran GR4J), testée, appliquée à 5 bassins réels**.

> **Ceci n'est pas une analyse d'incertitude.** Aucune loi de probabilité n'est supposée, aucun
> intervalle de confiance n'est produit, les amplitudes de variation sont des choix fixés, et les
> interactions entre facteurs ne sont pas explorées. Les écarts donnés ci-dessous décrivent la
> réponse du modèle à des perturbations choisies, pas la probabilité d'un résultat.

## 1. Méthode

Analyse locale **un facteur à la fois** (OAT), autour du jeu de paramètres courant
(`src/lib/models/sensitivity.ts`, 15 simulations) :

| Groupe | Facteur | Variation |
|---|---|---|
| Paramètres | X1, X3, X4 | ± 20 % (X4 ≥ 0,5 j) |
| Paramètres | X2 | ± 1 mm/j (X2 peut être nul ou négatif : une variation relative n'aurait pas de sens) |
| Conditions initiales | taux de remplissage S/X1 et R/X3 | 0,1 et 0,9 (défaut 0,3 / 0,5), avec la mise en route configurée |
| Entrées | pluie | × 0,9 et × 1,1 |
| Entrées | ETP | × 0,9 et × 1,1 |

Pour chaque perturbation : pointe journalière (m³/s), volume écoulé (hm³) et, si un débit
observé est chargé, KGE et NSE (mêmes conditions de calcul que la comparaison, voir
COMPARAISON_OBSERVATIONS.md § 2.3).

## 2. Sensibilité et types d'incertitude

| Type d'incertitude | Ce que l'outil montre | Ce qu'il ne montre pas |
|---|---|---|
| **Paramétrique** | l'effet de ± 20 % (± 1 mm/j pour X2) sur chaque paramètre isolément | l'équifinalité, les compensations entre paramètres, une distribution a posteriori |
| **Données d'entrée** | l'effet d'un biais uniforme de ± 10 % sur la pluie ou l'ETP | les erreurs aléatoires, la variabilité spatiale de la pluie, les erreurs de mesure des débits observés |
| **Structurelle** | rien | l'écart dû au choix de GR4J lui-même ; seul un autre modèle (ou une famille de modèles) le révélerait |
| **Conditions initiales** | l'effet de réservoirs presque vides ou presque pleins au début de la mise en route | — |

## 3. Vérifications automatisées

Dans `compare.test.ts` (forçage synthétique) :

- 15 simulations, 7 lignes ; la référence est identique à la simulation non perturbée ;
- sens de variation attendus : plus de pluie → plus de volume, plus d'ETP → moins de volume,
  X2 plus grand → plus de volume, X1 plus grand → moins de volume, X4 plus grand → pointe
  journalière plus faible (sur ce cas ; voir § 5 pour des contre-exemples réels) ;
- sans mise en route, l'écart de volume entre réservoirs initialement vides et pleins est plus
  de 5 fois supérieur à l'écart obtenu avec 365 jours de mise en route ;
- avec un débit « observé » égal à la simulation, le KGE de référence vaut 1 et celui d'une
  variante est inférieur à 1.

Le parcours `e2e/compare.cjs` lance l'analyse dans le navigateur et vérifie le tableau
(7 facteurs, 3 groupes, KGE par variante, mention « non probabiliste »).

## 4. Résultats sur bassins réels

Obtenus par `scripts/validation/gr4j-reel.mts` (données et méthode : COMPARAISON_OBSERVATIONS.md
§ 4.1), sur la **période de contrôle 2013–2023**, autour du jeu calé sur 2002–2012, avec une mise en
route de 365 jours. Écarts relatifs à la référence ; KGE calculés contre les débits observés.

### J7214010 Flume à Pacé (référence : pointe 11,3 m³/s, volume 201 hm³, KGE 0,80)

| Facteur | Pointe bas / haut | Volume bas / haut | KGE bas / haut |
|---|---|---|---|
| X1 ± 20 % | +6,6 % / −6,8 % | +6,8 % / −5,2 % | 0,88 / 0,72 |
| X3 ± 20 % | +1,4 % / −1,6 % | −0,0 % / +0,0 % | 0,82 / 0,78 |
| X4 ± 20 % | −1,2 % / +0,1 % | −0,1 % / +0,0 % | 0,78 / 0,81 |
| X2 ± 1 mm/j | −13,7 % / +14,6 % | −28,5 % / +60,6 % | 0,52 / 0,49 |
| Réservoirs initiaux 0,1 / 0,9 | −0,0 % / +0,0 % | −0,0 % / +0,0 % | 0,80 / 0,80 |
| Pluie ± 10 % | −16,5 % / +15,8 % | −23,6 % / +25,2 % | 0,54 / 0,80 |
| ETP ± 10 % | +1,9 % / −1,9 % | +12,7 % / −10,5 % | 0,84 / 0,72 |

### J7483010 Seiche à Bruz (référence : pointe 90,6 m³/s, volume 1 657 hm³, KGE 0,87)

| Facteur | Pointe bas / haut | Volume bas / haut | KGE bas / haut |
|---|---|---|---|
| X1 ± 20 % | +3,8 % / −4,1 % | +6,5 % / −5,5 % | 0,86 / 0,82 |
| X3 ± 20 % | +1,2 % / −1,5 % | −1,8 % / +1,4 % | 0,86 / 0,87 |
| X4 ± 20 % | +2,4 % / −5,0 % | +0,2 % / −0,2 % | 0,87 / 0,87 |
| X2 ± 1 mm/j | −13,6 % / +14,5 % | −22,7 % / +48,6 % | 0,64 / 0,53 |
| Réservoirs initiaux 0,1 / 0,9 | −0,0 % / +0,0 % | −0,0 % / +0,0 % | 0,87 / 0,87 |
| Pluie ± 10 % | −14,7 % / +14,4 % | −22,0 % / +23,5 % | 0,64 / 0,73 |
| ETP ± 10 % | +1,3 % / −1,3 % | +10,2 % / −8,6 % | 0,87 / 0,81 |

### J7353010 Meu à Montfort (référence : pointe 59,5 m³/s, volume 1 079 hm³, KGE 0,85)

| Facteur | Pointe bas / haut | Volume bas / haut | KGE bas / haut |
|---|---|---|---|
| X1 ± 20 % | +4,2 % / −4,5 % | +6,5 % / −5,4 % | 0,88 / 0,78 |
| X3 ± 20 % | +0,6 % / −0,8 % | −0,5 % / +0,4 % | 0,85 / 0,84 |
| X4 ± 20 % | +14,9 % / −1,1 % | +0,0 % / −0,0 % | 0,84 / 0,84 |
| X2 ± 1 mm/j | −15,5 % / +16,3 % | −32,3 % / +81,4 % | 0,52 / 0,23 |
| Réservoirs initiaux 0,1 / 0,9 | −0,0 % / +0,0 % | −0,0 % / +0,0 % | 0,85 / 0,85 |
| Pluie ± 10 % | −14,2 % / +13,8 % | −22,1 % / +23,5 % | 0,61 / 0,77 |
| ETP ± 10 % | +1,3 % / −1,3 % | +10,6 % / −8,9 % | 0,86 / 0,78 |

### J3413030 Elorn à Plouédern (référence : pointe 54,3 m³/s, volume 1 892 hm³, KGE 0,84)

| Facteur | Pointe bas / haut | Volume bas / haut | KGE bas / haut |
|---|---|---|---|
| X1 ± 20 % | +5,2 % / −5,0 % | +1,1 % / −0,7 % | 0,89 / 0,80 |
| X3 ± 20 % | +6,2 % / −5,3 % | +0,3 % / −0,2 % | 0,86 / 0,83 |
| X4 ± 20 % | −5,8 % / +1,2 % | −0,0 % / +0,0 % | 0,84 / 0,84 |
| X2 ± 1 mm/j | −4,4 % / +4,5 % | −9,4 % / +10,6 % | 0,75 / 0,93 |
| Réservoirs initiaux 0,1 / 0,9 | −0,0 % / +0,0 % | −0,0 % / +0,0 % | 0,84 / 0,84 |
| Pluie ± 10 % | −16,5 % / +16,6 % | −16,9 % / +17,1 % | 0,64 / 0,92 |
| ETP ± 10 % | +1,2 % / −1,2 % | +6,9 % / −6,4 % | 0,89 / 0,79 |

### K4873120 Brenne à Villedômer (référence : pointe 28,1 m³/s, volume 328 hm³, KGE 0,67)

| Facteur | Pointe bas / haut | Volume bas / haut | KGE bas / haut |
|---|---|---|---|
| X1 ± 20 % | +18,3 % / −17,6 % | +9,1 % / −7,7 % | 0,75 / 0,58 |
| X3 ± 20 % | +12,9 % / −11,1 % | −4,4 % / +3,6 % | 0,66 / 0,67 |
| X4 ± 20 % | −11,3 % / −15,6 % | +0,4 % / −0,6 % | 0,66 / 0,65 |
| X2 ± 1 mm/j | −8,8 % / +10,5 % | −18,5 % / +29,3 % | 0,50 / 0,82 |
| Réservoirs initiaux 0,1 / 0,9 | +0,0 % / +0,0 % | −0,0 % / +0,0 % | 0,67 / 0,67 |
| Pluie ± 10 % | −31,8 % / +33,0 % | −24,9 % / +27,3 % | 0,41 / 0,81 |
| ETP ± 10 % | +6,2 % / −6,1 % | +11,7 % / −9,8 % | 0,75 / 0,59 |

## 5. Observations

1. **X2 (échanges souterrains) domine le volume** pour les quatre bassins bretons : ± 1 mm/j
   change le volume de −32 % à +81 % (Meu), de façon asymétrique. Sur ces petits débits
   spécifiques, 1 mm/j représente une part importante de l'écoulement annuel. Ce paramètre est
   aussi le moins contraint physiquement : sa valeur calée absorbe une partie des erreurs de
   pluie et d'ETP.
2. **Un biais de pluie de ± 10 % change le volume de ± 17 à 27 %** : l'écoulement amplifie le
   biais de pluie (l'ETP réelle varie peu). La donnée de pluie est, avec X2, le premier facteur
   de volume sur ces bassins.
3. **ETP ± 10 % → volume −6 % à −10 % / +7 % à +13 %**, effet faible sur les pointes.
4. **Conditions initiales : effet nul (arrondi à 0,0 %) avec 365 jours de mise en route** sur
   tous les bassins. Sans mise en route, l'effet n'est pas négligeable (test automatisé, § 3).
5. **X4 a un effet non monotone sur la pointe journalière** (Meu +14,9 % / −1,1 % ; Brenne
   −11,3 % / −15,6 %). C'est attendu : avec un pas de temps journalier, l'hydrogramme unitaire
   est discrétisé en quelques ordonnées, et une variation de X4 redistribue l'écoulement entre
   jours voisins. La pointe journalière n'est donc pas une fonction lisse de X4.
6. **KGE plus élevé après perturbation.** Pour l'Elorn (pluie + 10 % : 0,84 → 0,92 ; X2 + 1 :
   0,93) et la Brenne (X2 + 1 : 0,67 → 0,82 ; pluie + 10 % : 0,81), une perturbation améliore
   le contrôle. C'est cohérent avec le volume sous-estimé en contrôle (COMPARAISON_OBSERVATIONS
   § 4.3), mais cela ne prouve ni un défaut de la pluie ni un mauvais calage : le jeu a été calé
   sur une autre période, et une telle amélioration sur la période de contrôle relève d'un
   recalage, pas d'une validation.

Ces observations valent pour ces 5 bassins, cette période, ces amplitudes et ces données.
Elles ne se généralisent pas sans nouvelle analyse.

## 6. Limites

- Analyse locale : la réponse autour d'un autre jeu de paramètres peut être différente.
- Un facteur à la fois : aucune interaction (par exemple X1 × X2) n'est mesurée.
- Amplitudes fixées (± 20 %, ± 1 mm/j, ± 10 %) sans justification probabiliste ; elles ne
  représentent pas l'incertitude réelle de chaque facteur.
- Biais uniformes de pluie et d'ETP : les erreurs réelles sont aléatoires, saisonnières et
  spatiales.
- Incertitude structurelle et incertitude des débits observés (courbe de tarage) non traitées.
- Pas de méthode globale (Sobol, Morris), pas d'échantillonnage Monte-Carlo, pas de GLUE :
  envisagés pour une version ultérieure, à la condition de documenter les lois supposées.
