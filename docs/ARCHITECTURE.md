# Architecture de HydroR (V5)

HydroR est une application **local-first** : React 19, TypeScript strict, Vite 6 et Tailwind 4.
Tous les calculs sont faits dans le navigateur. Il n'y a ni serveur applicatif, ni compte, ni base distante. Les seuls
appels réseau sont facultatifs et vont aux API publiques Hub'Eau et USGS. L'application s'installe comme une application web (PWA) et reste utilisable hors ligne : le service worker garde
ses fichiers, IndexedDB garde les données (voir « Application installable » ci-dessous).

## Couches

```
src/
├── lib/                 Calcul pur (sans React), testé par Vitest
│   ├── hydro.ts         Terrain : comblement, D8, accumulation, réseau, Strahler, pentes, HAND (V4, généralisé en V5)
│   ├── flood.ts         Méthode rationnelle, hydrogramme, zones potentiellement inondables (V4)
│   ├── dem/             Import de MNT (V5.1) : lecture GeoTIFF, métadonnées, CRS, plan d'analyse, Worker, stockage
│   ├── obs/             Débits observés (V5.2) : connecteurs Hub'Eau et USGS, journalisation, cache
│   ├── models/          Pluie–débit (V5.3 à V5.6) : GR4J, Oudin, forçages, simulation, indicateurs, calage,
│   │                    sensibilité, scénarios ; module neige CemaNeige (cemaneige.ts, V6.4)
│   ├── export.ts        Exports (SVG, PNG, GeoJSON, CSV, JSON) avec provenance
│   ├── reportData.ts    Données des rapports A4, recalculées de façon déterministe
│   ├── render.ts        Rendus raster et courbes de niveau
│   └── pwa.ts           Application installable : service worker, bouton « Installer », nouvelle version
├── data/                Bassins de démonstration, catalogue de provenance, ENGINE_VERSION
├── state/               Contextes React : AppState (bassin, couches, rapports), ObsState (stations),
│                        ModelState (GR4J, comparaison, calage, sensibilité, scénarios)
├── components/          Interface (carte, panneaux, dialogues, cartes GR4J, rapports)
└── views/               Écrans : Carte, Relief, Sols, Crues, Modèle GR4J, Rapports
```

La règle suivie : la logique scientifique vit dans `lib/` sous forme de fonctions pures. L'état et l'interface l'appellent
sans la dupliquer. Chaque module V5 a été ajouté à côté de l'existant. Le moteur V4 a été généralisé, pas remplacé ; sa sortie
numérique sur les bassins de démonstration est identique à celle de la V4.

## Flux de données

1. **Bassin.**
   - Bassin de démonstration : le relief est généré (`hydro.ts`, `noise.ts`).
   - MNT importé : le GeoTIFF est lu dans un Web Worker (`dem/worker.ts`, bibliothèque `geotiff`), agrégé selon le plan
     (`dem/plan.ts`), puis analysé par le même moteur (`analyzeDem`).
2. **Stations.** `obs/hubeau.ts` et `obs/usgs.ts` interrogent les API. Les réponses sont converties en
   séries journalières en m³/s (`obs/daily.ts`) avec leur provenance, puis gardées en cache dans IndexedDB.
3. **Modèle.**
   - L'utilisateur fournit un CSV de pluie et d'ETP (ou de température) ; voir `models/forcing.ts`.
   - `models/simulation.ts` exécute GR4J (`models/gr4j.ts`) et contrôle le bilan hydrique.
     Si le module neige est actif (V6.4), `models/cemaneige.ts` transforme d'abord pluie et température en pluie + fonte,
     par bandes d'altitude découpées sur la courbe hypsométrique du bassin délimité (`ModelState.tsx`).
   - Si une station est placée à l'exutoire, `models/metrics.ts` compare la simulation à sa série observée.
4. **Analyses.**
   - Calage et test en deux périodes : `models/calibration.ts`.
   - Sensibilité un facteur à la fois : `models/sensitivity.ts`.
   - Scénarios nommés : `models/scenarios.ts`.

## Stockage local

| Support | Contenu |
|---|---|
| `localStorage` | Préférences, couches, bassin actif et rapports (V4) |
| IndexedDB `hydrosphere`, version 3 | `defs` (définitions des MNT importés), `grids` (altitudes analysées), `obs` (séries observées en cache), `models` (enregistrement `model\|<bassin>` : forçage, configuration GR4J et scénarios) |

Supprimer un MNT supprime aussi sa grille, son enregistrement de modèle (scénarios compris) et ses rapports.

## Application installable (PWA)

| Élément | Rôle |
|---|---|
| `public/app/manifest.webmanifest`, `public/app/icons/` | Nom, icônes (192 et 512 px, version « maskable »), affichage en fenêtre, portée `app/` |
| `vite-plugins/pwa.ts` | Plugin Vite sans dépendance : à la fin du build, écrit `dist/app/sw.js` avec la liste des fichiers de l'application et un nom de cache (`hydror-app-<empreinte>`) qui change avec elle |
| `dist/app/sw.js` | Garde les fichiers à l'installation ; sert la page et les fichiers depuis le cache ; laisse passer au réseau les requêtes vers d'autres sites (Hub'Eau, USGS) ; supprime les anciens caches à l'activation |
| `src/lib/pwa.ts` | Enregistre le service worker (production seulement), intercepte la proposition d'installation, annonce une nouvelle version |

Une nouvelle version n'est activée qu'après fermeture de toutes les fenêtres (pas de `skipWaiting`) : une page ouverte
garde des scripts cohérents avec son cache. Aucune donnée n'est mise dans le cache du service worker.

## Dépendances ajoutées en V5

Une seule : **`geotiff`** (licence MIT). Elle ne sert qu'à lire les fichiers GeoTIFF et n'est chargée que dans le Worker.
Les projections (Lambert conique, Mercator transverse, Albers), GR4J, les indicateurs et l'optimiseur sont écrits
dans le projet. Ce sont des formules courtes et documentées, pour lesquelles une bibliothèque n'apportait rien.

## Provenance

Chaque jeu de données porte un statut : `reelle`, `importee`, `calculee`, `hypothese`, `synthetique`,
`procedurale`, `indisponible` ou `non_verifiee`. Le catalogue de provenance est défini dans `data/provenance.ts`.

Les statuts sont repris :

- dans la carte « Sources et statut des données » ;
- dans les rapports ;
- dans tous les exports : en-têtes `#` des CSV, champs `statut`, `provenance` et `engineVersion` des JSON.

Pour les séries observées, la validation du producteur est conservée jour par jour : `validee`, `provisoire` ou `brute`.

## Ce qui n'est pas dans l'architecture

- Aucun backend et aucune clé d'API.
- Aucune bibliothèque géospatiale lourde (GDAL, proj4, OpenLayers).
- Aucune mosaïque de tuiles.
- Les calculs longs de modélisation, comme le calage, tournent sur le fil principal (voir AUDIT_PERFORMANCES).
