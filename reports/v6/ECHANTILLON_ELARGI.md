# HydroR V6.2 — GR4J sur un échantillon élargi de bassins

En V5, GR4J n'avait été confronté qu'à 5 bassins océaniques bretons et ligériens
(reports/v5/COMPARAISON_OBSERVATIONS.md). Ici, le même protocole est appliqué aux **671 bassins CAMELS** des États-Unis.
Ces bassins couvrent :

- des climats très humides à arides ;
- des régimes pluviaux à nivaux ;
- des surfaces de 4 à 25 680 km².

La pluie utilisée est une **pluie de bassin** issue d'une réanalyse, et non plus la pluie d'un pluviomètre unique comme en V5.

Tous les chiffres ci-dessous ont été **mesurés** dans cette session. Les seuils de classes (influence nivale, aridité) sont des
choix de présentation, pas des normes.

## 1. Données et protocole

| Élément | Choix | Source |
|---|---|---|
| Bassins | Les 671 bassins CAMELS (Addor et al., 2017). L'identifiant est le numéro de station USGS. CAMELS retient des bassins peu influencés par l'homme | Liste lue dans Caravan-MultiMet |
| Pluie | ERA5-Land `total_precipitation`, moyenne journalière sur le bassin | Caravan-MultiMet v1.1 (bucket public `caravan-multimet`, Google Cloud Storage), publié le 2024-11-18 ; licence des produits Copernicus |
| Température | ERA5-Land `temperature_2m`, moyenne journalière sur le bassin | Idem |
| ETP | **Calculée par HydroR** (Oudin, 2005) à partir de la température, à la latitude de la station, par le lecteur de CSV de l'application (`parseForcingCsv`) | — |
| Débits | Débit moyen journalier observé, lu par le **connecteur USGS de l'application** (`fetchUsgsDaily`, Water Data OGC API) | USGS, domaine public |
| Surface | `drainage_area` publiée par l'USGS (convertie de mi² en km²) | Idem |
| Calage | `calibrateGr4j` (critère KGE) sur 2002–2012, mise en route de 365 jours, états initiaux par défaut | Protocole V5 |
| Contrôle | Simulation 2013–2023 avec les paramètres calés ; indicateurs `computeMetrics` ; référence « régime moyen » (`seasonalBenchmarkNse`) | Protocole V5 |
| Référence non calée | Paramètres médians (350 / 0 / 90 / 1,7) sur la période de contrôle | — |

Les indicateurs climatiques sont calculés sur 1999–2023 à partir de la même source ERA5-Land :

- **aridité** = ETP Penman-Monteith (calculée par Caravan) / pluie ;
- **part nivale** = part de la pluie tombée les jours de température moyenne inférieure à 0 °C.

Le **domaine visé** regroupe les bassins proches de l'usage prévu de GR4J seul : part nivale inférieure à 15 % et surface de 10 à
5 000 km². Il compte **411 bassins** calés.

Scripts (hors de l'application) :

- `scripts/validation/caravan-extraction.py` : extraction des forçages (Python, numpy et numcodecs) ;
- `scripts/validation/gr4j-echantillon.mts` : téléchargement des débits, calage et contrôle ;
- `scripts/validation/gr4j-echantillon-synthese.mts` : tableaux de synthèse.

Les résultats de chaque bassin sont dans `reports/v6/echantillon_camels_resultats.csv`.

**Bassins non calés : 27 sur 671.** Leur station USGS ne publie pas assez de débits sur 2013–2023 :

- 14 bassins ont moins de 70 % des jours observés ;
- 13 bassins ont moins de 365 jours observés.

Il s'agit pour l'essentiel de stations arrêtées ou très lacunaires après 2012. Rien n'a été comblé.

**Coût.** 899 s au total pour les 671 bassins, téléchargements compris (Node, un seul fil d'exécution).

- Un calage dure 0,89 s en médiane et 2,71 s au plus.
- Il demande 556 simulations en médiane.

## 2. Résultats en contrôle (2013–2023)

### Ensemble et domaine visé

| Groupe | Bassins | KGE : q10 / q25 / **médiane** / q75 / q90 | KGE ≥ 0,5 | NSE médian | NSE > référence « régime » | \|PBIAS\| médian | Gain de KGE (calé − médianes) | Perte de KGE (calage → contrôle) |
|---|---|---|---|---|---|---|---|---|
| Tous les bassins calés | 644 | 0,12 / 0,35 / **0,56** / 0,67 / 0,76 | 60 % | 0,26 | 56 % | 9 % | 0,27 | 0,05 |
| **Domaine visé** (part nivale < 15 %, 10–5 000 km²) | 411 | 0,20 / 0,47 / **0,61** / 0,69 / 0,80 | 70 % | 0,33 | 72 % | 10 % | 0,27 | 0,06 |
| Part nivale ≥ 15 % (hors domaine de GR4J seul) | 224 | 0,08 / 0,22 / **0,42** / 0,57 / 0,67 | 39 % | 0,19 | 26 % | 9 % | 0,30 | 0,03 |

Les 9 bassins restants ont une part nivale inférieure à 15 % mais une surface hors de 10–5 000 km² (4 de moins de 10 km², 5 de
plus de 5 000 km²).

### Domaine visé, par aridité (ETP Penman-Monteith / P)

| Groupe | Bassins | KGE : q10 / q25 / **médiane** / q75 / q90 | KGE ≥ 0,5 | NSE médian | NSE > référence « régime » | \|PBIAS\| médian | Gain de KGE (calé − médianes) | Perte de KGE (calage → contrôle) |
|---|---|---|---|---|---|---|---|---|
| Humide (< 0,8) | 161 | 0,55 / 0,62 / **0,68** / 0,75 / 0,85 | 96 % | 0,44 | 94 % | 6 % | 0,27 | 0,02 |
| Intermédiaire (0,8–1,5) | 188 | 0,24 / 0,42 / **0,58** / 0,64 / 0,71 | 63 % | 0,27 | 66 % | 11 % | 0,24 | 0,06 |
| Aride (> 1,5) | 62 | −0,40 / −0,07 / **0,22** / 0,51 / 0,68 | 27 % | −0,07 | 35 % | 34 % | 0,45 | 0,32 |

### Tous les bassins calés, par part nivale

| Groupe | Bassins | KGE : q10 / q25 / **médiane** / q75 / q90 | KGE ≥ 0,5 | NSE médian | NSE > référence « régime » | \|PBIAS\| médian | Gain de KGE (calé − médianes) | Perte de KGE (calage → contrôle) |
|---|---|---|---|---|---|---|---|---|
| < 5 % | 254 | 0,07 / 0,43 / **0,60** / 0,70 / 0,78 | 69 % | 0,37 | 74 % | 10 % | 0,28 | 0,08 |
| 5–15 % | 166 | 0,30 / 0,49 / **0,62** / 0,68 / 0,80 | 73 % | 0,28 | 70 % | 8 % | 0,26 | 0,02 |
| 15–30 % | 133 | 0,12 / 0,33 / **0,52** / 0,61 / 0,69 | 53 % | 0,17 | 35 % | 7 % | 0,31 | 0,05 |
| ≥ 30 % | 91 | 0,08 / 0,16 / **0,30** / 0,44 / 0,57 | 19 % | 0,20 | 13 % | 12 % | 0,30 | 0,00 |

### Bassins à part nivale < 15 %, par surface

| Groupe | Bassins | KGE : q10 / q25 / **médiane** / q75 / q90 | KGE ≥ 0,5 | NSE médian | NSE > référence « régime » | \|PBIAS\| médian |
|---|---|---|---|---|---|---|
| < 10 km² | 4 | 0,54 / 0,56 / **0,59** / 0,66 / 0,76 | 100 % | 0,17 | 50 % | 11 % |
| 10–100 km² | 70 | 0,37 / 0,52 / **0,61** / 0,70 / 0,80 | 81 % | 0,32 | 80 % | 10 % |
| 100–1 000 km² | 263 | 0,21 / 0,45 / **0,62** / 0,70 / 0,81 | 69 % | 0,35 | 71 % | 10 % |
| 1 000–5 000 km² | 78 | 0,00 / 0,36 / **0,59** / 0,68 / 0,74 | 65 % | 0,28 | 68 % | 8 % |
| > 5 000 km² | 5 | 0,36 / 0,61 / **0,64** / 0,74 / 0,77 | 80 % | 0,48 | 80 % | 7 % |

### Domaine visé, par partie hydrographique USGS

Les parties sont repérées par les deux premiers chiffres du numéro de station. Ce ne sont pas les régions HUC2.

| Partie | Bassins | KGE : q10 / q25 / **médiane** / q75 / q90 | KGE ≥ 0,5 | NSE médian | NSE > référence « régime » | \|PBIAS\| médian |
|---|---|---|---|---|---|---|
| 01 Atlantique Nord | 49 | 0,51 / 0,56 / **0,62** / 0,67 / 0,70 | 92 % | 0,28 | 84 % | 5 % |
| 02 Atlantique Sud et Golfe Est | 96 | 0,35 / 0,54 / **0,62** / 0,68 / 0,71 | 78 % | 0,37 | 80 % | 8 % |
| 03 Ohio | 50 | 0,59 / 0,64 / **0,67** / 0,71 / 0,73 | 98 % | 0,41 | 98 % | 7 % |
| 04 Saint-Laurent et Grands Lacs | 9 | 0,52 / 0,56 / **0,64** / 0,69 / 0,70 | 89 % | 0,27 | 89 % | 12 % |
| 05 Baie d'Hudson et Haut Mississippi | 28 | 0,29 / 0,37 / **0,43** / 0,55 / 0,63 | 36 % | −0,03 | 29 % | 19 % |
| 06 Missouri | 25 | 0,20 / 0,28 / **0,43** / 0,56 / 0,62 | 40 % | 0,09 | 40 % | 11 % |
| 07 Bas Mississippi | 37 | 0,26 / 0,40 / **0,55** / 0,63 / 0,70 | 62 % | 0,29 | 68 % | 7 % |
| 08 Golfe Ouest (Texas) | 39 | −0,60 / −0,12 / **0,18** / 0,40 / 0,54 | 15 % | 0,01 | 36 % | 33 % |
| 09 Colorado | 11 | −0,33 / 0,03 / **0,18** / 0,31 / 0,41 | 0 % | −0,49 | 9 % | 35 % |
| 10 Grand Bassin | 5 | 0,33 / 0,51 / **0,51** / 0,53 / 0,57 | 80 % | 0,31 | 60 % | 18 % |
| 11 Californie, versant Pacifique | 29 | 0,51 / 0,69 / **0,76** / 0,85 / 0,88 | 90 % | 0,70 | 97 % | 9 % |
| 12 Washington, versant Pacifique | 13 | 0,78 / 0,80 / **0,85** / 0,88 / 0,90 | 100 % | 0,77 | 100 % | 4 % |
| 14 Oregon et bas Columbia | 20 | 0,77 / 0,82 / **0,83** / 0,87 / 0,89 | 100 % | 0,74 | 100 % | 3 % |

### Autres mesures (domaine visé, sauf mention contraire)

- **Composantes du KGE de contrôle**, en médiane : r 0,66, α 0,96, β 1,03.
  - Le volume et la variabilité sont bien restitués en médiane.
  - La chronologie (r) est le point faible.
- **Pointes annuelles** (débit moyen journalier maximal de chaque année) : écart médian par bassin de −7 % (q25 −21 %, q75
  +12 %).
- **KGE de contrôle négatif** : 24 bassins sur 411.
- **Corrélation de rang (Spearman) avec le KGE de contrôle** :
  - aridité : −0,65 ;
  - pluie moyenne : +0,56 ;
  - surface : −0,12.
- **Paramètres calés** (q10 / médiane / q90) :
  - X1 : 36,6 / 144 / 654 mm ;
  - X2 : −3,60 / −0,19 / 1,37 mm/j ;
  - X3 : 2,06 / 18,7 / 80,6 mm ;
  - X4 : 0,58 / 1,18 / 2,49 j.
- **Paramètres arrêtés sur une borne du calage** (tous les bassins calés) :
  - X4 : 62 fois sur la borne basse (0,5 j), 60 fois sur la borne haute (20 j) ;
  - X3 : 37 fois sur la borne basse (1 mm) ;
  - X2 : 34 fois sur la borne basse (−10), 17 fois sur la borne haute (+10) ;
  - X1 : 16 fois sur la borne basse (10 mm), une fois sur la borne haute (5 000 mm) ;
  - X3 : une fois sur la borne haute (2 000 mm).
- **ETP d'Oudin (HydroR) / ETP Penman-Monteith (Caravan)**, moyennes 2002–2023 (tous les bassins calés) : q10 0,66 ; médiane 0,92 ;
  q90 1,04.

## 3. Lecture

1. **Dans son domaine, l'implémentation donne des résultats habituels pour GR4J.**
   - En climat humide, sans neige, le KGE de contrôle médian est de 0,68 et 96 % des bassins dépassent 0,5.
   - Le NSE dépasse la référence « régime moyen » dans 94 % des cas.
   - Le KGE perd seulement 0,02 entre calage et contrôle.
   - Les meilleurs bassins (côte Pacifique de l'Oregon et de Washington) atteignent 0,90–0,91 en contrôle.
   - Ces valeurs sont du même ordre que les 5 bassins français de la V5 (KGE de contrôle de 0,67 à 0,87). Les jeux de données
     diffèrent toutefois : la comparaison n'est qu'indicative.
2. **L'aridité est le premier facteur d'échec.**
   - En climat aride, le KGE médian tombe à 0,22 et la perte entre calage et contrôle à 0,32.
   - Les 10 plus faibles KGE du domaine visé (de −3,44 à −0,34) sont des cours d'eau du Texas, du Kansas, de Floride, d'Arizona
     et de Californie du Sud. Le volume y est surestimé de 43 à 401 % en contrôle.
   - Pour 7 d'entre eux, semi-arides, le débit observé moyen de 2013–2023 ne vaut que 21 à 44 % de celui de 2002–2012 (mesuré
     sur les séries USGS téléchargées). Le modèle, calé sur la période la plus humide, ne transpose pas ce changement.
   - Un modèle à 4 paramètres calé sur une seule période ne transpose pas les régimes intermittents. HydroR doit continuer à le
     dire.
3. **La neige est le second facteur, et le calage la masque.**
   - À partir de 30 % de part nivale, le NSE ne dépasse la référence « régime » que dans 13 % des bassins.
   - Les **60 bassins où X4 bute sur la borne haute (20 jours) ont tous une part nivale d'au moins 15 %**, et aucun n'appartient
     au domaine visé. Le calage étire l'hydrogramme unitaire pour imiter le retard de la fonte, sans y parvenir : KGE de contrôle
     médian de 0,22 pour ces bassins.
   - Knoben et al. (2020) font le même constat sur 559 bassins américains avec 36 modèles : l'ensemble peine à battre une
     référence saisonnière dans les bassins dominés par la neige. Cela renforce la priorité de **CemaNeige** (ROADMAP_V6).
4. **La surface influe peu entre 10 et 5 000 km²** (corrélation de rang −0,12). Le KGE médian reste entre 0,59 et 0,62 par
   classe. Moins de 10 km² et plus de 5 000 km², les effectifs (4 et 5 bassins) sont trop faibles pour conclure.
5. **Avec une pluie de bassin, le volume n'est pas biaisé en médiane** : PBIAS signé médian de +2,9 % dans le domaine visé, β
   médian de 1,03.
   - En V5, avec une pluie ponctuelle, le volume était sous-estimé sur les 5 bassins français (PBIAS de contrôle de −3,9 à
     −19,4 %).
   - Le résultat est cohérent avec l'hypothèse d'un biais lié à la pluie ponctuelle, mais il ne la démontre pas : régions,
     sources et bassins diffèrent.
6. **Le jeu médian non calé n'est pas utilisable seul** : le calage apporte 0,27 de KGE en médiane. Cela confirme l'avertissement
   déjà affiché dans l'application.
7. **ETP.**
   - L'ETP d'Oudin calculée par HydroR vaut en médiane 92 % de l'ETP Penman-Monteith de Caravan.
   - En climat aride, elle peut descendre à 66 % (q10) : Oudin ne tient compte ni du vent ni de l'humidité.
   - L'effet de ce choix sur les résultats n'a pas été isolé.

## 4. Limites de cette validation

- **Pays et données.**
  - Tous les bassins sont aux États-Unis, avec une seule source de forçage (ERA5-Land, résolution d'environ 9 km).
  - Les bassins CAMELS sont choisis peu influencés : les bassins aménagés y sont absents.
  - **Aucun bassin français** n'est ajouté dans cette étape. Caravan-MultiMet n'en contient pas, et la réanalyse française SAFRAN
    (fichiers SIM2 de Météo-France) n'est pas joignable depuis cet environnement : `object.files.data.gouv.fr` n'est pas autorisé.
- **Protocole unique.** Un seul découpage calage / contrôle a été testé, avec un seul critère (KGE) et un seul départ
  d'optimisation. L'équifinalité et la robustesse à d'autres périodes ne sont pas étudiées.
- **ETP d'Oudin uniquement.** L'ETP Penman-Monteith de Caravan n'a pas été testée comme entrée.
- **Pas de comparaison à d'autres modèles** sur les mêmes données. Les références citées (Knoben et al., 2020) emploient
  d'autres forçages et d'autres périodes.
- **Durée de calcul.** Le calage se fait dans le fil principal de l'interface (environ 1 s pour 10 ans ici). Le déplacer dans un
  Web Worker reste à faire (ROADMAP_V6).
- **Usage.** Ces résultats décrivent un modèle simplifié. HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue,
  ni à une décision de sécurité.

## 5. Reproduire

Il faut Python 3 avec numpy et numcodecs, Node, et un accès réseau à `storage.googleapis.com` et `api.waterdata.usgs.gov`.

Pour extraire les forçages (environ 370 Mo téléchargés, 130 Mo de CSV écrits) :

```bash
python3 -I scripts/validation/caravan-extraction.py <dossier>
```

Pour télécharger les débits USGS, caler et contrôler les 671 bassins (environ 15 minutes) :

```bash
npx tsx scripts/validation/gr4j-echantillon.mts <dossier>
```

Pour produire les tableaux de synthèse :

```bash
npx tsx scripts/validation/gr4j-echantillon-synthese.mts <dossier>/resultats.json
```

## Références

- Addor, N., Newman, A. J., Mizukami, N., Clark, M. P. (2017). The CAMELS data set: catchment attributes and meteorology for
  large-sample studies. *Hydrology and Earth System Sciences* 21, 5293–5313.
- Kratzert, F. et al. (2023). Caravan — A global community dataset for large-sample hydrology. *Scientific Data* 10, 61.
- Knoben, W. J. M., Freer, J. E., Peel, M. C., Fowler, K. J. A., Woods, R. A. (2020). A brief analysis of conceptual model
  structure uncertainty using 36 models and 559 catchments. *Water Resources Research* 56, e2019WR025975.
- Muñoz Sabater, J. (2019). ERA5-Land hourly data from 1950 to present. Copernicus Climate Change Service (C3S) Climate Data Store,
  doi:10.24381/cds.e2161bac.
- Oudin, L. et al. (2005). Which potential evapotranspiration input for a lumped rainfall–runoff model? *Journal of Hydrology*
  303, 290–306.
