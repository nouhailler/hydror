# HydroSphere — analyse de bassin versant

HydroSphere est un SIG hydrologique **de démonstration** qui tourne entièrement dans le navigateur. Pour chaque bassin, il génère un modèle numérique de terrain procédural, en extrait le réseau hydrographique et calcule les indicateurs morphométriques. Il estime aussi le ruissellement et les zones potentiellement inondables, puis produit des rapports A4 imprimables.

> **Statut des données.** Les trois bassins fournis (Démo A, B et C) sont **entièrement synthétiques**. Le relief, l'occupation du sol, les zonages, les enjeux, la pluie de projet et la télémétrie des stations sont générés ; aucun ne correspond à un lieu, une station ou une mesure réels. Les résultats sont des ordres de grandeur pédagogiques. Ils ne peuvent fonder aucune décision et ne remplacent pas une étude hydraulique. Voir [`reports/audit-v4/`](reports/audit-v4/AUDIT_GLOBAL.md).

Aucun serveur ni clé d'API n'est nécessaire : tous les calculs sont faits côté client.

## Démarrage

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # build de production dans dist/
npm run lint     # vérification TypeScript
npm test         # tests automatisés (Vitest, 77 tests)
```

## Fonctionnalités

| Écran | Contenu |
| --- | --- |
| **Carte** | Carte interactive (déplacement, zoom à la molette ou au pincement), vue 3D du relief, couches (relief ombré, pentes, accumulation, occupation du sol, courbes de niveau, réseau de Strahler, directions D8, zonages fictifs, zone potentiellement inondable, stations simulées), outils de mesure et d'identification en repère local (km), exports PNG/SVG/GeoJSON/CSV. Un panneau donne la synthèse, le réseau (seuil de genèse réglable), les stations simulées et le statut de chaque jeu de données. |
| **Relief** | Courbe hypsométrique et intégrale HI, histogramme altimétrique, réglette de seuil d'altitude, indice de Gravelius, rectangle équivalent, indice de pente globale. |
| **Sols** | Occupation du sol procédurale (classes inspirées de CORINE), coefficient de ruissellement composite, simulateur d'urbanisation spatialisé et son effet sur la pointe de ruissellement. |
| **Crues** | Pluie de projet de Montana (T10/T30/T100), méthode rationnelle avec abattement spatial (signalée hors domaine au-delà de 10 km²), hydrogramme animé (débit de base + ruissellement, volume conservé), zones potentiellement inondables (HAND + Manning-Strickler) et enjeux fictifs exposés. |
| **Rapports** | Générateur de rapport A4 (portrait ou paysage) avec choix des chapitres, aperçu, impression ou PDF, export de la carte (PNG/SVG) et des données (JSON). Chaque rapport contient une section « Données d'entrée, paramètres et limites » et indique la version du moteur. Les rapports sont conservés dans le navigateur. |

Raccourci : <kbd>Ctrl</kbd>+<kbd>K</kbd> ouvre la palette de commandes (navigation, couches, stations, exports, changement de bassin).

## Moteur hydrologique (`src/lib`)

- `hydro.ts` : MNT procédural (bruit fBm et ridged) sur une grille de 144 × 144. Comblement des dépressions (Priority-Flood + ε), directions D8, incision itérative des talwegs, accumulation de flux et délimitation du bassin depuis l'exutoire. Calcule aussi les ordres de Strahler, les polylignes du réseau, la densité de drainage, le rapport de confluence, les pentes (Horn), la HAND, l'hypsométrie, le temps de concentration (Giandotti) et l'occupation du sol.
- `flood.ts` : intensité de Montana, coefficient d'abattement, débit de pointe rationnel, hydrogramme synthétique (loi gamma, tp = tc / K(m) pour conserver le volume), hauteur normale de Manning et estimation des zones potentiellement inondables (HAND). Ce n'est pas une simulation hydraulique.
- `reportData.ts` : calcul partagé des résultats d'un rapport et export JSON (statuts, méthodes, unités).
- `render.ts` : rendus raster (teinte hypsométrique, ombrage, pentes, accumulation, occupation du sol, hauteurs d'eau) et courbes de niveau (d3-contour).
- `export.ts` : exports SVG, PNG à la résolution choisie, GeoJSON (ancrage fictif 0° N, 0° E, métadonnées de statut) et CSV (colonne `nature` pour la télémétrie simulée).
- `src/data/provenance.ts` : catalogue des jeux de données (statut, source, résolution, unité, repère, transformations) et version du moteur.
- `src/state/telemetry.ts` : télémétrie simulée, déterministe par horodatage.

Les trois bassins fournis (`src/data/basins.ts`) sont générés à partir de paramètres de démonstration : superficie imposée, altitudes, forme, coefficients de pluie et occupation du sol. La superficie est un paramètre d'entrée ; la maille (380 à 450 m) en est déduite.

## Limites principales

- Méthode rationnelle appliquée à des bassins d'environ 1 000 km², bien au-delà de son domaine usuel (≤ 10 km²) : ordre de grandeur seulement.
- Zones inondables estimées par HAND et Manning, en régime permanent : pas de laminage ni d'ouvrages. Fortement surestimées en terrain plat.
- Coefficients de Montana illustratifs ; aucune pédologie ; aucune donnée observée ; aucun import de MNT.
- Rapports recalculés à l'ouverture avec le moteur courant (version indiquée en pied de page).

## Audit V4

Le dossier [`reports/audit-v4/`](reports/audit-v4/) contient l'audit fonctionnel, géographique, scientifique, de la télémétrie, de l'interface, des exports et des tests. Il contient aussi la liste des corrections, l'évaluation des évolutions V5 et le bilan final.

## Stack

React 19, TypeScript, Vite 6, Tailwind CSS 4, Motion, lucide-react, d3-contour, polices Inter, Space Grotesk et JetBrains Mono (auto-hébergées). Tests : Vitest.
