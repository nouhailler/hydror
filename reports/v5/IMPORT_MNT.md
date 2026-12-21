# HydroR V5 — Import de MNT réels (module V5.1)

Date : 21 décembre 2026. Branche `claude/eager-wright-g16q7j`. Les résultats ci-dessous ont tous été obtenus par exécution ; aucun n’est supposé. Le chiffre de mémoire par cellule a été mesuré ; le reste du dimensionnement en a été déduit (§ 6).

## 1. Ce qui est livré

| Élément | Où | État |
|---|---|---|
| Moteur sur grille quelconque : W × H, mailles dx ≠ dy, masque NoData, exutoire choisi | `src/lib/hydro.ts` (`analyzeDem`, `pickOutlet`, `edgeContactCells`) | Opérationnel et vérifié (18 tests `dem.test.ts`, non-régression V4 identique) |
| Lecture GeoTIFF (bibliothèque `geotiff` 3.0.5, licence MIT) | `src/lib/dem/reader.ts` | Opérationnel et vérifié (35 tests `geotiff.test.ts` et un fichier réel) |
| Interprétation des métadonnées : CRS, unités, géoréférencement, contrôles | `src/lib/dem/metadata.ts`, `geodesy.ts` | Opérationnel et vérifié |
| Plan d’import : agrégation, découpe, limites, estimation mémoire | `src/lib/dem/plan.ts` | Opérationnel et vérifié |
| Calcul dans un Web Worker, avec progression | `src/lib/dem/worker.ts`, `client.ts`, `protocol.ts` | Opérationnel (parcours navigateur) |
| Persistance locale (IndexedDB, sans serveur) | `src/lib/dem/store.ts` | Opérationnel (rechargement vérifié) |
| Interface : dialogue d’import, aperçu, découpe, exutoire sur la carte, hypothèses | `DemImportDialog.tsx`, `ImportedDemCard.tsx`, `InteractiveMap.tsx` | Opérationnel (parcours de 25 contrôles) |
| Provenance des données importées (statuts `importee`, `calculee`, `hypothese`, `indisponible`) | `src/data/provenance.ts`, exports, rapport | Opérationnel (vérifié dans les exports et le rapport) |
| Bassins de démonstration V4 | inchangés | Conservés : sortie numérique identique à la référence V4, 21 parcours V4 réussis |

Aucun backend, compte ou service distant n’est nécessaire : le fichier est lu dans le navigateur et ne quitte pas le poste.

## 2. Méthode

### 2.1 Lecture et contrôles

1. **Ouverture.** Le fichier est lu à la demande (`fromBlob`) : seules les tuiles ou bandes nécessaires sont décodées. Compressions : celles que gère `geotiff`. Testées : aucune et Deflate (tests), Deflate tuilée (fichier Copernicus).
2. **Géoréférencement.** Les balises lues sont ModelTiepoint et ModelPixelScale, ou ModelTransformation. Une transformation avec rotation est refusée. En `PixelIsPoint`, l’origine est décalée d’un demi-pixel.
3. **CRS.** Le moteur reconnaît trois cas :
   - **projeté** : il prend l’unité linéaire déclarée (mètre, pied international, pied US) ;
   - **géographique** : le pixel est converti en mètres à la latitude centrale, sur l’ellipsoïde WGS 84 ;
   - **Web Mercator** : il applique la correction cos φ.

   **Les distances métriques ne sont jamais appliquées à des degrés.** Si les coordonnées contredisent le CRS déclaré, le fichier est refusé (« métadonnées de projection erronées »). C’est le cas de degrés déclarés en Lambert-93, ou de mètres déclarés en WGS 84.
4. **Altitudes.** Le moteur reconnaît comme NoData :
   - la valeur NoData déclarée (comparée en Float32) ;
   - NaN, et les valeurs au-delà de ±1e30 ;
   - sans déclaration, les valeurs usuelles −32768, −32767, −9999 et −99999, avec un avertissement.

   Altitudes hors de [−500 ; 9 000] m : **refus**, avec une suggestion d’unité. L’utilisateur choisit alors l’unité verticale (m, dm, cm, ft). Un relief nul est refusé, de même qu’un MNT sans cellule valide.
5. **Autres refus explicites :**
   - fichier non TIFF ou tronqué ;
   - absence de géoréférencement ;
   - CRS géocentrique ;
   - unité inconnue ;
   - fichier à plusieurs bandes ou en octets (UInt8, probablement une image et non un MNT).

### 2.2 Plan d’import (limites explicites)

| Limite | Valeur | Effet |
|---|---|---|
| Cellules d’analyse | 1 048 576 (`MAX_ANALYSIS_CELLS`) | Agrégation par facteurs entiers fx × fy, choisis pour des mailles proches du carré |
| Pixels source | 400 millions (`MAX_SOURCE_CELLS`) | Au-delà, l’import est refusé ; il faut découper le fichier |
| Lecture par bandes | ≈ 4 millions de pixels par bande | La mémoire de lecture ne dépend pas de la hauteur du fichier |

Règles appliquées :

- **Agrégation.** On fait la moyenne des pixels valides d’un bloc. Le bloc devient NoData si moins de 50 % de ses pixels sont valides.
- **Découpe.** L’utilisateur la trace en glissant sur l’aperçu. La maille d’un fichier géographique est recalculée à la latitude de la fenêtre.
- **Avant l’import, le dialogue affiche :**
  - la grille d’analyse ;
  - la maille ;
  - le facteur d’agrégation ;
  - la mémoire de calcul estimée.

### 2.3 Analyse

Le moteur V4 est réutilisé tel quel sur la grille réelle : Priority-Flood + ε, D8, accumulation, Horn avec dx et dy, Strahler, HAND. Il n’a pas été réécrit.

- **Exutoire.** Il est automatique (la sortie la plus drainante) ou cliqué. Un clic est recalé sur la cellule du réseau affiché la plus proche, dans un rayon de `max(2, ⌈24 / s⌉)` cellules ; hors du réseau, le clic est refusé avec un message.
- **Bassin tronqué.** Le moteur compte les cellules du bassin qui touchent le bord du MNT, une zone NoData ou une sortie de domaine (`edgeContactCells`), hors du voisinage de l’exutoire. Si ce nombre est positif, l’interface et le rapport indiquent que le bassin est peut-être tronqué.

## 3. Tests automatisés (exécutés : 130 tests sur 130 réussis, `npm test`)

Les fichiers de test sont des GeoTIFF fabriqués en mémoire par un écrivain TIFF minimal (`src/__tests__/helpers/tiff.ts`, utilisé uniquement dans les tests).

| Fichier | Tests | Couvre |
|---|---|---|
| `dem.test.ts` | 18 | Grilles non carrées ; aire avec dx ≠ dy ; pente d’un plan (atan 0,1) ; comblement ; NoData ; recalage de l’exutoire ; bassin intérieur sans contact de bord ; cas d’erreur ; cohérence avec le moteur V4 |
| `geotiff.test.ts` | 35 | Voir le détail ci-dessous |

Détail de `geotiff.test.ts` :

- **Métadonnées :** Lambert-93 ; pieds et pieds US ; PixelIsPoint ; ModelTransformation ; table WGS 84 (78 846,8 / 111 131,7 / 110 574,3 / 111 319,5 m) ; pixels de 1″ ; variation d’échelle ; Web Mercator.
- **Altitudes :** valeurs exactes en Deflate et sans compression ; le moteur utilise bien les altitudes importées.
- **NoData :** int16, float32, NaN, −32768 implicite ; règle de la moyenne par bloc ; fichier entièrement NoData.
- **Fichiers invalides et refus :** fichier non TIFF ; fichier tronqué ; absence de géoréférencement ; deux cas de projection incohérente ; rotation ; unité inconnue ; centimètres puis `verticalScale` ; relief nul ; plusieurs bandes ; UInt8.
- **Plan d’import :** agrégation proche du carré ; plan d’un très grand fichier ; équivalence entre lecture par bandes et lecture globale ; découpe ; latitude de découpe ; progression ; aperçu.

Le contrôle de non-régression V4 compare la sortie numérique complète des trois bassins de démonstration à la référence produite par `main`. Résultat : **identique** après chaque étape B1 et B2.

## 4. Parcours navigateur (Playwright, version de production `vite build` + `vite preview`)

Le parcours d’import compte **25 contrôles sur 25 réussis**. Il couvre :

- les refus : fichier non TIFF, absence de géoréférencement, projection fausse ;
- l’interprétation d’un fichier Lambert-93 ;
- le plan et la découpe ;
- l’import de 66 000 cellules en ≈ 0,5 s ;
- les statuts de provenance ;
- le refus d’un exutoire hors réseau ;
- le déplacement de l’exutoire (34,6 → 17,3 km²) ;
- le GeoJSON en Lambert-93 avec `crs` et provenance ;
- les hypothèses hydrologiques ;
- l’écran sans occupation du sol ;
- l’écran de crue, le CSV et le rapport ;
- la persistance après rechargement ;
- le basculement entre démonstration et import, et la suppression avec nettoyage d’IndexedDB ;
- l’absence d’erreur dans la console.

Les **21 parcours V4** restent réussis.

## 5. Contrôle sur données réelles

### 5.1 Données

| Donnée | Source | Statut |
|---|---|---|
| MNT | Copernicus DEM GLO-30, tuile `Copernicus_DSM_COG_10_N44_00_E004_00_DEM.tif` (bucket public `copernicus-dem-30m`, AWS). 3600 × 3600 pixels Float32, Deflate tuilée, WGS 84, PixelIsPoint, 45 405 284 octets, sha256 `30eef7e3d6675a4df0fd8ffd5d5e398cc95b6f5bd28d6071b10439d9670f08b4`, téléchargée le 21/12/2026 | Observée réelle (produit satellitaire) |
| Surfaces de référence | Hub’Eau, `referentiel/sites`, champ `surface_bv`, relevé le 21/12/2026 | Référence publiée, de méthode non précisée par l’API |
| Positions des stations | Hub’Eau, `referentiel/stations` (lon/lat WGS 84) | Observée réelle |

L’exutoire est placé à la position publiée de la station, puis recalé dans un rayon de 300 m sur la cellule de plus forte accumulation. Ce recalage est nécessaire : une station positionnée à quelques dizaines de mètres de la rivière tomberait sinon sur un versant. Le script est `scripts/validation/mnt-copernicus.mts` ; il a été relancé pour ce rapport, avec des résultats identiques.

### 5.2 Résultats — tuile entière, plan par défaut (720 × 1200 cellules, maille 110,5 × 92,6 m, agrégation 5 × 3)

| Station | Rivière | Surface officielle (km²) | Surface délimitée (km²) | Écart | Recalage (m) | Contact de bord |
|---|---|---|---|---|---|---|
| V4300001 | L’Ouvèze au Pouzin | 123 | 128,5 | +4,5 % | 344 | 0 |
| V5015210 | La Volane à Vals-les-Bains | 109 | 109,3 | +0,3 % | 278 | 0 |
| V4145210 | La Glueyre à Gluiras | 70,9 | 72,3 | +1,9 % | 380 | 0 |
| V5014030 | L’Ardèche à Ucel | 477 | 480,7 | +0,8 % | 432 | 0 |
| V5014010 | L’Ardèche à Vogüé | 623 | 628,7 | +0,9 % | 355 | 0 |
| V4154010 | L’Eyrieux aux Ollières | 638 | 615,0 | **−3,6 %** | 299 | **58** |

Lecture de la tuile : 2,7 s ; analyse ≈ 1,0 à 1,15 s par bassin (Node 22).

### 5.3 Résultats — découpe autour de chaque station (± 0,6° en longitude, ± 0,42° en latitude), maille cible 30 m

La maille obtenue est de 66 à 88 × 92,6 m : elle est limitée par le plafond de 1 048 576 cellules.

| Station | Officielle (km²) | Délimitée (km²) | Écart | Grille | Contact de bord |
|---|---|---|---|---|---|
| V4300001 | 123 | 128,3 | +4,3 % | 1039 × 793 @ 66,1 × 92,6 m | 0 |
| V5015210 | 109 | 109,8 | +0,7 % | 870 × 912 @ 88,2 × 92,6 m | 0 |
| V4145210 | 70,9 | 72,2 | +1,8 % | 1200 × 708 @ 66,0 × 92,6 m | 0 |
| V5014030 | 477 | 479,6 | +0,5 % | 896 × 952 @ 88,2 × 92,6 m | 0 |
| V5014010 | 623 | 627,5 | +0,7 % | 900 × 1008 @ 88,3 × 92,6 m | 0 |
| V4154010 | 638 | 612,6 | **−4,0 %** | 1181 × 730 @ 66,1 × 92,6 m | **90** |

### 5.4 Contrôle de détection de troncature (fenêtre volontairement trop petite, ± 0,32°)

La fenêtre est plus petite, donc la maille est plus fine : 44 × 61,7 m.

| Station | Officielle (km²) | Délimitée (km²) | Écart | Contact de bord |
|---|---|---|---|---|
| V4300001 Ouvèze | 123 | 127,7 | +3,8 % | 0 |
| V5015210 Volane | 109 | 109,9 | +0,8 % | 0 |
| V4145210 Glueyre | 70,9 | 71,9 | +1,4 % | 0 |
| V5014030 Ardèche à Ucel | 477 | 455,9 | −4,4 % | 55 |
| V5014010 Ardèche à Vogüé | 623 | 542,7 | −12,9 % | 364 |
| V4154010 Eyrieux | 638 | 481,5 | −24,5 % | 287 |

Les trois bassins coupés par la fenêtre ont un compteur de contact positif. Dans ces trois séries d’essais, **tout bassin sous-estimé de plus de 3 % a été signalé** et aucun bassin signalé « sans contact » n’était tronqué. Les trois petits bassins gardent le même ordre d’écart à 44 m qu’à 110 m.

### 5.5 Interprétation

- **Écarts.** Cinq bassins sur six sont délimités à moins de 5 % de la surface publiée (de +0,3 % à +4,5 %). C’est l’ordre de grandeur attendu pour un MNT de 30 m agrégé à environ 100 m.
- **Eyrieux (−3,6 % à −4,0 %).** La station est proche du bord nord de la tuile (45° N). Le moteur signale un contact de bord : le bassin déborde vraisemblablement sur la tuile voisine (N45E004). L’écart est donc une limite de l’emprise, non de la méthode ; il est signalé comme tel.
- **Ouvèze (+4,5 %).** C’est le plus grand écart, et il n’a pas de contact de bord. Les causes possibles sont le recalage de l’exutoire, une ligne de partage des eaux mal résolue sur un plateau, ou le fait que le MNT soit un modèle de surface (§ 7). Elles n’ont pas été départagées.
- **Portée de ce contrôle.** Il valide la **chaîne technique** et la **cohérence géométrique** sur six bassins réels d’une seule région : lecture, CRS géographique, conversion en mètres, NoData, agrégation, délimitation, aire. Ce n’est **pas une validation scientifique** du moteur : un seul MNT, une seule région de relief marqué, et une surface de référence dont la méthode de calcul n’est pas documentée par l’API.

## 6. Performances et mémoire mesurées

| Mesure | Valeur | Conditions |
|---|---|---|
| Analyse de 1 048 576 cellules (plafond) | 1,4 s analyse + < 0,05 s réseau | Node 22, `scripts/validation/perf-analyse.mts` |
| Analyse de 262 144 / 65 536 / 16 384 cellules | 0,39 s / 0,11 s / 0,05 s | idem |
| Grille non carrée 2048 × 512 avec 40 % de NoData | 0,89 s ; contact de bord signalé (293 cellules) | idem |
| Modèle de terrain conservé | 42 octets par cellule | Somme des tableaux typés du modèle |
| Pic de RSS pendant l’analyse | ≈ 92 à 104 octets par cellule (grille 1024²) | Comprend les tampons temporaires |
| Constante `BYTES_PER_ANALYSIS_CELL` | **96, conservée** | Cohérente avec le pic mesuré |
| Tuile Copernicus dans le navigateur : inspection et aperçu | 2,9 s | Chromium headless, version de production |
| Tuile Copernicus dans le navigateur : import et analyse (864 000 cellules) | 7,5 s | idem ; calcul dans le Worker, interface réactive |
| Tuile Copernicus dans le navigateur : rechargement depuis IndexedDB | 3,1 s | idem |
| Mémoire du navigateur pendant l’import de la tuile | +330 Mo environ (pic Chromium 906 Mo contre 580 Mo au repos) ; tas JS de la page 81 Mo après import | Somme des processus Chromium |
| Mémoire de calcul affichée par le dialogue pour la tuile | 131 Mo | Estimation du plan |

**Écart constaté et corrigé.** Le dialogue affichait « Mémoire estimée : 131 Mo », mais le navigateur a consommé environ 2,5 fois plus. L’estimation ne compte que la grille d’analyse et la bande de lecture : elle omet le décodage des tuiles par `geotiff` et le rendu de la carte (ombrage, contours, réseau vectoriel). Le libellé est devenu « Mémoire de calcul estimée », avec la mention « le navigateur peut consommer 2 à 3 fois plus ». Le facteur 2 à 3 repose sur **une seule mesure**.

## 7. Limites (non masquées)

1. **Copernicus GLO-30 est un modèle numérique de surface (DSM)**, pas un modèle de terrain nu. Forêts et bâtiments relèvent les altitudes, et des ponts ou digues peuvent barrer artificiellement les écoulements. HydroR ne corrige pas ces effets.
2. **Un seul fichier par import, sans mosaïque.** Un bassin qui s’étend sur plusieurs tuiles est tronqué (cas de l’Eyrieux). La troncature est signalée, pas corrigée. Il faut assembler les tuiles au préalable, par exemple avec `gdalbuildvrt` puis `gdal_translate`.
3. **Plafond d’un million de cellules.** Une tuile de 1° est agrégée à environ 100 m ; un MNT de 1 m sur une emprise de plus d’un kilomètre carré est fortement agrégé. Les petits bassins (quelques km²) perdent alors en précision. La découpe permet de garder une maille plus fine.
4. **Variation d’échelle.** En CRS géographique ou en Web Mercator, la maille est calculée à la latitude centrale et supposée constante sur la grille. La variation réelle est affichée : 0,86 % sur la tuile 44–45° N. Elle reste négligeable sur une tuile, mais pas sur une grande emprise en latitude.
5. **Exutoire.** Le recalage sur la cellule la plus drainante, ou sur le réseau affiché, peut choisir un affluent voisin si la station est mal positionnée ou si le seuil du réseau est grossier. La surface obtenue doit être comparée à la surface publiée quand elle existe.
6. **D8 et comblement.** Ce sont des choix V4, conservés. Le D8 est connu pour produire des réseaux rectilignes, et le comblement efface les dépressions réelles (karst, lacs).
7. **Bords NoData.** Les bords irréguliers d’un MNT (côte, découpe administrative) produisent des contours et des sorties de domaine artificiels. Ils sont comptés comme contact de bord.
8. **Seuil du réseau.** Il est fixé en km² (minimum 1 km²) ; les têtes de bassin plus petites ne sont pas dessinées.
9. **Formats non pris en charge :**
   - fichiers multibandes ;
   - CRS absents de la table interne : l’utilisateur peut saisir un code EPSG, mais seule l’unité est alors vérifiée, pas l’ellipsoïde ;
   - transformations avec rotation ;
   - géoïde et altitudes ellipsoïdales : l’altitude est prise telle quelle.
10. **Pas d’occupation du sol associée.** Les paramètres hydrologiques d’un bassin importé (C, Montana, Manning, largeur du lit) sont des **hypothèses** saisies par l’utilisateur et marquées comme telles. L’estimation de crue qui en découle est un ordre de grandeur, non une prévision.

## 8. Reproduire

```bash
npm test
```

```bash
curl -o /tmp/cop.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N44_00_E004_00_DEM/Copernicus_DSM_COG_10_N44_00_E004_00_DEM.tif
```

```bash
npx tsx scripts/validation/mnt-copernicus.mts /tmp/cop.tif full
```

```bash
npx tsx scripts/validation/mnt-copernicus.mts /tmp/cop.tif 30 300 0.6
```

```bash
npx tsx --expose-gc scripts/validation/perf-analyse.mts 128 256 512 1024
```

`tsx` est fourni par `npx` et n’est pas une dépendance du projet.
