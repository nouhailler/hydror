# HydroR V5 — Sources de données hydrologiques réelles (module V5.2)

Date : 21 décembre 2026. Branche `claude/eager-wright-g16q7j`. Les API ont été interrogées le 21/12/2026 et les résultats ci-dessous ont tous été obtenus en les exécutant ; aucun n’est supposé. Une affirmation qui ne peut pas être vérifiée dans la documentation publiée ou dans les réponses est signalée comme hypothèse (§ 7).

HydroR ne fait que consulter et afficher des débits publiés. **Il ne convient ni à une étude réglementaire, ni à l’alerte de crue, ni à une décision de sécurité.** La seule source faisant foi pour ces usages est le producteur des données (Vigicrues, SCHAPI, USGS, etc.).

## 1. Ce qui est livré

| Élément | Où | État |
|---|---|---|
| Projections sans bibliothèque :<br>• Lambert conique conforme 2SP (Lambert-93, CC42–CC50)<br>• Mercator transverse (UTM, ETRS89-TM, NAD83-UTM)<br>• Albers (EPSG 5070) | `src/lib/dem/projections.ts`, `georef.ts` | Vérifié : 13 tests sur des exemples publiés ; 500 stations Hub’Eau à 5 mm près (§ 5.1) |
| Connecteur Hub’Eau Hydrométrie v2 : référentiel des sites et débits moyens journaliers (QmnJ) | `src/lib/obs/hubeau.ts` | Vérifié sur le service réel (§ 5.2) |
| Connecteur USGS Water Data OGC API v1 : stations, surface, débit journalier (00060 / 00003) | `src/lib/obs/usgs.ts` | Vérifié sur le service réel (§ 5.3) |
| Chronique journalière continue : lacunes conservées, conflits et valeurs hors période écartés | `src/lib/obs/daily.ts` | 18 tests `obs.test.ts`, sur des réponses réelles réduites (`src/__tests__/fixtures/obs/`) |
| Cache local (IndexedDB) et fonctionnement hors ligne | `src/lib/obs/cache.ts`, `src/state/ObsState.tsx` | Vérifié dans le navigateur (§ 5.4) |
| Interface :<br>• stations sur la carte ;<br>• fiche station ;<br>• chronique, comptes et provenance ;<br>• export CSV / JSON ;<br>• exutoire placé à la station | `ObservedStationsPanel.tsx`, `map/ObsStationMarkers.tsx` | Vérifiée : parcours de 21 et 7 contrôles (§ 5.4) |
| Statut et validation par observation | `ObsPoint.status`, `ObsPoint.validation` | Vérifié (§ 4) |
| Bassins de démonstration V4 | inchangés | Stations fictives conservées et non mélangées avec les stations réelles. Sortie numérique identique à la référence V4. 21 parcours V4 réussis. |

Aucun backend ni compte n’est nécessaire : le navigateur interroge directement les deux services, qui autorisent les requêtes d’une autre origine (CORS `*`). Aucune requête n’est émise avant une action explicite de l’utilisateur. Les stations réelles ne sont proposées que pour un MNT importé : les bassins de démonstration gardent leurs stations fictives, présentées comme telles.

## 2. Services utilisés

### 2.1 Hub’Eau — API Hydrométrie v2 (France)

| | |
|---|---|
| Opérations | Les deux suivantes, et elles seules :<br>• `referentiel/sites` : recherche par emprise, en WGS 84 (`bbox=minlon,minlat,maxlon,maxlat`) ;<br>• `obs_elab` avec `grandeur_hydro_elab=QmnJ`. |
| Unités publiées | Débits en **l/s**, convertis en m³/s (÷ 1000). Surfaces `surface_bv` en km². Dates en UTC (ISO 8601). |
| Coordonnées | Les coordonnées WGS 84 publiées sont utilisées telles quelles. Les coordonnées Lambert-93 publiées ont servi à valider nos projections (§ 5.1). |
| Pagination | • `obs_elab` : par curseur, avec `size` par défaut à 1 000 et au maximum à 20 000.<br>• Un lien `next` subsiste même sur la dernière page : la boucle s’arrête sur `count`.<br>• Garde-fous : au plus 50 pages et 200 000 lignes.<br>• Le référentiel est limité à `size` ≤ 10 000 et à une profondeur de 20 000. |
| Autres limites publiées | • URL de 2 083 caractères au maximum.<br>• La page « à propos » parle de plus de 20 requêtes par seconde.<br>• `observations_tr` (temps réel) ne remonte qu’à 1 mois : cette opération **n’est pas utilisée**. |
| Licence | **Licence Ouverte Etalab** : l’auteur doit être cité. Les CGU demandent de filtrer les requêtes pour ne télécharger qu’un sous-ensemble. La plateforme est fournie sans garantie et peut être suspendue sans préavis. |
| Types de sites | Exclu : `PONCTUEL`. Conservés : les autres types, dont `STANDARD`, observé dans les réponses mais absent de la documentation. |

**Choix de la série.** Interroger `obs_elab` par code de **site** renvoie en même temps la série du site (`code_station` nul) et celles de chacune de ses stations, aux mêmes dates.

Constaté sur V5014010 (QmnJ depuis 1990) : 28 046 lignes, réparties entre la série du site, V501401001 (13 477 lignes) et V501401002 (1 092 lignes). Le 01/01/1990, V501401002 vaut 109 700 l/s, contre 11 303 l/s pour le site.

Ces séries ne s’additionnent pas et ne doivent pas être mélangées. `selectHubeauSeries` en retient donc une seule, dans cet ordre de préférence :
1. la série du site ;
2. à défaut, celle de la station demandée ;
3. à défaut, la plus remplie.

Le choix est inscrit dans la provenance.

### 2.2 USGS — Water Data OGC API v1 (États-Unis)

| | |
|---|---|
| Base | `https://api.waterdata.usgs.gov/ogcapi/v1/collections` |
| Pourquoi pas WaterServices | Le service historique sera **arrêté définitivement le 22/02/2027**, avec des ralentissements et des coupures volontaires dès janvier 2027. Seule l’OGC API est utilisée. Le service historique n’a servi qu’à une comparaison ponctuelle (§ 5.3). |
| Collections | • `time-series-metadata` : séries 00060 / 00003, période (`begin`, `end`), série principale (`primary`).<br>• `monitoring-locations` : nom, position, `drainage_area`.<br>• `daily` : filtrée par `time_series_id`. |
| Unités | • `value` est une **chaîne** exprimée en ft³/s, convertie avec 1 ft³/s = 0,028316846592 m³/s.<br>• Une unité inattendue provoque une erreur explicite : aucune conversion n’est devinée.<br>• `drainage_area` est convertie avec 1 mi² = 2,589988110336 km² (unité supposée, voir § 7). |
| Pagination | • `limit` ≤ 50 000 (le service renvoie 400 au-delà).<br>• Lien `next` par `offset` pour `daily`, par `cursor` pour `monitoring-locations`.<br>• Le lien `next` de `monitoring-locations` **perd** `properties` : le connecteur le rajoute. |
| Quotas | Une clé api.data.gov est facultative ; HydroR n’en utilise pas. Le quota sans clé n’est pas publié. Un dépassement renvoie 429 Too Many Requests, présenté comme « limite atteinte ». |
| Licence | Données du domaine public pour l’essentiel (mention USGS), source citée. |
| Choix de la série | Pour chaque station, la série marquée `primary`, sinon celle dont la fin est la plus récente. Une station est dite active si sa dernière valeur date de moins de 60 jours. |

## 3. Chronique journalière

`buildDaily` produit une chronique continue, jour par jour, sur la période demandée :

- **Lacunes.** Un jour sans valeur publiée reste vide (`null`). Il n’est jamais comblé ni interpolé, et le graphique coupe le tracé à cet endroit.
- **Conflits.** Une date en double avec deux valeurs différentes est écartée et comptée.
- **Hors période.** Les valeurs hors de la période demandée sont ignorées et comptées.

La période par défaut couvre les 10 dernières années de la période publiée de la station.

**Convention de jour.** Le jour est celui que publie le producteur :
- Hub’Eau : date UTC du QmnJ ;
- USGS : champ `time` tel que publié (le fuseau du jour n’est pas précisé dans la réponse).

HydroR ne recalcule pas les moyennes journalières.

**Cache.** Les chroniques sont mises en cache localement (IndexedDB), une seule période par station : en télécharger une nouvelle remplace la précédente. Le cache n’est jamais rafraîchi automatiquement : « Actualiser » est une action explicite.

## 4. Statut de chaque observation

Chaque valeur porte deux attributs :
- un **statut**, au sens du module V5.7 ;
- une **validation**, telle que publiée par le producteur.

Le libellé de qualité d’origine est conservé (`quality`) et exporté.

| Producteur | Donnée publiée | Statut HydroR | Validation HydroR |
|---|---|---|---|
| Hub’Eau | `libelle_methode` contient « reconstitu » ou « interpol » | `reconstituee` | |
| Hub’Eau | `libelle_methode` contient « calcul » | `calculee` | |
| Hub’Eau | autre méthode (dont « Expertisée ») | `reelle` | |
| Hub’Eau | `code_statut` 16 (validée) | | `validee` |
| Hub’Eau | `code_statut` 12 ou 8 (pré-validée) | | `provisoire` |
| Hub’Eau | `code_statut` 4 ou 0 (brute) | | `brute` |
| USGS | `qualifier` contient `ESTIMATED` (ou `E`) | `reconstituee` | |
| USGS | autre | `reelle` | |
| USGS | `approval_status` Approved / Provisional / autre | | `validee` / `provisoire` / `brute` |

Ces comptes sont affichés et repris dans les exports :
- jours ;
- valeurs publiées ;
- lacunes ;
- valeurs reconstituées ;
- valeurs calculées ;
- valeurs provisoires ou brutes.

Les deux exports portent la provenance (source, licence, requêtes, date de collecte, unité d’origine, facteur de conversion, traitements) :
- **CSV :** la provenance figure en lignes d’en-tête commençant par `#`, puis une ligne par jour avec les colonnes `date;debit_m3s;statut;validation;qualite_producteur`.
- **JSON :** format `hydror-serie-observee`.

## 5. Vérifications exécutées

### 5.1 Projections

- **Exemples publiés** (13 tests `projections.test.ts`) :
  - Lambert conique 2SP : exemple de la note IOGP GN7-2 (Texas) ;
  - Mercator transverse : exemple de l’Ordnance Survey (OSGB) ;
  - Albers : exemple de Snyder ;
  - origine de Lambert-93 ;
  - UTM ;
  - allers-retours, et CRS non pris en charge renvoyant `null`.
- **Lambert-93 sur données réelles** : coordonnées Lambert-93 de 500 stations Hub’Eau, recalculées depuis leurs coordonnées WGS 84 publiées. Écart médian **4 mm**, maximum **5 mm**.

### 5.2 Hub’Eau, sur le service réel (`scripts/validation/connecteurs.mts`)

- **Recherche sur 4–5° E × 44–45° N** : 120 sites en 2 requêtes (967 ms), dont 84 en service et 84 avec une surface publiée.
- **V5014010 (Ardèche), 2014–2023** :
  - 3 652 jours, dont 3 652 valeurs publiées, 0 lacune ;
  - 172 jours reconstitués, 17 calculés ;
  - série du site retenue, séries des stations écartées et signalées.
- **Cohérence avec les moyennes mensuelles publiées.** Moyennes mensuelles recalculées à partir de nos QmnJ, comparées aux QmM publiés par Hub’Eau pour la même série :
  - 120 mois complets comparés ;
  - écart relatif moyen **0,003 %**, maximum **0,021 %**.

  Ce contrôle confirme la conversion d’unités, le choix de série et l’absence de décalage de dates. **Il ne valide pas les mesures elles-mêmes.**

### 5.3 USGS, sur le service réel

- **Recherche sur −116/−115° × 46/46,5°** : 10 stations avec un débit journalier (2 requêtes, 221 ms), dont 3 actives.
- **13337000 (Lochsa River near Lowell, ID)** :
  - surface publiée 1 178 mi², soit 3 051,0 km² ;
  - période publiée du 01/10/1910 au 20/12/2026.
- **13337000, 2014–2023** : 3 652 jours, 3 651 valeurs, 1 lacune, 267 jours reconstitués (`ESTIMATED`).
- **Identité avec le service historique `nwis/dv`** sur la même période :
  - 3 651 valeurs identiques ;
  - 0 différente ;
  - 0 absente de l’OGC API.

### 5.4 Parcours dans le navigateur (Chromium, build de production)

Parcours `stations` : **21/21 contrôles réussis.**

| Étape | Résultat |
|---|---|
| Préparation | MNT Copernicus N44E004 importé. Aucune requête n’est émise avant l’action de l’utilisateur. |
| Recherche Hub’Eau | 120 stations, placées sur la carte. |
| Fiche Vogüé (V5014010) | Exutoire à la station : 628,2 km² délimités, contre 623,0 km² publiés (**+0,8 %**). |
| Chronique 2016–2025 | • 3 653 jours, 3 653 valeurs ;<br>• 22 reconstituées, 6 calculées, 1 provisoire ou brute ;<br>• graphique tracé, provenance complète. |
| Exports | CSV de 3 653 lignes, avec la provenance en en-tête. JSON complet. |
| Carte et changement de service | • Un clic sur un symbole ouvre la fiche.<br>• USGS sur une emprise française : 0 station, sans erreur.<br>• Retour à Hub’Eau : résultats relus depuis le cache. |
| Hors ligne, après rechargement | • Stations et chronique affichées depuis le cache.<br>• Une nouvelle recherche affiche une erreur explicite (« service injoignable »), et le cache reste affiché.<br>• Actualiser affiche une erreur, et la chronique en cache est conservée. |
| Démonstration et console | Bassin de démonstration inchangé (stations fictives). Aucune erreur dans la console. |

Parcours `usgs` : **7/7 contrôles réussis.**

| Étape | Résultat |
|---|---|
| Préparation | MNT Copernicus N46W116 importé (sha256 `f3ce034e…fa96e`). USGS est proposé par défaut. |
| Recherche USGS | 16 stations. |
| Fiche Lochsa | • 1 279,6 km² délimités, contre 3 051,0 km² publiés (**−58,1 %**).<br>• Alerte de troncature : le bassin touche le bord de la tuile. Alerte d’écart important.<br>C’est le comportement attendu : le bassin déborde de la tuile. |
| Chronique 2016–2025 | 3 653 jours, 3 652 valeurs, 1 lacune, 280 reconstituées. Provenance : ft³/s, `time_series_id`, domaine public. |
| Console | Aucune erreur. |

Non-régression vérifiée sur ce même état du code :
- `tsc` sans erreur ;
- 165/165 tests unitaires ;
- parcours d’import de MNT : 25/25 ;
- parcours V4 : 21/21 ;
- sortie numérique V4 identique à la référence.

### 5.5 Recalage de l’exutoire sur une station : un défaut trouvé et corrigé

Une station publiée n’est pas exactement sur le talweg du MNT. L’exutoire est donc recalé dans un rayon de 300 m autour d’elle. La première version retenait la cellule la plus drainante du rayon.

`scripts/validation/usgs-surfaces.mts` a montré que cette règle fait **basculer les stations d’affluents sur la rivière principale voisine**. Sur la tuile N46W116 (grille 720 × 1 200, mailles de 106,6 × 92,6 m), on obtient les surfaces ci-dessous, en km².

| Station | Publiée | Recalage « plus drainante » | Recalage « surface » | Contact bord (« surface ») |
|---|---|---|---|---|
| 13336300 Gedney Creek | 124,7 | 543,3 (+335,7 %) | 123,6 (−0,9 %) | 0 |
| 13336900 Fish Creek | 227,9 | 689,3 (+202,4 %) | 228,4 (+0,2 %) | 0 |
| 13337100 Clear Creek | 264,2 | 2 688,4 (+917,7 %) | 201,2 (−23,8 %) | 64 |
| 13340615 Beaver Creek | 134,4 | 148,3 (+10,3 %) | 135,4 (+0,7 %) | 0 |
| 13340855 Reeds Creek | 162,1 | 165,6 (+2,1 %) | 162,0 (−0,1 %) | 0 |

Les 9 autres stations (Selway, Lochsa, Clearwater…) ont un bassin qui sort de la tuile. Ces bassins sont tronqués et signalés comme tels, quel que soit le mode de recalage.

**Correction.** Quand la surface publiée est connue, l’exutoire est recalé dans le même rayon sur la cellule dont la surface drainée en est la plus proche :
- critère : |ln(surface drainée / surface publiée)| ;
- égalité départagée par la distance à la station.

Sans surface publiée, la règle « plus drainante » reste appliquée. La fiche avertit alors que l’exutoire peut basculer sur une rivière voisine.

Le mode de recalage utilisé est enregistré (`outletStation.snap`) et figure dans la provenance. Il est couvert par 4 tests unitaires (`dem.test.ts`).

**Conséquence, affichée dans la fiche station.** Quand la surface publiée a guidé le recalage, l’écart entre surface délimitée et surface publiée **n’est plus une vérification indépendante** de cette surface. Les vérifications indépendantes sont les résultats en mode « plus drainante » sur des bassins sans ambiguïté de branche :
- Beaver Creek : +10,3 % ;
- Reeds Creek : +2,1 % ;
- les six stations Hub’Eau de `IMPORT_MNT.md` § 5 (de +0,3 % à +4,5 % pour les bassins non tronqués, dont Vogüé +0,9 %), obtenues par recalage « plus drainante ».

## 6. Erreurs présentées à l’utilisateur

Les erreurs sont classées par nature :
- hors ligne ;
- délai dépassé (30 s) ;
- limite du service (429) ;
- erreur HTTP ;
- format inattendu ;
- volume excessif ;
- annulation.

Le message nomme le service. Après une erreur, les résultats en cache restent affichés et sont présentés comme tels. Une opération peut être annulée.

## 7. Limites

**Données couvertes :**
- **Pas de pluie.** Aucune pluie observée n’est téléchargée par HydroR. *Mise à jour aux étapes D et E :* GR4J lit la pluie et l’ETP dans un CSV fourni par l’utilisateur. La validation de l’étape E a utilisé NOAA GHCN-Daily, préparé hors de l’application (COMPARAISON_OBSERVATIONS.md § 4.1).
- **Débits seulement.** Uniquement des débits moyens journaliers (QmnJ, 00060/00003) : ni hauteurs, ni débits instantanés, ni temps réel. Le temps réel n’est pas l’objet de HydroR, qui ne fait pas d’alerte.
- **Deux producteurs seulement.** France (Hub’Eau) et États-Unis (USGS).

**Accès aux services :**
- **Sans clé API.** Les quotas USGS sans clé ne sont pas publiés et un 429 est possible. HydroR ne lance que des requêtes ponctuelles, déclenchées par l’utilisateur.
- **Disponibilité non garantie.** Hub’Eau peut être suspendu sans préavis. La date d’arrêt de WaterServices montre que ces API évoluent : les connecteurs devront être revus si les schémas changent.

**Cache :**
- **Pas de rafraîchissement automatique.** Le cache ne garde qu’une période par station.

**Conventions et hypothèses :**
- **Convention de jour.** Le jour est celui du producteur (UTC pour Hub’Eau ; pour USGS, champ `time` dont le fuseau n’est pas précisé). Comparer jour à jour des séries de producteurs différents demanderait d’en tenir compte.
- **Unité de `drainage_area` (USGS).** Le schéma ne la précise pas ; seul `contributing_drainage_area` est documenté en milles carrés. Le mi² est donc **supposé**. Il est corroboré, sans être démontré, par :
  - la surface délimitée sur des bassins non tronqués (Beaver +10,3 %, Reeds +2,1 % en mode « plus drainante ») ;
  - avec des km², ces écarts seraient d’un facteur 2,59.

**Géoréférencement :**
- **Changement de datum ignoré.** RGF93, ETRS89 et NAD83 sont traités comme WGS 84 (écart métrique, négligeable devant des mailles de 25 à 100 m).
- **CRS non pris en charge.** NTF (27572), LAEA Europe (3035) et CH1903+ (2056) sont refusés, sans transformation approchée.

**Comparaisons de surfaces :**
- **Méthode des producteurs inconnue.** La méthode des surfaces publiées n’est pas connue (carte, MNT, date). Un écart de quelques pour cent ne désigne pas une erreur de l’un ou de l’autre.
- **Comparaison non indépendante en mode « surface ».** Voir § 5.5.

**Portée des vérifications.** Elles portent sur la lecture, la conversion et la restitution fidèle des données publiées. **Elles ne valident aucun modèle hydrologique.** La comparaison simulé / observé est décrite dans `COMPARAISON_OBSERVATIONS.md`, et les modèles dans `VALIDATION_MODELES.md`.

## 8. Reproduire

Les deux scripts interrogent les services réels.

```bash
npx tsx scripts/validation/connecteurs.mts
```

```bash
curl -o /tmp/n46w116.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N46_00_W116_00_DEM/Copernicus_DSM_COG_10_N46_00_W116_00_DEM.tif
```

```bash
npx tsx scripts/validation/usgs-surfaces.mts /tmp/n46w116.tif accumulation
```

```bash
npx tsx scripts/validation/usgs-surfaces.mts /tmp/n46w116.tif surface
```

```bash
npm test
```
