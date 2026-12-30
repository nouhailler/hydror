# 💻 Installer HydroSphere sur son ordinateur

HydroSphere peut s'installer comme une application : une icône sur le bureau ou dans le menu des applications, une
fenêtre à part, sans barre d'adresse. Il ne s'agit pas d'un logiciel téléchargé : c'est l'application web publiée sur
https://nouhailler.github.io/hydror/app/, enregistrée par le navigateur pour fonctionner aussi sans réseau.

## Installer

| Navigateur | Comment |
|---|---|
| Chrome, Edge, Brave (Windows, macOS, Linux, ChromeOS) | Bouton **« Installer »** en bas de la barre latérale d'HydroSphere, ou icône d'installation à droite de la barre d'adresse |
| Chrome sur Android | Menu ⋮ → **« Ajouter à l'écran d'accueil »** ou **« Installer l'application »** |
| Safari sur iPhone et iPad | Bouton de partage → **« Sur l'écran d'accueil »** |
| Safari sur macOS (version 17 et suivantes) | Menu **Fichier → « Ajouter au Dock »** |
| Firefox | Pas d'installation sur ordinateur ; l'application reste utilisable dans un onglet, hors ligne compris |

Le bouton « Installer » n'apparaît que lorsque le navigateur propose l'installation (Chrome, Edge et navigateurs
dérivés), et disparaît une fois l'application installée.

Pour la désinstaller : dans la fenêtre d'HydroSphere, menu ⋮ → **« Désinstaller HydroSphere »** (Chrome, Edge), ou
comme toute application du système.

## Hors ligne

Après une première ouverture avec réseau, tout ce qu'il faut pour lancer l'application est gardé par le navigateur :
pages, scripts, styles, polices et icônes. Sans réseau, on peut ouvrir HydroSphere, importer et analyser un MNT,
lancer GR4J, consulter les débits déjà enregistrés et produire des rapports.

Il faut le réseau pour :

- chercher des stations et télécharger de nouveaux débits (Hub'Eau, USGS). Ces requêtes ne passent jamais par le cache
  de l'application : un débit affiché vient soit du producteur, soit du cache des débits, qui en indique la date ;
- recevoir une nouvelle version.

## Mises à jour

À chaque publication, la nouvelle version se télécharge en arrière-plan à l'ouverture suivante d'HydroSphere, et un
message l'annonce. Elle s'applique quand **toutes les fenêtres et tous les onglets** d'HydroSphere ont été fermés : une
page ouverte ne mélange jamais les fichiers de deux versions.

## Données

L'installation ne change rien aux données : bassins importés, débits en cache, scénarios et rapports restent dans le
stockage du navigateur (IndexedDB, localStorage), le même que dans un onglet. Désinstaller l'application ne supprime
pas forcément ces données ; pour les effacer, passer par les réglages du navigateur (données du site
`nouhailler.github.io`).

## Fonctionnement (pour les développeurs)

- `public/app/manifest.webmanifest` : nom, icônes (`public/app/icons/`), couleurs, affichage en fenêtre.
- `vite-plugins/pwa.ts` : à la fin de `npm run build`, écrit `dist/app/sw.js`, le service worker. Il contient la liste
  des fichiers à garder (page de l'application, scripts dont le Web Worker et les décodeurs GeoTIFF, styles, polices
  latines, manifeste, icônes) et un nom de cache calculé sur cette liste. La page de présentation n'est pas gardée.
- `src/lib/pwa.ts` : enregistre le service worker (build de production seulement : pas en `npm run dev`), affiche le
  bouton « Installer » et annonce les nouvelles versions.
- Le service worker ne répond qu'aux requêtes du site lui-même ; les requêtes vers Hub'Eau et l'USGS vont toujours au
  réseau.
