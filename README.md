# HydroSphere — analyse de bassin versant

HydroSphere est un SIG hydrologique qui tourne entièrement dans le navigateur. Pour chaque bassin versant, il reconstruit un modèle numérique de terrain, en extrait le réseau hydrographique et calcule les indicateurs morphométriques. Il simule aussi l'occupation du sol et les crues, puis produit des rapports A4 imprimables.

Aucun serveur ni clé d'API n'est nécessaire : tous les calculs sont faits côté client.

## Démarrage

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # build de production dans dist/
npm run lint     # vérification TypeScript
```

## Fonctionnalités

| Écran | Contenu |
| --- | --- |
| **Carte** | Carte interactive (déplacement, zoom à la molette ou au pincement), vue 3D du relief, couches (relief ombré, pentes, accumulation, occupation du sol, courbes de niveau, réseau de Strahler, directions D8, zonages, emprise de crue, stations), outils de mesure et d'identification, exports PNG/SVG/GeoJSON/CSV. Un panneau donne la synthèse, le réseau (seuil de genèse réglable) et les stations en temps réel. |
| **Relief** | Courbe hypsométrique et intégrale HI, histogramme altimétrique, réglette de seuil d'altitude, indices de Gravelius, rectangle équivalent, indice de pente globale. |
| **Sols** | Inventaire CORINE Land Cover, coefficient de ruissellement composite, simulateur d'urbanisation spatialisé et son effet sur le débit de pointe. |
| **Crues** | Pluie de projet de Montana (T10/T30/T100), méthode rationnelle avec abattement spatial, hydrogramme animé, emprise inondée (HAND + Manning-Strickler) et enjeux exposés. |
| **Rapports** | Générateur de rapport A4 (portrait ou paysage) avec choix des chapitres, aperçu, impression ou PDF, export de la carte (PNG/SVG) et des données (JSON). Les rapports sont conservés dans le navigateur. |

Raccourci : <kbd>Ctrl</kbd>+<kbd>K</kbd> ouvre la palette de commandes (navigation, couches, stations, exports, changement de bassin).

## Moteur hydrologique (`src/lib`)

- `hydro.ts` : MNT procédural (bruit fBm et ridged) sur une grille de 144 × 144. Comblement des dépressions (Priority-Flood + ε), directions D8, incision itérative des talwegs, accumulation de flux et délimitation du bassin depuis l'exutoire. Calcule aussi les ordres de Strahler, les polylignes du réseau, la densité de drainage, le rapport de confluence, les pentes (Horn), la HAND, l'hypsométrie, le temps de concentration (Giandotti) et l'occupation du sol.
- `flood.ts` : intensité de Montana, coefficient d'abattement, débit de pointe rationnel, hydrogramme synthétique (loi gamma), hauteur normale de Manning et emprise inondée.
- `render.ts` : rendus raster (teinte hypsométrique, ombrage, pentes, accumulation, occupation du sol, hauteurs d'eau) et courbes de niveau (d3-contour).
- `export.ts` : exports SVG, PNG à la résolution choisie, GeoJSON et CSV.

Les trois bassins fournis (`src/data/basins.ts`) sont générés à partir de paramètres réalistes : superficie, altitudes, forme, climat et occupation du sol. Les résultats servent à la démonstration et à l'aide à la décision préliminaire. Ils ne remplacent pas une étude hydraulique réglementaire.

## Stack

React 19, TypeScript, Vite 6, Tailwind CSS 4, Motion, lucide-react, d3-contour, polices Inter, Space Grotesk et JetBrains Mono (auto-hébergées).
