# Guide — Stations hydrométriques et débits observés

Ce guide sert à trouver les stations de mesure de débit situées sur un MNT importé, à télécharger leurs débits moyens
journaliers et à placer l'exutoire du bassin sur l'une d'elles. Les données sont des **observations réelles** publiées par
leur producteur. HydroR ne les modifie pas : il convertit seulement les unités en m³/s.

Le panneau n'existe que pour un **MNT importé** et géoréférencé. Les stations des bassins de démonstration sont fictives.

## 1. Rechercher

1. Écran **Carte**, panneau latéral **« Stations hydrométriques »**.
2. Choisissez la source.
   - **Hub'Eau · France** : API Hydrométrie, Licence Ouverte Etalab, sans clé.
   - **USGS · États-Unis** : Water Data OGC API, domaine public, sans clé.
   - La source est proposée selon la position du MNT.
3. Cliquez sur **« Rechercher dans l'emprise »**. Les stations apparaissent sur la carte.
   - Chacune porte un badge : dans le bassin, hors bassin ou hors MNT ; en service ou fermée.
4. Cliquez sur une station pour ouvrir sa fiche :
   - cours d'eau et position ;
   - surface publiée et surface drainée par le MNT au même point ;
   - période publiée.

## 2. Télécharger la chronique

1. Dans la fiche, réglez la période : par défaut, les 10 dernières années publiées ; 80 ans au plus.
2. Cliquez sur **« Télécharger »**. La chronique s'affiche avec :
   - les **lacunes**, laissées vides et jamais comblées ;
   - le nombre de jours, de valeurs publiées, reconstituées, calculées, provisoires ou brutes ;
   - la **provenance** : source, licence, unité d'origine, requêtes et traitements.
3. Exportez au besoin la chronique en **CSV** ou **JSON**. La provenance est dans l'en-tête ou dans le document.

La série est conservée dans le navigateur (IndexedDB). Sans réseau, HydroR affiche les séries déjà téléchargées et l'indique.

## 3. Placer l'exutoire à la station

Le bouton **« Placer l'exutoire à cette station »** recalcule le bassin à la cellule du MNT la plus proche de la station.

- Si la surface publiée est connue, l'exutoire est recalé dans un rayon de 3 cellules. La cellule retenue est celle dont la surface drainée est la plus proche de la surface publiée.
  - Ce recalage évite de basculer sur un affluent voisin.
  - En revanche, l'écart de surface **n'est plus une vérification indépendante**. La fiche le dit.
- Sinon, l'exutoire va sur la cellule la plus drainante du voisinage.

La station à l'exutoire sert ensuite à l'écran **Modèle pluie–débit (GR4J)** pour comparer simulation et observation
(voir COMPARAISON.md). Elle n'est **pas** utilisée par l'estimation de crue par la méthode rationnelle.

## 4. Erreurs possibles

| Message | Cause | Que faire |
|---|---|---|
| « … limite le nombre de requêtes (HTTP 429) » | Quota anonyme de l'API, observé avec l'USGS | Attendre puis réessayer ; HydroR ne relance pas automatiquement |
| « Pas de connexion réseau… » | Hors ligne | Seules les séries en cache restent disponibles |
| « Service … injoignable » | Réseau, pare-feu ou service arrêté | Réessayer plus tard |
| « Indisponible pour ce MNT » | CRS du MNT non reconnu pour situer les stations | Reprojeter le MNT dans un CRS pris en charge (voir IMPORT_MNT.md) |

## 5. Limites

- Débits **moyens journaliers** seulement : pas de débits instantanés, de hauteurs ni de temps réel.
- Le statut de validation est celui du producteur au moment du téléchargement ; une valeur provisoire peut changer.
- USGS : l'unité de `drainage_area` est supposée en mi². HydroR n'utilise que l'OGC API ; le service historique WaterServices doit être arrêté le 22/02/2027.
- Détails, requêtes et contrôles : `reports/v5/SOURCES_DONNEES_HYDROLOGIQUES.md`.
