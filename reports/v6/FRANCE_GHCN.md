# HydroR V6.3 — Bassins français : pluie d'une station ou de plusieurs (repli GHCN)

## 0. Pourquoi un repli

L'objectif était de caler GR4J sur des bassins français avec une **pluie de bassin SAFRAN**, tirée des fichiers SIM2 de
Météo-France publiés sur data.gouv. Ce n'a pas été possible :

- l'hôte `object.files.data.gouv.fr` est autorisé dans l'environnement, mais le proxy de sortie n'a jamais réussi à s'y connecter
  (erreur 502, essais le 21 et le 22 décembre 2026) ;
- Caravan-MultiMet, utilisé en V6.2, ne contient aucun bassin CAMELS français, et aucune station GRDC française n'a été trouvée
  dans sa liste (sans catalogue GRDC pour le confirmer).

Faute de mieux, l'utilisateur a choisi un **repli sur les pluviomètres GHCN-Daily** déjà utilisés en V5. Ce n'est **pas** une
pluie de bassin. La question traitée est donc plus étroite :

> Sur les mêmes bassins français, une pluie moyennée sur **plusieurs stations** change-t-elle les résultats de GR4J par rapport à
> la pluie de la **seule station la plus proche** (méthode de la V5) ?

Tous les chiffres ci-dessous ont été **mesurés** dans cette session.

## 1. Données et protocole

| Élément | Choix |
|---|---|
| Sites | Référentiel Hub'Eau (9 011 sites de métropole). Sont retenus les sites de type `STANDARD` dont l'influence générale vaut 1 (« nulle ou faible » dans la nomenclature Sandre ; libellé non vérifié depuis cet environnement), de surface publiée comprise entre 10 et 5 000 km² et dont l'exutoire est à moins de 700 m d'altitude : **2 090 sites** |
| Pluviomètres | NOAA GHCN-Daily, stations françaises dont la pluie couvre au moins 80 % des jours de 2001–2023, valeurs sans indicateur de qualité. Les stations distantes de moins de 2 km sont regroupées : un même site est souvent publié sous deux identifiants. Il reste **49 stations indépendantes** sur 72, soit environ une pour 11 000 km² |
| Pluie « mono » | Station la plus proche de l'exutoire. Les jours où elle n'a pas de valeur, la suivante par distance prend le relais (jours comptés) |
| Pluie « multi » | Moyenne pondérée par 1/d² (distance plancher de 5 km) des stations situées à moins de R = 15 km + 2·√(S/π) de l'exutoire et ayant une valeur ce jour-là. Si aucune n'en a, la station disponible la plus proche prend le relais (jours comptés) |
| Température | Même pondération que « multi », identique pour les deux pluies. Les jours sans aucune valeur prennent la moyenne du jour calendaire (médiane de 57 jours sur 8 401). L'ETP est calculée par HydroR (Oudin) à la latitude du site |
| Sélection des bassins | Au moins 2 stations dans R et la station la plus proche à moins de 40 km : **61 sites** |
| Débits | Connecteur Hub'Eau de l'application (`fetchHubeauDaily`) |
| Protocole | Celui de la V5 et de la V6.2 : calage KGE sur 2002–2012, contrôle sur 2013–2023, mise en route de 365 jours |

**Limite principale.** Sans contour de bassin, le rayon R est centré sur l'**exutoire**, pas sur le bassin. La « moyenne » ne
porte donc que sur les stations voisines de l'exutoire. Pour 32 des 36 bassins comparés, elle n'en réunit que **deux**.

**Bassins non calés : 25 sur 61.** Leur série Hub'Eau ne suffit pas sur la période de calage :

- 16 sites n'ont **aucun** débit publié sur 2001–2023 ;
- 9 sites en ont trop peu (moins de 365 jours ou moins de 70 % des jours).

Aucun des 5 bassins de la V5 n'est dans l'échantillon. En Bretagne et en Touraine, aucun n'a deux stations dans son rayon.

Les **36 bassins comparés** vont de 15 à 4 598 km² (médiane 987 km²). Ils se répartissent ainsi par lettre de zone
hydrographique :

- A (Rhin, Meuse amont, Moselle) : 13 ;
- B : 2 ;
- F (Seine aval, région parisienne) : 5 ;
- H : 3 ;
- I : 2 ;
- O (Garonne, Tarn, Lot) : 7 ;
- P : 2 ;
- Q : 1 ;
- Y : 1.

La station la plus proche est à 18,9 km de l'exutoire en médiane.

Scripts :

- `scripts/validation/gr4j-france-ghcn.mts` : sélection, forçages, calage et contrôle ;
- `scripts/validation/gr4j-france-ghcn-synthese.mts` : synthèse.

Résultats par bassin et par variante : `reports/v6/france_ghcn_resultats.csv`.

## 2. Résultats en contrôle (2013–2023), 36 bassins

| Indicateur | Station la plus proche | Plusieurs stations |
|---|---|---|
| KGE de contrôle, médiane (q25, q75) | 0,73 (0,65 ; 0,81) | **0,75** (0,70 ; 0,82) |
| NSE de contrôle, médiane | 0,56 (0,38 ; 0,72) | 0,62 (0,48 ; 0,71) |
| KGE de calage, médiane | 0,79 (0,70 ; 0,85) | 0,80 (0,75 ; 0,84) |
| PBIAS signé, médiane | −4,6 % (−11,0 ; +5,3) | −3,2 % (−9,0 ; +7,6) |
| \|PBIAS\|, médiane | 9,2 % (5,1 ; 12,6) | 8,9 % (5,1 ; 13,5) |
| r, médiane | 0,82 | 0,84 |
| β (rapport des moyennes), médiane | 0,95 | 0,97 |
| KGE ≥ 0,5 | 33 / 36 | 35 / 36 |
| NSE > référence « régime moyen » | 30 / 36 | 32 / 36 |

### Comparaison appariée (multi − mono, mêmes bassins)

- **KGE de contrôle.**
  - Différence médiane de **+0,01** (q25 0,00 ; q75 +0,03).
  - La pluie multi-stations est meilleure sur **30 bassins**, moins bonne sur 6 (test du signe bilatéral, p = 7·10⁻⁵).
  - Les plus grands gains sont dans les Causses et les Cévennes : La Dourbie à Nant passe de 0,50 à 0,77, le Tarn à Mostuéjouls
    de 0,49 à 0,65, l'Ariège à Auterive de 0,59 à 0,75.
  - La plus forte perte concerne le Céou à Saint-Cybranet : 0,89 → 0,78.
- **Volume.** Aucune amélioration : |PBIAS| plus faible sur 18 bassins, plus fort sur 18 (p = 1). La pluie moyenne des deux
  variantes est la même en médiane (rapport de 1,00, de 0,83 à 1,66).
- **Substitutions.** Elles sont rares : 0 jour en médiane pour les deux variantes, 940 jours au plus en « mono » et 827 en
  « multi ».
- **Paramètres sur une borne du calage.**
  - En « multi » : X1 sur sa borne haute (5 000 mm) pour l'Essonne.
  - En « mono » : X4 sur l'Augraben (15 km²) et X2 sur l'Eure.

## 3. Lecture

1. **Plusieurs stations améliorent un peu la chronologie, pas le volume.** Le gain est régulier, mais faible en médiane (+0,01
   de KGE ; r passe de 0,82 à 0,84). Il est fort là où la pluie varie beaucoup sur de courtes distances (Causses, Cévennes,
   Pyrénées). Le biais de volume ne bouge pas, ce qui est attendu : deux pluviomètres voisins de l'exutoire ne donnent pas la
   pluie du bassin.
2. **La sous-estimation du volume constatée en V5 n'est pas tranchée.**
   - Sur ces 36 bassins, le volume est sous-estimé en médiane (PBIAS de −4,6 % et −3,2 %), avec une forte dispersion entre
     bassins (de −25 % sur la Dives à +21 % sur l'Essonne).
   - En V6.2, avec une vraie pluie de bassin (ERA5-Land), le biais médian était de +2,9 % aux États-Unis.
   - La différence est cohérente avec un effet de la pluie ponctuelle. Mais les pays, les sources et les bassins diffèrent : ce
     n'est pas une démonstration. Seule une pluie de bassin française (SAFRAN) permettrait de trancher.
3. **Le niveau de performance est proche de la V5 et des bassins humides de la V6.2.** KGE de contrôle médian de 0,75, 35
   bassins sur 36 au-dessus de 0,5. L'échantillon est cependant biaisé vers les bassins proches d'une station synoptique et vers
   le Nord-Est.
4. **Le repli n'apporte pas la pluie de bassin demandée par la feuille de route.** Le réseau GHCN français est trop clairsemé :
   49 stations indépendantes, seulement 61 sites sur 2 090 avec deux stations dans leur rayon. Il ne remplace pas SAFRAN.

## 4. Limites

- **Ce n'est pas une pluie de bassin.** La moyenne porte sur 2 à 4 stations proches de l'exutoire, sans contour de bassin.
- **Échantillon restreint et biaisé.**
  - 36 bassins seulement, dont 13 en zone A.
  - Aucun bassin breton, ni aucun des 5 bassins de la V5.
  - Bassins choisis près des stations GHCN.
- **Neige.** Le seuil de 700 m porte sur l'altitude de l'exutoire, pas sur celle du bassin. Des bassins à composante nivale
  peuvent rester dans l'échantillon (Garonne à Saint-Gaudens, Ariège à Auterive) ; la part nivale n'est pas calculée.
- **Influence humaine.** La sélection s'appuie sur le code d'influence publié par Hub'Eau, sans autre vérification. Le nom du site
  de l'Orne à Grimbosq mentionne un barrage (Val de Viard).
- **Un seul protocole** : un découpage de périodes, un critère, un départ d'optimisation, ETP d'Oudin.
- **Usage.** HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision de sécurité.

## 5. Reproduire

Il faut Node et un accès réseau à `hubeau.eaufrance.fr` et `noaa-ghcn-pds.s3.amazonaws.com`. Le dossier de travail reçoit environ
250 Mo de fichiers GHCN et le référentiel Hub'Eau. L'exécution a pris 126 s ici.

Pour sélectionner les bassins, construire les forçages, caler et contrôler :

```bash
npx tsx scripts/validation/gr4j-france-ghcn.mts <dossier>
```

Pour produire la synthèse :

```bash
npx tsx scripts/validation/gr4j-france-ghcn-synthese.mts <dossier>/resultats.json
```

## 6. Suite

La pluie de bassin française reste à faire avec SAFRAN, voir `CONTEXT.md`. Deux voies :

1. réessayer `object.files.data.gouv.fr` depuis une nouvelle session ;
2. ou utiliser des fichiers SIM2 téléchargés par l'utilisateur et partagés avec la session (Remote Control).

Le contour des bassins pourra être délimité par le moteur de terrain d'HydroR sur le MNT Copernicus GLO-30, à partir de
l'exutoire Hub'Eau. Les 36 bassins de ce rapport, déjà calés avec les deux pluies GHCN, serviront alors de comparaison directe.
