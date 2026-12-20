# Audit des données géographiques et environnementales

## 1. Constat initial (avant V4)

Le fichier `src/data/basins.ts` décrivait trois bassins comme des bassins réels de l’Idaho. Il leur associait des métadonnées qui semblaient authentiques :

- un code HUC-8 ;
- des coordonnées de centre ;
- une projection et la mention « DEM 10 m (USGS 3DEP) » ;
- des identifiants de stations USGS et SNOTEL ;
- des codes Natura 2000 et ZNIEFF.

Le relief, en revanche, était **entièrement procédural** : bruit de Perlin initialisé par une graine. Ces identifiants viennent du prototype d’origine (`git show 83cc0b3:src/data/basinData.ts`).

### Vérifications effectuées (sources publiques, décembre 2026)

| Élément affiché | Vérification | Conclusion |
|---|---|---|
| HUC-8 17060306 « Clearwater » | Pages Clearwater et Lochsa du DEQ de l’Idaho ; le sous-bassin Clearwater couvre environ 2 351 mi² (≈ 6 089 km²) | Le code existe, mais la surface affichée (1 428,6 km²) ne correspond pas |
| Bassin « Lochsa » | USGS 13337000 « Lochsa River near Lowell » ; drainage d’environ 1 180 mi² (≈ 3 056 km²), HUC 17060303 (pubs.usgs.gov/wri/wri934076, Wikipedia « Lochsa River ») | Station réelle, mais la surface diffère d’un facteur 2 ou 3 |
| sta-12340500 | waterdata.usgs.gov : 12340500 = « Clark Fork above Missoula, MT » | **Mauvais bassin et mauvais État** |
| 13336500 « Middle Fork à Kooskia » | waterdata.usgs.gov : 13336500 = « Selway River near Lowell, ID » | **Libellé faux** |
| FR8201654 (Natura 2000) | EEA/EUNIS : site français « Basse Ardèche urgonienne » | **Site français réel rattaché à un bassin américain** |
| FR8201702, FR8201733 | Introuvables lors de la recherche | Non vérifiés |
| Codes ZNIEFF | Non contrôlés un par un | Non vérifiés ; incohérents par nature (inventaire français) |
| SNOTEL 540, 656, 588 | Non vérifiés | Non vérifiés |
| « DEM 10 m (USGS 3DEP) » | Le MNT est une grille procédurale de 144 × 144 (maille de 380 à 450 m) | **Faux** |

**Conclusion.** Les bassins ne correspondent à aucun bassin réel. Ni la surface, ni le relief, ni le réseau, ni la position ne sont réels. Les identifiants réels créaient une fausse impression d’authenticité. C’est un défaut P0.

## 2. Corrections V4

Conformément à l’interdiction d’inventer des identifiants de remplacement :

1. Champs **supprimés** du type `BasinDefinition` :
   - `hucCode` ;
   - `centerLat` et `centerLon` ;
   - `projection` ;
   - `demResolution`.
2. Bassins renommés « Démo A — montagne nivale », « Démo B — vallée urbanisée » et « Démo C — haute montagne ». La région devient « Bassin synthétique · graine N ». Les identifiants internes (`basin-402`…) sont conservés pour la persistance.
3. Stations renommées « Station simulée — exutoire », etc., avec des identifiants manifestement fictifs (`DEMO-A-EXU`).
4. Zonages :
   - renommés « Zone de protection (fictive) », « Zone d’inventaire écologique (fictive) » et « Corridor aquatique (fictif) » ;
   - statut `Fictif` ;
   - codes `DEMO-A-ZP`, etc. ;
   - les clés internes (`natura2000`, `znieff`, `trameBleue`) restent en place pour ne pas casser les rapports sauvegardés.
5. Occupation du sol décrite comme « procédurale, classes inspirées de CORINE ». Les codes CLC des classes sont conservés, car ils désignent une nomenclature et non un extrait.
6. Coordonnées :
   - l’identification et la fiche station affichent un **repère cartésien local en km** (`formatLocalKm`), avec le libellé « Repère local · maille N m » ;
   - l’export GeoJSON s’ancre sur un point **explicitement fictif (0° N, 0° E)**, pour rester conforme à RFC 7946 sans désigner un lieu réel ;
   - l’avertissement figure dans les métadonnées du fichier.
7. Le test `data.test.ts` vérifie l’absence de motifs `FR\d{7}`, USGS, HUC, SNOTEL, Idaho, Clearwater, Lochsa, 3DEP et EPSG dans les données. Il vérifie aussi que tous les zonages sont `Fictif`. (La clé interne de type de station `snotel` subsiste ; elle n’est pas affichée telle quelle : son libellé est « Nivomètre (simulé) ».)

## 3. Structure commune de provenance

`src/data/provenance.ts` définit `DatasetMeta` avec les champs suivants :

- `id`, `label` ;
- `status` : réelle / importée / synthétique / procédurale / indisponible / non vérifiée ;
- `source`, `retrievedAt`, `validity` ;
- `resolution`, `unit`, `crs` ;
- `transformations[]`.

`datasetCatalog(def, terrain)` renvoie le catalogue d’un bassin, qui est affiché à trois endroits :

- dans la carte « Sources et statut des données » de l’écran Carte ;
- dans la section 07 des rapports ;
- dans l’export JSON.

| Jeu | Statut | Résolution / unité |
|---|---|---|
| MNT | procédurale | maille ≈ 379 à 448 m, m |
| Limite et réseau | synthétique (calculé par le logiciel) | km, km² |
| Occupation du sol | procédurale | classe |
| Pédologie | indisponible | — |
| Zonages | procédurale | km² |
| Pluie de projet (Montana) | procédurale | mm/h |
| Pluviométrie observée | indisponible | — |
| Débit de base | procédurale | m³/s |
| Stations et télémétrie | synthétique | pas de 15 min ; m³/s, m, °C, mm |
| Enjeux | procédurale | — |

**Aucun jeu n’a le statut « réelle » ou « importée ».** Le test `Catalogue de provenance` le vérifie.

## 4. Paramètres physiques des bassins

| Bassin | Surface (paramètre) | Altitudes | Maille calculée | a₁₀₀ (mm/h) ; b | Débit de base | n ; B |
|---|---|---|---|---|---|---|
| Démo A | 1 428,6 km² | 482 à 2 648 m | 448 m | 48 ; 0,66 | 42,8 m³/s | 0,038 ; 46 m |
| Démo B | 982,4 km² | 395 à 2 210 m | 379 m | 44 ; 0,64 | 27,5 m³/s | 0,035 ; 38 m |
| Démo C | 1 120 km² | 640 à 2 715 m | 406 m | 52 ; 0,68 | 35,1 m³/s | 0,042 ; 40 m |

Ces valeurs sont des **paramètres de démonstration** plausibles pour des bassins de montagne de taille moyenne. Elles ne sont calées sur aucune observation. La maille de 380 à 450 m est grossière pour des bassins de cette taille. Elle explique la pente moyenne faible (6,5 à 7,1°) et la sensibilité des seuils exprimés en cellules (HAND = 70 cellules, plaine alluviale = 22 cellules).

## 5. Écarts restants

- Les noms d’enjeux (« Bourg aval », « Pont RD 12 ») et le tirant d’air des ponts (aléatoire et déterministe, de 1,5 à 3 m) sont fictifs. Ils sont signalés comme tels.
- Le préfixe « RD » évoque la voirie française. Il est conservé, car il n’identifie aucun ouvrage réel.
- Aucun jeu de données réel ne peut être chargé. C’est un sujet de V5.
