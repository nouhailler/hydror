# Audit des rapports et exports

## 1. Rapport A4 (`ReportDocument.tsx`)

| Exigence du cahier V4 | Présente | Où |
|---|---|---|
| Bassin, géographie, données d’entrée | ✅ | En-tête « Données de démonstration », « Bassin synthétique · graine N » ; section 01 ; section 07 (catalogue des jeux de données) |
| Sources et date de génération | ✅ | En-tête (date) ; section 07 (source, statut, résolution et unité de chaque jeu) |
| Paramètres, méthodes, résultats | ✅ | Sections 01 à 06 ; tableau des paramètres de calcul (seuil, T, Montana, rapport des T, C, débit de base, n, B, maille) |
| Graphiques, cartes, unités | ✅ | Carte avec légende et unités ; courbe hypsométrique ; hydrogramme (m³/s, h) |
| Limites et hypothèses | ✅ | Avertissement en tête ; paragraphe « méthodes » de la section crue ; liste de 7 limites dans la section 07 |
| Statut réel ou simulé | ✅ | Avertissement ; sections « (procédurale) », « (fictifs) », « Stations (fictives) et télémétrie simulée » ; badges de statut |
| Version du moteur | ✅ (nouveau) | Pied de page : « moteur v{version du rapport} (actuel v4.0.0) » |

**Recalcul.** Un rapport sauvegardé ne stocke que ses paramètres (bassin, seuil, T, configuration). Il est **recalculé** à l’ouverture avec le moteur courant. Les rapports créés avant la V4 affichent donc les résultats V4, avec la mention « moteur v< 4.0 ». Ce comportement est documenté ; il n’a pas été modifié.

## 2. Exports

| Export | Fichier | Contenu vérifié | Valeur fictive présentée comme réelle ? |
|---|---|---|---|
| GeoJSON (carte) | `hydrosphere-{id}-demo.geojson` | FeatureCollection RFC 7946 : bassin, cours d’eau (ordre de Strahler), stations ; `metadata` (application, version du moteur, `statut_donnees: synthetique`, avertissement) ; propriétés `statut` | **Corrigé.** Avant, les coordonnées plaçaient le bassin dans l’Idaho. Elles sont maintenant ancrées sur (0° N, 0° E), avec un avertissement |
| CSV télémétrie | `hydrosphere-{id}-telemetrie-simulee.csv` | BOM UTF-8, séparateur `;`, colonnes `station_id;station;horodatage_utc;debit_m3s;hauteur_m;nature`, `nature = simulee` | Non |
| CSV morphométrie | `hydrosphere-{id}-morphometrie.csv` | Paramètre, valeur, unité, colonne `origine` (« parametre impose » pour la surface) | Non |
| PNG / SVG de la carte (rapport et carte) | `hydrosphere-{id}-{rapport}-carte.png/svg` | Image de la carte du rapport | Non (légende incluse) |
| JSON du rapport | `hydrosphere-{id}-{rapport}.json` | `dataStatus.datasets` ; `basin.georeferenced: false` ; paramètres ; morphométrie (`areaIsInputParameter`) ; crue (méthode, `rationalMethodOutOfDomain`, pointe de ruissellement, pointe totale, base, tp, volume, intensité, hauteur de pluie, ARF, zone potentiellement inondable) ; stations `nature: simulee` | Non |
| Impression / PDF | Navigateur | 6 pages A4 | Non |

Les noms de fichiers du rapport commençaient par « # » (code du bassin), un caractère gênant dans les URL et certains systèmes. Ils commencent maintenant par `hydrosphere-{id}`.

## 3. Constructeurs purs et tests

Les fonctions `buildGeoJson`, `buildTelemetryCsv`, `buildMorphometryCsv` et `buildReportJson` sont séparées du téléchargement. Elles sont testées dans `data.test.ts` :

- structure GeoJSON ;
- coordonnées proches de l’ancrage fictif ;
- statuts ;
- en-tête et nombre de lignes du CSV ;
- mention `simulee` ;
- `origine` ;
- `georeferenced` ;
- `rationalMethodOutOfDomain`.

Les parcours J2, J3, J6, J9 et J10 vérifient le téléchargement réel depuis l’interface.

## 4. Limites

- Les cellules CSV ne sont pas protégées contre l’injection de formules (`=`, `+`, `-`, `@` en tête). Toutes les valeurs sont internes (noms de bassins et de stations définis dans le code), donc le risque est nul aujourd’hui. Il faudra le traiter si un import de données utilisateur est ajouté (V5).
- Aucun export raster (GeoTIFF) ni géoréférencé réel : c’est cohérent avec des données non géoréférencées.
