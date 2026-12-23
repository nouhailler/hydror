# V6.4 — Module neige CemaNeige couplé à GR4J

> Ce rapport ne contient que des résultats **mesurés**, produits par les scripts cités. Les débits simulés sont **calculés** ;
> les débits observés viennent de l'USGS. Rien ici ne rend HydroR apte à une étude réglementaire, à l'alerte de crue ou à une
> décision de sécurité.

## 1. Pourquoi

GR4J seul traite toute la précipitation comme de la pluie. En V6.2, sur 644 bassins CAMELS, son KGE de contrôle médian tombait
à 0,30 au-delà de 30 % de part nivale, et X4 butait sur 20 j dans 60 bassins, tous à part nivale ≥ 15 %
(`ECHANTILLON_ELARGI.md`). Le calage allongeait l'hydrogramme unitaire pour imiter le retard de la fonte.

## 2. Ce qui a été implémenté

`src/lib/models/cemaneige.ts`, pur et sans dépendance, reproduit CemaNeige (Valéry et al., 2014) dans sa version d'airGR 1.7.9
(`frun_CEMANEIGE.f90`, `DataAltiExtrapolation_Valery`, `CreateInputsModel`).

| Élément | Implémentation |
|---|---|
| Bandes d'altitude | 1 à 10 bandes de surfaces égales, découpées sur une courbe hypsométrique de 101 altitudes (minimum, centiles, maximum) ; même algorithme qu'airGR pour l'altitude de chaque bande |
| Pluie par bande | Gradient 0,041 %/m (`GradP_Valery2010`), plafonné à 4 000 m, puis remise à l'échelle pour conserver la pluie moyenne |
| Température par bande | Gradient journalier fixe, 366 valeurs (`GradT_Valery2010`), depuis l'altitude des données |
| Part solide | USACE sur la température moyenne : tout en neige sous −1 °C, tout en pluie au-dessus de 3 °C, linéaire entre les deux |
| Manteau | Stock G et état thermique eTG ; fonte potentielle CNX2·T si eTG = 0 et T > 0 ; vitesse minimale de fonte 10 % ; seuil G = 0,9 × neige tombée annuelle moyenne |
| Couplage | GR4J reçoit la moyenne des bandes de « pluie liquide + fonte » ; le bilan hydrique inclut la variation du stock de neige |
| Calage | Six paramètres calés ensemble (X1 à X4, CNX1 dans [0, 1], CNX2 dans [0,1 ; 30] mm/°C/j) ; grille de départ de CNX1 et CNX2 reprise d'airGR (`CreateCalibOptions`) |

**Non implémenté** :
- la variante à **hystérésis** (4 paramètres de neige, Riboust et al., 2019) ;
- la fraction solide **Hydrotel**, qui demande les températures minimale et maximale ;
- les **glaciers** ;
- un état initial de neige autre que nul : le manteau est vide au début de la mise en route.

**Gradients fixes.** Les gradients de pluie et de température sont ceux d'airGR, établis sur des bassins français.

**Altitude des données.** L'altitude à laquelle la pluie et la température fournies sont représentatives est une **hypothèse**
de l'utilisateur. Par défaut, c'est l'altitude médiane du bassin.

## 3. Recoupement avec airGR 1.7.9

**Méthode.**
- airGR 1.7.9 a été compilé depuis ses sources (CRAN, archive du dépôt `cran/airgr`).
- `scripts/validation/airgr-cemaneige-reference.R` exécute `RunModel_CemaNeigeGR4J` sur 11 cas.
- `scripts/validation/airgr-cemaneige-recoupement.mts` rejoue les mêmes forçages dans `simulateGr4j` d'HydroR et compare jour par jour.

**Les cas.**
- **8 cas sur le jeu d'exemple d'airGR L0123002** (Snowy River à Orroral Valley Homestead, Australie, hypsométrie de 471 à 2 539 m) :
  - 1, 3, 5 et 10 bandes ;
  - altitude des données de 1 000 m, de 2 200 m ou médiane ;
  - CNX1 et CNX2 aux extrêmes ;
  - une « haute montagne » décalée de 2 500 m, avec 94 % de neige ;
  - un cas froid sans mise en route.
- **3 bassins CAMELS** (06280300, 11264500, 13011900) à une bande, avec le forçage ERA5-Land de la V6.2.

Le jeu L0123002 n'est pas redistribué. La fixture du test de non-régression utilise un forçage ERA5-Land (06280300, 2001–2003) et
une courbe hypsométrique **synthétique**.

| Cas | Bandes | Z données (m) | Jours | Part solide | Débit : écart max (mm/j) | relatif | Stock de neige : écart max (mm) | Pluie liquide + fonte : écart max (mm/j) | Résidu du bilan HydroR (mm) |
|---|---|---|---|---|---|---|---|---|---|
| L0123002, paramètres de la documentation | 5 | 1 636 | 8 036 | 50 % | 1,9e-7 | 9,1e-8 | 3,9e-6 | 2,6e-7 | 1,2e-10 |
| idem, une bande | 1 | 1 636 | 8 036 | 50 % | 4,4e-7 | 1,3e-7 | 6,2e-6 | 8,0e-7 | 3,0e-11 |
| idem, 3 bandes, données à 1 000 m | 3 | 1 000 | 8 036 | 70 % | 2,6e-7 | 1,1e-7 | 8,5e-6 | 3,5e-7 | 2,6e-11 |
| idem, 10 bandes, données à 2 200 m | 10 | 2 200 | 8 036 | 31 % | 3,3e-7 | 1,0e-7 | 1,9e-6 | 1,1e-7 | 1,2e-11 |
| haute montagne (T − 6 °C, relief + 2 500 m) | 5 | 3 000 | 8 036 | 94 % | 1,1e-7 | 1,5e-7 | 7,8e-6 | 6,6e-8 | 1,8e-11 |
| CNX1 = 0, CNX2 = 20 | 5 | 1 636 | 8 036 | 50 % | 4,3e-7 | 1,3e-7 | 3,6e-6 | 9,2e-7 | 3,1e-11 |
| CNX1 = 1, CNX2 = 0,5 | 5 | 1 636 | 8 036 | 50 % | 2,1e-7 | 8,4e-8 | 8,8e-6 | 9,8e-8 | 1,4e-11 |
| froid (T − 8 °C), sans mise en route | 5 | 1 636 | 10 593 | 85 % | 4,0e-7 | 1,8e-7 | 1,3e-5 | 3,9e-7 | 5,8e-11 |
| CAMELS 06280300 | 1 | — | 4 018 | 72 % | 4,1e-7 | 1,8e-7 | 5,2e-6 | 9,1e-7 | 5,2e-11 |
| CAMELS 11264500 | 1 | — | 4 018 | 87 % | 7,7e-7 | 1,6e-7 | 8,5e-6 | 1,4e-6 | 8,7e-11 |
| CAMELS 13011900 | 1 | — | 4 018 | 75 % | 4,4e-7 | 1,8e-7 | 5,9e-6 | 1,1e-6 | 5,3e-11 |

**Résultats.**
- 11 cas, 78 899 jours.
- Écart maximal sur le débit : 7,7e-7 mm/j (relatif ≤ 1,8e-7).
- Écart maximal sur le stock de neige : 1,3e-5 mm.
- Écart sur la neige tombée annuelle moyenne : ≤ 3e-12 mm/an.

**Cause de l'écart, vérifiée.**
- Dans airGR, les constantes 0,9 (seuil de fonte, et coefficient du réservoir de production de GR4J déjà identifié en V6.1) et 0,1 (vitesse minimale de fonte) sont déclarées en **simple précision**.
- Contre-essai sur une copie de travail d'HydroR où ces constantes sont arrondies en simple précision (`Math.fround`) : l'écart tombe à ≤ 1,0e-13 mm/j sur le débit et ≤ 5,8e-11 mm sur le stock de neige.
- L'écart résiduel est donc entièrement expliqué.
- Le moteur HydroR garde les valeurs exactes en double précision.

**Test de non-régression.**
- `src/__tests__/cemaneigeAirgr.test.ts` compare HydroR à un extrait des sorties d'airGR : 4 configurations de bandes (1, 3, 5 et 10 bandes), 1 095 jours, fixture de 128 kB.
- Tolérances :
  - 1e-5 sur le débit, absolue et relative ;
  - 1e-4 mm sur le stock ;
  - 1e-9 en relatif sur la neige tombée annuelle.

### Calage comparé

Le calage porte sur le jeu L0123002 (5 bandes, données à l'altitude médiane, critère KGE, 1991–2012, un an de mise en route).

| Calage | KGE | Évaluations | Durée | X1 / X2 / X3 / X4 | CNX1 / CNX2 |
|---|---|---|---|---|---|
| HydroR (plafond par défaut : 2 500) | 0,935747 | 2 501 | 9,3 à 10,2 s | 35,1 / 1,84 / 413 / 1,21 | 0,935 / 2,80 |
| HydroR, plafond porté à 10 000 | 0,935758 | 4 577 | 16,2 s | 34,5 / 1,82 / 419 / 1,22 | 0,935 / 2,82 |
| airGR `Calibration_Michel` | 0,931685 | 1 231 | 5,35 s | 187 / 3,27 / 287 / 1,22 | 0,657 / 2,67 |

**Lecture.**
- HydroR recalcule le KGE des paramètres d'airGR à **0,931685**, la même valeur qu'airGR.
- Les deux calages trouvent des optima différents, de KGE voisins : X1 de 35 mm pour HydroR, de 187 mm pour airGR.
- C'est de l'**équifinalité** : des jeux de paramètres très différents donnent des scores proches. Le score seul ne départage pas les deux jeux.
- Les durées sont mesurées sur des machines et dans des langages différents (TypeScript sous Node, Fortran appelé depuis R) : elles ne sont pas comparables.

## 4. Validation sur l'échantillon CAMELS

### 4.1 Protocole

Le protocole est celui de la V6.2, sans nouvelle donnée de débit ni de forçage :

- mêmes **644 bassins CAMELS** calés en V6.2 ;
- même pluie et même température de bassin ERA5-Land (Caravan-MultiMet) ;
- mêmes débits USGS, lus par le connecteur de l'application ;
- calage KGE sur 2002–2012, contrôle sur 2013–2023, un an de mise en route ;
- les six paramètres sont calés ensemble par `calibrateGr4j` ;
- la référence est le GR4J seul calé en V6.2 sur les mêmes jours.

`scripts/validation/gr4j-cemaneige-echantillon.mts` est passé deux fois.

**Une bande, sur les 644 bassins.**
- Pas d'extrapolation en altitude : la pluie et la température ERA5-Land sont déjà des moyennes de bassin.
- Les bassins sans neige sont inclus : ils montrent ce que le module coûte là où il ne sert pas.

**Cinq bandes, sur les bassins à part nivale ≥ 15 %.**
- Courbe hypsométrique tirée du MNT Copernicus GLO-90 par `gr4j-cemaneige-hypso.mts` :
  - tuiles assemblées autour de la station ;
  - maille médiane de 71 m (au plus 1 048 576 cellules, comme dans l'application) ;
  - bassin délimité par `analyzeDem`, le moteur de terrain de l'application.
- L'exutoire est recalé, dans un rayon de 1,5 km, sur la cellule dont la surface drainée est la plus proche de la surface publiée. L'écart de surface (médiane 0,4 %) n'est donc **pas** une vérification indépendante de la délimitation.
- Retenus : 215 bassins sur 224, ceux dont la surface est à ± 20 % et qui ne touchent pas le bord de la fenêtre.
- Écartés : 9 bassins, dont 7 de plaine (Michigan, Minnesota, Dakota) où la délimitation échoue sur un relief de quelques dizaines de mètres.
- L'altitude des données est supposée égale à l'altitude **médiane** du bassin.
- Dénivelé médian des bassins retenus : 929 m ; 10e centile : 254 m.

La **part nivale** est la part de la précipitation tombée par température moyenne négative (V6.2). Les classes et le seuil de 0,05 de KGE pour un écart « notable » sont des choix de présentation, pas des normes.

### 4.2 Résultats, une bande

| Part nivale | Bassins | KGE contrôle GR4J (médiane) | KGE contrôle CemaNeige-GR4J (médiane) | Gain médian | Gain Q25 / Q75 | Meilleur / moins bon | Gain ≥ 0,05 / perte ≥ 0,05 | Test des signes (p) | NSE > régime moyen, GR4J → CN |
|---|---|---|---|---|---|---|---|---|---|
| < 5 % | 254 | 0,60 | 0,61 | **0,000** | −0,000 / 0,007 | 160 / 82 | 2 / 1 | < 10⁻⁴ | 74 % → 74 % |
| 5–15 % | 166 | 0,62 | 0,65 | **0,026** | 0,010 / 0,055 | 145 / 21 | 47 / 5 | < 10⁻⁴ | 70 % → 75 % |
| 15–30 % | 133 | 0,52 | 0,71 | **0,158** | 0,074 / 0,286 | 123 / 10 | 115 / 1 | < 10⁻⁴ | 35 % → 77 % |
| 30–50 % | 40 | 0,43 | 0,73 | **0,280** | 0,103 / 0,425 | 38 / 2 | 36 / 1 | < 10⁻⁴ | 28 % → 75 % |
| ≥ 50 % | 51 | 0,20 | 0,86 | **0,665** | 0,525 / 0,757 | 51 / 0 | 50 / 0 | < 10⁻⁴ | 2 % → 84 % |
| Tous | 644 | 0,56 | 0,67 | **0,020** | 0,000 / 0,119 | 517 / 115 | 250 / 8 | < 10⁻⁴ | 56 % → 76 % |

**Ensemble des bassins.**
- Au-delà de 30 % de part nivale (91 bassins), le KGE de contrôle médian passe de **0,30 à 0,83**.
- Sur les 644 bassins, le nombre de bassins à KGE de contrôle ≥ 0,5 passe de 385 à 491.

**Composantes du KGE de contrôle (médianes)** :

| Part nivale | r GR4J → CN | α GR4J → CN | β GR4J → CN | \|PBIAS\| GR4J → CN | KGE calage − contrôle, GR4J → CN | X4 GR4J → CN (j) |
|---|---|---|---|---|---|---|
| < 5 % | 0,68 → 0,69 | 0,95 → 0,95 | 1,02 → 1,02 | 10,2 → 10,1 % | 0,08 → 0,08 | 1,19 → 1,18 |
| 5–15 % | 0,65 → 0,69 | 0,96 → 1,00 | 1,04 → 1,04 | 8,1 → 8,1 % | 0,02 → 0,05 | 1,18 → 1,18 |
| 15–30 % | 0,56 → 0,77 | 0,95 → 1,05 | 1,04 → 1,03 | 7,1 → 7,1 % | 0,05 → 0,09 | 1,31 → 1,29 |
| 30–50 % | 0,57 → 0,82 | 0,77 → 1,03 | 1,08 → 1,01 | 11,6 → 9,4 % | −0,02 → 0,07 | 1,31 → 1,28 |
| ≥ 50 % | 0,46 → 0,92 | 0,49 → 1,05 | 1,11 → 1,03 | 11,8 → 4,6 % | 0,00 → 0,06 | 20,0 → 1,24 |

**Lecture.**
- **Le gain vient de la chronologie, pas du volume.**
  - Au-delà de 50 % de neige, la corrélation r passe de 0,46 à 0,92 et le rapport des variabilités α de 0,49 à 1,05.
  - Le biais β ne change presque pas, sauf en régime très nival.
  - GR4J seul ne pouvait pas stocker l'eau de l'hiver jusqu'à la fonte ; CemaNeige la stocke.
- **X4 retrouve des valeurs habituelles.**
  - X4 en butée sur 20 j : **60 → 8 bassins**. 7 des 8 y étaient déjà avec GR4J seul.
  - Ce sont 8 petits bassins de montagne de 24 à 47 % de neige : 5 dans l'Utah et le Nevada, 1 au Dakota du Sud, 1 au Nouveau-Mexique, 1 au Montana.
  - Au-delà de 50 % de neige, le X4 médian passe de 20 j à 1,24 j. Le calage de GR4J seul allongeait l'hydrogramme unitaire pour imiter la fonte.
- **Sans neige, le module ne change presque rien.**
  - Sous 5 % de part nivale, le gain médian est nul : 2 gains et 1 perte de plus de 0,05 sur 254 bassins.
  - Le test des signes y est significatif, mais sur des écarts de l'ordre du millième : sans portée pratique.
- **Les pertes notables sont rares (8 bassins) et presque toutes en climat aride** (rapport ETP / P de 1,5 à 3,1 pour 6 d'entre eux : Nouveau-Mexique, Arizona, Texas, Kansas, Colorado).
  - Le calage y gagne parfois beaucoup (Rio Nutria : KGE de calage 0,14 → 0,53) et le contrôle perd (0,12 → −0,34).
  - Deux paramètres de plus y servent à ajuster le bruit de la période de calage : c'est du **surajustement**.
  - Ces bassins étaient déjà hors domaine pour GR4J seul (V6.2).
- **Le décrochage entre calage et contrôle augmente un peu** : 0,05 → 0,07 en médiane. C'est le prix de deux paramètres de plus.
- **Le modèle à six paramètres ne contient pas GR4J seul.**
  - Sous 0 °C, la neige s'accumule quels que soient CNX1 et CNX2.
  - Sur 51 bassins, le KGE de calage de CemaNeige-GR4J est inférieur à celui de GR4J seul, de 0,06 au plus. 43 d'entre eux ont moins de 5 % de part nivale, et un seul en a plus de 15 %.
  - Le module ne doit donc pas être activé « par défaut » sur un bassin sans neige.

**Paramètres de neige calés** :

| Part nivale | Bassins | CNX1 Q10 / médiane / Q90 | CNX2 Q10 / médiane / Q90 (mm/°C/j) | CNX1 en butée | CNX2 en butée | Un paramètre GR4J en butée | Évaluations (médiane) | Durée de calage (médiane) |
|---|---|---|---|---|---|---|---|---|
| < 5 % | 254 | 0,00 / 0,18 / 0,99 | 0,15 / 4,59 / 21,8 | 27 % | 14 % | 26 % | 984 | 1,6 s |
| 5–15 % | 166 | 0,00 / 0,08 / 0,69 | 1,89 / 6,53 / 16,5 | 36 % | 5 % | 17 % | 1 030 | 1,7 s |
| 15–30 % | 133 | 0,00 / 0,12 / 0,90 | 1,85 / 7,22 / 14,3 | 35 % | 4 % | 29 % | 1 014 | 1,7 s |
| 30–50 % | 40 | 0,00 / 0,06 / 1,00 | 1,26 / 2,84 / 6,37 | 58 % | 3 % | 38 % | 1 165 | 1,9 s |
| ≥ 50 % | 51 | 0,00 / 0,08 / 0,90 | 2,06 / 3,68 / 6,67 | 31 % | 0 % | 14 % | 1 280 | 2,1 s |

**CNX1.**
- CNX1 bute sur **0** dans un tiers des bassins : le manteau suit alors la température du jour, sans inertie.
- Faute d'observation de la neige, on ne peut pas dire si c'est une propriété des bassins, une compensation d'un défaut de la température ERA5-Land ou un effet de l'absence d'hystérésis.

**CNX2.**
- En régime nival franc (≥ 30 %), CNX2 se resserre autour de 3 à 4 mm/°C/j, dans l'ordre de grandeur des facteurs degré-jour publiés.
- Sous 5 %, il est mal contraint (de 0,15 à 22) : il n'y a presque pas de neige à fondre.

**Durée.**
- Le calage à six paramètres demande environ 1,7 s en médiane sur 11 ans (Node, sur la machine de la session), contre 0,9 s pour GR4J seul en V6.2 (même machine, autre charge).
- 1 199 s de calage au total pour les 644 bassins.

### 4.3 Cinq bandes contre une bande

| Part nivale | Bassins | KGE contrôle GR4J | KGE contrôle CN, 1 bande | KGE contrôle CN, 5 bandes | Écart médian 5 − 1 bande | 5 bandes meilleur / moins bon | Écarts ≥ 0,05 |
|---|---|---|---|---|---|---|---|
| 15–30 % | 125 | 0,53 | — | 0,71 | +0,001 | 73 / 52 | 16 |
| 30–50 % | 40 | 0,43 | — | 0,74 | −0,002 | 19 / 21 | 4 |
| ≥ 50 % | 50 | 0,20 | — | 0,88 | +0,009 | 41 / 9 | 1 |
| Tous | 215 | 0,42 | 0,75 | 0,76 | **+0,002** (Q25 −0,003, Q75 +0,010) | 133 / 82 (p = 0,0006) | 21 |

**Lecture.**
- Les bandes d'altitude n'apportent presque rien en médiane sur ces bassins et avec ces données.
- L'effet est systématique mais faible au-delà de 50 % de neige (+0,009 ; 41 bassins sur 50 meilleurs).
- Il est nul entre 15 et 50 %.
- Deux explications sont plausibles, et ces essais ne permettent **pas** de les départager :
  - le calage compense, par CNX1, CNX2 et X1 à X4, l'absence de bandes ;
  - l'hypothèse « données à l'altitude médiane » est fausse pour ERA5-Land, dont le relief est lissé à environ 9 km.
- Avec 5 bandes, **X4 bute sur 20 j dans 8 bassins**, comme avec une seule bande.
- Pour une pluie et une température **de station**, dont l'altitude est connue, les bandes ont un sens physique plus net. Ce cas n'est pas testé ici.

### 4.4 Ce que cette validation ne montre pas

- **La neige simulée n'est pas vérifiée.** Aucune comparaison avec des mesures d'équivalent en eau (SNOTEL) ou une couverture neigeuse (MODIS) : un bon débit peut venir d'un manteau faux.
- **Un seul pays, une seule réanalyse, une seule période de contrôle.** Pas de bassin des Alpes ou des Pyrénées : la pluie SAFRAN n'est toujours pas accessible (V6.3).
- **Pas de calage global.** L'optimum trouvé n'est pas forcément le meilleur ; l'équifinalité est visible sur L0123002 (§ 3).
- **Glaciers.** Les bassins à glaciers éventuels de l'échantillon ne sont pas isolés : le module ne représente pas les glaciers.

Résultats par bassin : `reports/v6/cemaneige_camels_resultats.csv`, avec pour chaque station :
- les KGE, NSE et PBIAS de contrôle de GR4J seul et de CemaNeige-GR4J à une bande ;
- les paramètres calés et les butées ;
- le KGE et les paramètres de neige à cinq bandes, s'ils existent.

## 5. Dans l'application

Le module neige s'active dans l'écran **Modèle pluie–débit**, sur la carte **« Module neige CemaNeige »**.

- **Disponibilité** : uniquement si le forçage contient une température journalière.
- **Réglages** :
  - CNX1 et CNX2 ;
  - nombre de bandes (1 à 10) ;
  - altitude des données (vide : médiane du bassin).
- **Courbe hypsométrique** :
  - pour un MNT importé, elle est calculée sur les cellules du bassin délimité ;
  - pour un bassin de démonstration, elle vient du relief synthétique ;
  - sans courbe, le modèle tourne sur une bande et un avertissement s'affiche.
- **Résultats** : stock de neige tracé sous l'hydrogramme, bilan avec la variation du stock de neige, et colonnes de neige dans l'export CSV.
- **Calage** des six paramètres, **sensibilité** (CNX1, CNX2, température ± 1 °C) et **scénarios** prennent en compte la neige.
- Le moteur passe en version **6.0.0** (`ENGINE_VERSION`), enregistrée dans chaque export.

## 6. Limites

- **Structure**
  - Pas d'hystérésis du manteau.
  - Part solide selon la seule température moyenne.
  - Gradients fixes établis en France.
  - Pas de glacier.
  - Pas de sublimation ni de redistribution par le vent.
- **Données**
  - Le module est aussi bon que la température fournie.
  - L'altitude des données est une hypothèse.
  - Une pluie ERA5-Land de bassin est déjà une moyenne : appliquer en plus le gradient de pluie suppose qu'elle est représentative de l'altitude médiane.
- **Calage**
  - Deux paramètres de plus, donc plus d'équifinalité.
  - CNX1 bute souvent sur 0, où le manteau suit la température du jour sans inertie.
  - Le gain de KGE en calage est en partie de l'ajustement : seul le contrôle compte.
- **Validation**
  - Un seul pays (États-Unis), une seule réanalyse (ERA5-Land), une seule période de contrôle (2013–2023).
  - La neige simulée n'est comparée à aucune observation de neige (SNOTEL, couverture MODIS) : seul le débit est contrôlé.

## 7. Reproduire

Les données ne sont pas versionnées. Le dossier CAMELS est celui de la V6.2 (`ECHANTILLON_ELARGI.md` § Reproduire).

```bash
R_LIBS=<bibliothèque contenant airGR 1.7.9> Rscript scripts/validation/airgr-cemaneige-reference.R <dossier de sortie> <dossier CAMELS> [fixture.json]
```

```bash
npx tsx scripts/validation/airgr-cemaneige-recoupement.mts <dossier de sortie>
```

```bash
npx tsx scripts/validation/gr4j-cemaneige-echantillon.mts <dossier CAMELS> cn_1bande.json 0
```

```bash
npx tsx scripts/validation/gr4j-cemaneige-hypso.mts <dossier CAMELS> hypso.json 0.15 <dossier des tuiles>
```

```bash
npx tsx scripts/validation/gr4j-cemaneige-echantillon.mts <dossier CAMELS> cn_5bandes.json 0.15 hypso.json
```

```bash
npx tsx scripts/validation/gr4j-cemaneige-synthese.mts cn_1bande.json reports/v6/cemaneige_camels_resultats.csv cn_5bandes.json
```

## Références

- Valéry, A., Andréassian, V., Perrin, C. (2014). « As simple as possible but not simpler »: What is useful in a temperature-based snow-accounting routine? Part 2 — Sensitivity analysis of the Cemaneige snow accounting routine on 380 catchments. *Journal of Hydrology*, 517, 1176–1187.
- Valéry, A. (2010). *Modélisation précipitations – débit sous influence nivale.* Thèse, AgroParisTech.
- Coron, L., Thirel, G., Delaigue, O., Perrin, C., Andréassian, V. (2017). The suite of lumped GR hydrological models in an R package. *Environmental Modelling & Software*, 94, 166–171 (airGR).
- Riboust, P., Thirel, G., Le Moine, N., Ribstein, P. (2019). Revisiting a simple degree-day model for integrating satellite data: implementation of SWE-SCA hystereses. *Journal of Hydrology and Hydromechanics*, 67(1), 70–81.
