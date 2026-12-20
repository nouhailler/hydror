# Validation scientifique des calculs

Fichiers examinés : `src/lib/hydro.ts`, `src/lib/flood.ts`, `src/lib/render.ts`, `src/state/AppState.tsx` et `src/state/telemetry.ts`.

## 0. Ce que « validé » veut dire ici

| Niveau | Question | État V4 |
|---|---|---|
| Technique | Le code compile, se construit et s’exécute sans erreur | ✅ tsc, build, 21 contrôles de parcours |
| Fonctionnel | Les parcours utilisateur aboutissent | ✅ 13 parcours (voir AUDIT_TESTS) |
| Numérique | Les algorithmes donnent les résultats attendus sur des cas de référence ; invariants respectés | ✅ 77 tests automatisés |
| Scientifique | Les méthodes sont appropriées au domaine d’application, avec des limites connues | ⚠️ **Partiel** : méthodes reconnues, mais appliquées hors de leur domaine usuel (voir §3) |
| Contre observations | Les résultats reproduisent des mesures | ❌ **Impossible** : les bassins sont synthétiques, aucune donnée observée |

**HydroSphere n’est pas « scientifiquement validé ».** Il est vérifié numériquement. Il applique des méthodes classiques à des données de démonstration, avec des limites explicites.

## 1. Traitement du MNT

| Étape | Méthode | Vérification | Résultat |
|---|---|---|---|
| Comblement | Priority-Flood + ε (Barnes et al., 2014) | Cuvette de 20 m sur un plan incliné | Fond relevé à 169,00x m, soit le seuil de débordement ; aucune cellule abaissée |
| Directions | D8, plus grande pente, distance diagonale √2 | Plan incliné | 100 % des cellules orientées vers la pente |
| Boucles et plats | Directions issues de l’arbre Priority-Flood, ε garantit une descente stricte | 3 bassins | 0 boucle, 0 pas non descendant |
| Accumulation | Parcours topologique (altitude décroissante) | Somme des sorties = nombre de cellules | Conservation exacte |
| Délimitation | Arbre amont de l’exutoire | accOutlet = maskCount | Démo A 7 116, Démo B 6 855, Démo C 6 802 : égalité |
| Bords | Cellules de bord = puits (dir = −1) | Test D8 | Conforme |
| Strahler | Incrément quand ≥ 2 affluents d’ordre maximal | Réseau construit à la main (3 sources) | Ordres 1/1/1 → 2 ; un affluent d’ordre 1 sur un ordre 2 ne l’élève pas ; Rb = 3 |
| Pente | Horn 3 × 3 | Bornes | ≥ 0, finie |
| Orientation | — | — | **Absente** |

### Effets de la résolution

La maille est déduite de la surface : cellKm = √(A / nombre de cellules), soit 379 à 448 m. Elle a plusieurs conséquences :

- La pente moyenne (6,5 à 7,1°) est **sous-estimée** par rapport à un relief de montagne réel, à cause du lissage du gradient.
- Les seuils en cellules ont un équivalent en surface qui dépend de la maille. HAND = 70 cellules ≈ 10 à 14 km². La plaine alluviale = 22 cellules.
- La densité de drainage dépend du seuil de genèse choisi. Le test « réseau monotone en seuil » le vérifie.

## 2. Paramètres morphométriques

| Paramètre | Formule | Unité | Vérification |
|---|---|---|---|
| Surface | **Paramètre imposé** `targetAreaKm2` | km² | Test : surface = paramètre (6 décimales) |
| Périmètre | Contour en escalier × π/4 | km | Approché ; Kc ≥ 1 vérifié |
| Gravelius Kc | 0,282 P / √A | — | 1,33 / 1,44 / 1,33 |
| Intégrale hypsométrique | (Hmoy − Hmin) / (Hmax − Hmin) | — | 0,46 / 0,44 / 0,54, dans ]0 ; 1[ |
| Longueur du talweg | Somme des pas D8 de la source la plus éloignée | km | 66,1 / 54,6 / 61,8 |
| Pente du talweg | (z85 − z10) / (0,75 L) | m/m | 0,025 / 0,020 / 0,022 |
| tc (Giandotti) | (4√A + 1,5 L) / (0,8 √(Hmoy − Hmin)) | h | Recalcul exact dans le test ; 9,9 / 9,2 / 8,5 h |
| C composite | Σ pᵢ Cᵢ | — | Recalcul exact ; 0,30 / 0,37 / 0,28 |

Limite : Giandotti est une formule empirique établie sur des bassins italiens d’environ 170 à 70 000 km². Elle est utilisable ici en ordre de grandeur. Elle n’est pas transposable sans contrôle sur d’autres climats.

## 3. Chaîne de crue

### 3.1 Pluie de projet (Montana)

- Formule : i(T, t) = a₁₀₀ · r(T) · t^(−b), avec r = 0,64 / 0,80 / 1 pour T = 10 / 30 / 100 ans.
- Unités : i en mm/h, t en h.
- Plancher de durée : t ≥ 15 min.
- Hypothèses :
  - durée de pluie = tc ;
  - pluie uniforme sur le bassin.
- Limites :
  - coefficients **illustratifs** ;
  - rapports entre périodes de retour **fixes**, au lieu d’un ajustement statistique (GEV ou Gumbel).
- Vérification : valeur de référence (a = 40, b = 0,5, t = 4 h, soit 20 mm/h) et monotonie en t et en T.

### 3.2 Abattement spatial

- Formule : ARF = 1 − 0,3549 · d^(−0,4272) · (1 − e^(−0,005792 A)), bornée à [0 ; 1] (Leclerc et Schaake, 1972, ajustement des courbes TP-29).
- Vérifications :
  - ARF(0) = 1 ;
  - ARF(1 000 km², 1 h) = 0,646 ;
  - décroissance en A à durée fixe ;
  - croissance en d.
- **Observation des scénarios** : l’ARF n’est pas monotone en surface lorsque d = tc(A). Pour 3 000 km², ARF = 0,886, contre 0,867 pour 1 429 km², car tc s’allonge. Ce comportement est cohérent avec la formule ; il ne s’agit pas d’un défaut.

### 3.3 Débit de pointe (méthode rationnelle)

- Formule : Q = C · i · A · ARF / 3,6 (m³/s ; C sans unité ; i en mm/h ; A en km²).
- Domaine usuel : bassins **≤ 10 km²**, et souvent moins de 1 km² en milieu urbain.
- **Les trois bassins de démonstration (980 à 1 430 km²) sont très en dehors de ce domaine.**
  - V4 ajoute `outOfDomain`.
  - L’avertissement est affiché sur l’écran Crues, dans la synthèse de la carte et dans le rapport.
  - Le résultat n’est qu’un ordre de grandeur.
- Vérifications :
  - référence C = 0,5, i = 20, A = 10 : Q = 27,78 m³/s ;
  - Q = 0 si C ≤ 0 ;
  - Q proportionnel à C (rapport 9 exact entre C = 0,9 et C = 0,1) ;
  - Q croissant en T.

### 3.4 Hydrogramme synthétique — **corrigé en V4**

Avant la V4, deux défauts existaient.

1. **Débit de base mal combiné.** Le débit de base était retranché du débit rationnel au lieu d’y être ajouté. La pointe affichée (1 096 m³/s pour Démo A, T100) était donc la pointe de ruissellement. Le « ruissellement » valait en réalité 1 096 − 42,8 m³/s.
2. **Volume non conservé.** Le temps de montée ne conservait pas la masse. Le volume ruisselé de l’hydrogramme (35,1 hm³) était inférieur d’environ 10 % au volume implicite de la méthode rationnelle (C · P · A · ARF = 39,1 hm³).

Après la V4 :

- Q(t) = Q_base + Q_r · (r · e^(1−r))^m, avec r = t / tp et m = 3,7.
- tp = tc / K(m), où K(m) = e^m Γ(m+1) / m^(m+1) ≈ 1,333, d’où tp ≈ 0,75 tc.
- Volume ruisselé = Q_r · tp · K(m) · 3 600 = Q_r · tc · 3 600 : **égal au volume rationnel**.
- Vérifications :
  - K(1) = e ;
  - pointe = base + ruissellement, atteinte à tp ;
  - Q(t) ≥ base ;
  - volume analytique = intégration numérique à moins de 1 % près ;
  - ruissellement négatif ramené à 0.

| Démo A, T100 | Avant V4 | Après V4 |
|---|---|---|
| Pointe totale | 1 096 m³/s (base incluse à tort dans le ruissellement) | 1 138 m³/s (1 096 de ruissellement + 42,8 de base) |
| Volume ruisselé / volume rationnel | 35,1 / 39,1 hm³ (−10 %) | 39,1 / 39,1 hm³ |
| Zone potentiellement inondable | 6,83 km² | 7,23 km² |
| Δh à l’exutoire | 2,45 m | 2,51 m |

### 3.5 Hauteur d’eau (Manning)

- Formule : h = (Q n / (B √S))^0,6, pour une section rectangulaire large (R ≈ h).
- Vérifications :
  - valeur de référence ;
  - vérification inverse Q(h) ;
  - h = 0 pour Q, B, n ou S nuls, négatifs ou NaN (garde ajoutée en V4).
- Limites :
  - pas de lit majeur composé ;
  - régime uniforme ;
  - pente locale estimée à partir de la pente du talweg principal : S_d = S · (A_d/A)^−0,3, bornée à [0,001 ; 0,08].

### 3.6 Zones potentiellement inondables (HAND)

- Principe :
  - une cellule rattachée à un drain d (≥ 70 cellules) est inondée si Δh_d = h(q_d) − h(q_base,d) dépasse sa HAND ;
  - la hauteur d’eau vaut Δh_d − HAND ;
  - avec q_d = q (A_d/A)^0,8 et B_d = max(4, B √(A_d/A)).
- **Ce n’est pas une simulation hydraulique.** Il n’y a :
  - ni équations de Saint-Venant ;
  - ni laminage ;
  - ni ouvrages ;
  - ni interaction entre tronçons.
- Les libellés « Surface inondée » et « Vigilance rouge » ont été remplacés par « Zone potentiellement inondable (estimation) » et « Exposition estimée ».
- Vérifications :
  - emprise nulle au débit de base ;
  - emprise et Δh croissants avec Q (garanti, car h est croissant en q) ;
  - hauteurs finies et ≥ 0 ;
  - surface urbaine ≤ surface totale.
- **Limite mise en évidence par les scénarios** : sur un relief plat (dénivelée de 80 m), l’emprise atteint 400 km², soit 28 % du bassin. La HAND est faible partout, et la pente bornée à 0,001 augmente h. Ce comportement est connu de la méthode HAND en plaine : elle n’y est pas fiable.

## 4. Scénarios de référence (Démo A, T100 ; `scenarios.test.ts`)

| Scénario | A (km²) | tc (h) | i (mm/h) | ARF | Q ruiss. (m³/s) | Q total (m³/s) | tp (h) | V (hm³) | Zone pot. inondable (km²) | Δh exutoire (m) | Hors domaine |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Référence Démo A | 1429 | 9,92 | 10,56 | 0,867 | 1096 | 1138 | 7,44 | 39,11 | 7,23 | 2,51 | oui |
| Petit bassin 8 km² | 8 | 0,74 | 58,45 | 0,982 | 31 | 74 | 0,56 | 0,08 | 0,00 | 0,11 | non |
| Grand bassin 3 000 km² | 3000 | 14,37 | 8,27 | 0,886 | 1862 | 1905 | 10,78 | 96,34 | 27,40 | 3,99 | oui |
| Relief plat (80 m) | 1429 | 54,30 | 3,44 | 0,936 | 455 | 498 | 40,74 | 88,93 | 400,45 | 3,59 | oui |
| Relief raide (3 500 m) | 1429 | 7,76 | 12,41 | 0,852 | 1203 | 1246 | 5,83 | 33,62 | 3,21 | 2,31 | oui |
| Pluie faible (a/3) | 1429 | 9,92 | 3,52 | 0,867 | 365 | 408 | 7,44 | 13,04 | 2,61 | 1,17 | oui |
| Pluie intense (2a) | 1429 | 9,92 | 21,12 | 0,867 | 2191 | 2234 | 7,44 | 78,22 | 13,05 | 3,97 | oui |
| Pluie nulle | 1429 | 9,92 | 0,00 | 0,867 | 0 | 43 | 7,44 | 0,00 | 0,00 | 0,00 | oui |
| Sol imperméable C = 0,9 | 1429 | 9,92 | 10,56 | 0,867 | 3269 | 3312 | 7,44 | 116,70 | 16,66 | 5,14 | oui |
| Sol perméable C = 0,1 | 1429 | 9,92 | 10,56 | 0,867 | 363 | 406 | 7,44 | 12,97 | 2,61 | 1,17 | oui |

Lecture :

- Les sens de variation attendus sont respectés. Valeurs finies et positives partout. Une pluie nulle donne l’hydrogramme de base et aucune emprise.
- Le scénario « petit bassin » conserve le débit de base de Démo A (42,8 m³/s), qui n’est pas proportionnel à la surface : c’est un artefact du scénario.
- Le relief plat montre la limite de la méthode HAND (§3.6).

### Résultats des trois bassins (T10 / T30 / T100, après V4)

| Bassin | Maille | Kc | HI | Pente moy. | tc | C | Strahler (nombre par ordre) | Rb | Q total T10 / T30 / T100 (m³/s) | Zone pot. inondable T10 / T30 / T100 (km²) |
|---|---|---|---|---|---|---|---|---|---|---|
| Démo A | 448 m | 1,334 | 0,460 | 6,5° | 9,9 h | 0,302 | 49/9/3/1 | 3,81 | 744 / 919 / 1 138 | 5,62 / 6,42 / 7,23 |
| Démo B | 379 m | 1,439 | 0,436 | 7,1° | 9,2 h | 0,367 | 27/8/3/1 | 3,01 | 615 / 762 / 946 | 9,89 / 11,61 / 13,18 |
| Démo C | 406 m | 1,332 | 0,538 | 6,8° | 8,5 h | 0,275 | 40/10/2/1 | 3,67 | 607 / 749 / 928 | 5,10 / 6,26 / 7,08 |

Rb de 3 à 3,8 et HI de 0,44 à 0,54 restent dans les plages usuelles des bassins naturels. Cela ne prouve rien sur la réalité, puisque le relief est procédural.

## 5. Rendus (`render.ts`) et état (`AppState.tsx`)

- Les rasters sont calculés à partir des mêmes tableaux que les statistiques. Il n’y a pas de seconde source de vérité.
  - La palette des pentes sature à 25° (légende « ≥ 25° »).
  - La palette des hauteurs d’eau sature à 3 m (légende « 0 → ≥ 3 m » ajoutée en V4).
- Le mini-hydrogramme de la synthèse (écran Carte) était une gaussienne décorative. Il **échantillonne maintenant l’hydrogramme calculé**.
- `AppState` :
  - un seul hydrogramme est calculé et partagé par la synthèse, l’écran Crues et la carte ;
  - le coefficient C vient d’une table unique (`LAND_COVER_CLASSES`) ;
  - les valeurs relues du stockage local sont validées.

## 6. Propriétés vérifiées (récapitulatif)

| Propriété | Où |
|---|---|
| Aucune valeur négative (Q, V, h, emprise, pente, HAND) | flood.test, hydro.test, scenarios.test |
| Résultats finis | idem |
| Unités cohérentes (vérification dimensionnelle par les valeurs de référence) | flood.test |
| Monotonie uniquement là où elle est garantie : Q en C et en T ; emprise en Q ; ARF en A à durée fixe | flood.test, scenarios.test |
| Non-monotonie documentée : ARF lorsque d = tc(A) | scenarios.test |
| Reproductibilité (même graine ⇒ même résultat) | hydro.test, scenarios.test, data.test |
| Conservation de la masse (accumulation ; volume de l’hydrogramme) | hydro.test, flood.test |
