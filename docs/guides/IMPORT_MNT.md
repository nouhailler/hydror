# Guide — Importer un MNT

Ce guide explique comment importer un modèle numérique de terrain (GeoTIFF) et vérifier le bassin obtenu. Le fichier est lu et analysé
**dans le navigateur** : il n'est envoyé nulle part.

## 1. Préparer le fichier

- **Format.** GeoTIFF d'une seule bande d'altitudes, compressé ou non (aucune, LZW, Deflate, PackBits, LERC, ZSTD). Les compressions avec pertes (JPEG, WebP) sont signalées comme inadaptées : elles altèrent les altitudes.
- **Système de coordonnées.**
  - Projeté en mètres (ou en pieds), géographique en degrés (WGS 84) ou Web Mercator.
  - Les distances sont toujours calculées en mètres, jamais sur des degrés.
  - Sont **refusés** avec un message : CRS géocentrique, géoréférencement avec rotation, CRS déclaré géographique avec des coordonnées hors des bornes en degrés, unité angulaire autre que le degré.
  - CRS non déclaré : HydroR déduit le type et l'**annonce** ; vérifiez alors les surfaces.
  - Pour placer les stations hydrométriques sur un MNT projeté, son code EPSG doit être reconnu : Lambert-93 (2154, 9794), Lambert CC42 à CC50 (3942–3950), UTM WGS 84 (326xx, 327xx), UTM ETRS89 (25828–25838), UTM NAD83 (26901–26923), Albers CONUS (5070). Sinon l'analyse fonctionne, mais la recherche de stations est indisponible pour ce MNT.
- **Unités.** Les altitudes en pieds ou en pieds US sont converties en mètres. L'unité est lue dans le fichier, et peut aussi être imposée dans le dialogue.
- **NoData.** Les valeurs NoData déclarées, NaN et −32768 sont exclues des calculs.
- **Une seule tuile.** HydroR ne fait pas de mosaïque. Si le bassin s'étend sur plusieurs tuiles, assemblez-les d'abord, par exemple :

```bash
gdalbuildvrt mosaique.vrt tuile1.tif tuile2.tif
```

```bash
gdal_translate mosaique.vrt mosaique.tif
```

Sources ouvertes courantes : IGN RGE ALTI ou BD ALTI (France), Copernicus DEM GLO-30, USGS 3DEP. Copernicus est un
**modèle de surface** (DSM) : les forêts et les bâtiments y relèvent les altitudes.

## 2. Importer

1. Ouvrez le sélecteur de bassin, en haut de l'écran, puis choisissez **« Importer un MNT (GeoTIFF)… »**.
2. Déposez le fichier. Le dialogue affiche :
   - les dimensions, la compression et le système de coordonnées ;
   - les altitudes ;
   - les contrôles de plausibilité.
3. Si besoin, faites glisser la souris sur l'aperçu pour **découper** une zone.
4. Vérifiez la **grille d'analyse** et la **mémoire de calcul estimée**.
   - L'analyse est limitée à 1 048 576 cellules. Au-delà, les pixels sont agrégés par blocs (moyenne des pixels valides).
   - Le navigateur peut consommer 2 à 3 fois la mémoire de calcul affichée. Ce facteur repose sur une seule mesure (voir IMPORT_MNT.md).
5. Renseignez la **source** et la **licence** déclarées. Elles sont reprises dans la provenance et les exports.
6. Saisissez les **paramètres hydrologiques** : coefficient C, Montana a₁₀₀ et b, débit de base, Manning n, largeur du lit.
   - Ce sont des **hypothèses** : le MNT ne les fournit pas.
   - Ils ne servent qu'à l'estimation de crue par la méthode rationnelle.
7. Lancez l'import. L'analyse tourne dans un Web Worker et affiche sa progression. Mesures : environ 7,5 s pour 864 000 cellules dans Chromium, 3,1 s au rechargement.

## 3. Vérifier le bassin

- **Exutoire.**
  - Par défaut, l'exutoire est choisi automatiquement.
  - Pour le placer vous-même : fiche du MNT, **« Placer l'exutoire sur la carte »**, puis cliquez sur le réseau.
  - Pour une station hydrométrique, utilisez plutôt le guide STATIONS : l'exutoire est alors recalé selon la surface publiée.
- **Bassin tronqué.** Si le bassin touche le bord du MNT ou une zone NoData, l'interface et le rapport le signalent. La surface est alors sous-estimée.
- **Comparaison à une surface connue.** Si une station est placée à l'exutoire, sa fiche affiche la surface délimitée et la surface publiée.
  - Sur 6 bassins ardéchois, l'écart mesuré allait de −3,6 % à +4,5 % (IMPORT_MNT.md).
  - Avec un recalage par la surface, cet écart n'est plus une vérification indépendante.

## 4. Ce que l'import ne fait pas

- Aucune occupation du sol, aucun sol, aucune pluie : les paramètres de crue restent des hypothèses.
- Aucune correction du DSM (végétation, bâti, ponts).
- Le MNT est conservé dans ce navigateur (IndexedDB). Pour le **supprimer**, utilisez le sélecteur de bassin ; ses rapports et son modèle GR4J sont supprimés avec lui.
