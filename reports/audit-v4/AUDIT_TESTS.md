# Qualité logicielle et tests

Toutes les commandes ci-dessous ont été **réellement exécutées** le 20 décembre 2026, dans le conteneur de développement (Node 22, Linux).

## 1. Outillage

- Avant la V4, il n’y avait aucun test automatisé. `npm run lint` se limitait à `tsc --noEmit`, et il n’y a pas d’ESLint.
- Ajout en V4 :
  - **Vitest 5** (dépendance de développement gratuite, sans compte ni service ; d’abord installé en version 3, puis passé en version 5, car `npm audit` signalait des vulnérabilités dans ses dépendances `tinypool` et `@vitest/mocker`) ;
  - `vitest.config.ts` (environnement node) ;
  - script `npm test` = `TZ=UTC vitest run`.
- Le fuseau UTC est fixé parce que la télémétrie simulée suit l’heure locale.

## 2. Résultats

| Commande | Résultat |
|---|---|
| `npm install` / `npm audit` | OK ; **0 vulnérabilité** après le passage à Vitest 5 |
| `npx tsc --noEmit` (= `npm run lint`) | OK, 0 erreur |
| `npm test` | **4 fichiers, 77 tests, 77 réussis** |
| `npm run build` | OK (bundle JS principal ≈ 430 kB, 136 kB gzip) |
| Parcours Playwright (build de production, `vite preview`) | **21 contrôles, 21 réussis**, 0 erreur console |

ESLint n’est pas configuré dans le projet. Il n’a pas été ajouté, pour ne pas modifier les conventions existantes : la vérification statique se limite donc à TypeScript en mode strict.

## 3. Contenu des tests (ils vérifient des valeurs attendues, pas l’absence d’erreur)

| Fichier | Tests | Ce qui est vérifié |
|---|---|---|
| `hydro.test.ts` | 35 | Priority-Flood (cuvette relevée au seuil exact, MNT jamais creusé, descente stricte, pas de boucle) ; D8 sur plan incliné ; conservation de l’accumulation ; Strahler sur réseau construit à la main (ordres, comptages, Rb = 3, longueurs, densité) ; pour chacun des 3 bassins : reproductibilité, finitude, plages d’altitude, conservation de la masse, descente stricte, surface = paramètre, bornes de Kc et HI, recalcul exact de Giandotti et de C, monotonie du réseau en seuil |
| `flood.test.ts` | 17 | Montana (valeur de référence, plancher, monotonies) ; ARF (bornes, valeur 0,646, monotonies) ; rationnelle (27,78 m³/s, C = 0, C < 0, monotonies, hors domaine) ; hydrogramme (K(1) = e, pointe = base + ruissellement à tp, volume conservé à 1 % près par intégration numérique, Q ≥ base) ; Manning (référence, inverse, entrées invalides) ; HAND (0 au débit de base, monotonie, hauteurs ≥ 0, ordre de grandeur) |
| `scenarios.test.ts` | 9 | Petit et grand bassin, relief plat et raide, pluie nulle, faible et intense, sol imperméable et perméable, retour au débit de base, reproductibilité |
| `data.test.ts` | 16 | Absence d’identifiants réels ; zonages fictifs ; catalogue de provenance (aucun « réel ») ; repère local ; télémétrie (déterminisme, bornes, pas de 15 min, rattrapage) ; GeoJSON, CSV et JSON du rapport ; validation de la persistance |

## 4. Parcours utilisateur (Playwright, Chromium)

| # | Parcours | Résultat |
|---|---|---|
| J1 | Chargement : Démo A, « Bassin synthétique », « stations simulées », carte « Sources et statut » | ✅ |
| J2 | Export GeoJSON depuis la carte (66 entités, `statut_donnees = synthetique`) | ✅ |
| J3 | Export CSV télémétrie (289 lignes, toutes `simulee`) | ✅ |
| J4 | Écrans Hypsométrie, Occupation du sol, Estimation de crue | ✅ |
| J5 | Crue : pas de « Vigilance » officielle ; débit de base mentionné | ✅ |
| J6 | Export CSV morphométrie (`parametre impose`) | ✅ |
| J7 | Changement de bassin (Démo B) | ✅ |
| J8 | Génération d’un rapport (section 07, mention démonstration) | ✅ |
| J9 | Export JSON du rapport (`georeferenced: false`, hors domaine) | ✅ |
| J10 | Export PNG et SVG de la carte du rapport | ✅ |
| J11 | Rechargement : bassin et rapport conservés | ✅ |
| J12 | Stockage local corrompu : démarrage sans plantage | ✅ |
| J13 | Mobile 390 px : pas de débordement horizontal | ✅ |
| — | Aucune erreur console ni exception de page sur l’ensemble | ✅ |

Le script de parcours a été exécuté hors du dépôt (répertoire temporaire). Il n’est pas versionné. Seuls les tests Vitest font partie du projet.

## 5. Non couverts

- Vue 3D, animation de crue, outils de mesure et d’identification, palette de commandes.
- Rendus raster (`render.ts`) : aucun test pixel ; vérification visuelle seulement.
- Composants React : aucun test de composant.
- Accessibilité (contrastes, clavier, lecteur d’écran).
- Performance : `buildTerrain` prend 75 à 150 ms sur le fil principal, mesuré par script, sans régression observée.
