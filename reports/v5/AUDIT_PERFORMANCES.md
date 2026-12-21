# HydroR V5 — Audit des performances

Date : 21 décembre 2026. Toutes les valeurs ont été **mesurées** dans le conteneur de développement (Node 22.23, Linux).
Pour le navigateur : Chromium headless, sur la version de production servie par `vite preview`. Aucune mesure n'a été faite sur un poste
utilisateur réel ni sur mobile : les durées réelles dépendent du matériel.

## 1. Analyse de terrain (V5.1)

Commande : `npx tsx --expose-gc scripts/validation/perf-analyse.mts 256 512 1024`. MNT synthétique fractal, analyse
complète (`analyzeDem`) puis réseau.

| Grille | Cellules | Analyse | Réseau | Δ RSS |
|---|---|---|---|---|
| 256 × 256 | 65 536 | 122 ms | 6 ms | 4 Mo |
| 512 × 512 | 262 144 | 335 ms | 23 ms | 33 Mo |
| 1024 × 1024 (plafond) | 1 048 576 | 1 504 ms | 52 ms | 65 Mo |
| 2048 × 512, 40 % de NoData | 1 048 576 | 828 ms | — | contact de bord signalé (293 cellules) |

Le modèle de terrain conservé occupe 42 octets par cellule. Ces chiffres sont cohérents avec ceux de l'étape B (1,4 s pour 1 M de
cellules ; IMPORT_MNT.md § 6).

**Dans le navigateur** (étape B, IMPORT_MNT.md § 6, tuile Copernicus réelle de 864 000 cellules) :

| Opération | Durée |
|---|---|
| Inspection et aperçu | 2,9 s |
| Import et analyse (dans le Worker, interface réactive) | 7,5 s |
| Rechargement depuis IndexedDB | 3,1 s |
| Mémoire du navigateur pendant l'import | +330 Mo environ (une seule mesure) |

## 2. Modélisation (V5.3 à V5.6)

Commande : `npx tsx scripts/validation/perf-modeles.mts`. Forçage synthétique, médiane de 5 exécutions (3 pour la lecture CSV,
la sensibilité et les scénarios ; 1 pour le calage), après une exécution d'échauffement.

| Opération | 10 ans (3 653 j) | 50 ans (18 263 j) | 100 ans (36 525 j) |
|---|---|---|---|
| Lecture d'un CSV de forçage | 13 ms | 68 ms | 138 ms |
| Simulation GR4J (avec contrôle du bilan) | 2,2 ms | 7,3 ms | 15 ms |
| Appariement et indicateurs | 1,1 ms | 2,9 ms | 6,5 ms |
| Empreinte du forçage (scénarios) | 1,3 ms | 4,8 ms | 10 ms |
| Sensibilité (15 simulations) | 32 ms | 161 ms | non mesuré |
| Comparaison de 4 scénarios | 8,7 ms | 52 ms | 111 ms |
| **Calage (KGE)** | **827 ms** (731 simulations) | **4 979 ms** (858 simulations) | non mesuré |

**Dans le navigateur** (parcours `compare.cjs`, bassin réel de la Flume, 2002–2023) : le calage sur la première moitié
(11 ans) a demandé 633 simulations en 0,8 s.

### Constat

- La simulation, les indicateurs, la sensibilité et les scénarios restent sous 0,2 s jusqu'à 100 ans de données. Ils tournent sur le fil principal sans gêne perceptible.
- **Le calage tourne sur le fil principal.** Pour 10 ans de calage, l'interface est figée environ 0,8 s, ce qui reste acceptable. Pour 50 ans de calage (période totale de 100 ans), elle l'est environ **5 s** sur cette machine, et davantage sur un poste lent.
  - L'interface affiche « Calage en cours… » avant le calcul, mais ne peut pas être interrompue.
  - Ce point est **non corrigé** en V5 et reporté en V6 : calage dans un Worker (ROADMAP_V6).

## 3. Taille du build de production

`npm run build` (Vite 6) :

| Fichier | Taille | gzip |
|---|---|---|
| `index-*.js` (application) | 605 kB | 195 kB |
| `ui-*.js` (Motion, lucide-react, d3-contour) | 146 kB | 45 kB |
| `index-*.css` | 95 kB | 18 kB |
| `worker-*.js` (lecture GeoTIFF) et décodeurs à la demande (`lerc`, `zstd`, `pako`, `jpeg`…) | 66 kB + 0,1 à 97 kB | chargés seulement à l'import d'un MNT |

- En V4, le bundle principal faisait environ 430 kB (136 kB gzip). La V5 ajoute environ 175 kB (59 kB gzip) : écrans GR4J, stations, import, modules de calcul.
- Vite avertit d'un fichier de plus de 500 kB. Le découpage par écran (import dynamique) n'a pas été fait : le gain serait modeste, et l'application doit fonctionner hors ligne une fois chargée. C'est une piste V6.

## 4. Réseau et volume de données

| Cas | Mesure |
|---|---|
| Chronique Hub'Eau de 22 ans (Flume, 2002–2023, 8 035 jours) | Téléchargée et affichée dans le parcours `compare.cjs`. Pagination par curseur, au plus 20 000 lignes par page |
| Garde-fous des connecteurs | 50 pages et 200 000 lignes au plus par série ; période de 80 ans au plus (SOURCES_DONNEES_HYDROLOGIQUES.md) |
| Hors ligne | Les séries en cache restent disponibles ; message explicite (parcours `stations.cjs`) |
| Quota USGS (HTTP 429) | Affiché sans relance automatique ; observé pendant l'étape C, puis rétabli |

## 5. Limites de cet audit

- Une seule machine, sans profilage de la mémoire du navigateur pour les modules de modélisation.
- Aucun test sur un appareil mobile réel.
- Aucune mesure du rendu de la carte avec de nombreuses stations (au plus quelques dizaines par emprise dans les cas testés).
