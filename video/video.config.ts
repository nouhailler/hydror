// Configuration video-studio pour HydroR (HydroSphere).
//
// video-studio est un outil de la machine (installé globalement), pas une dépendance de
// l'application : l'import '@nouhailler/video-studio' est résolu par sa CLI. Ce dossier est
// exclu de `npm run lint` (tsconfig.json).
//
// - Build : le build de production habituel (`npm run build`, Vite) produit dist/ ;
//   la présentation est à la racine, l'application dans dist/app/.
// - Pilote runtime : cibles `data-demo-id` posées dans src/ (attributs seuls, sans logique).
// - Réseau hors ligne : le parcours filmé n'utilise que les bassins de démonstration
//   synthétiques, calculés dans le navigateur ; aucune requête externe n'est nécessaire.
//   Toute requête externe éventuelle est bloquée et listée dans le rapport de capture.
import { defineVideoConfig } from '@nouhailler/video-studio'
import tutorielFr from './scenarios/tutoriel-fr'

export default defineVideoConfig({
  name: 'HydroR (HydroSphere)',
  app: { build: 'npm run build', staticDir: 'dist' },
  driver: { type: 'runtime', url: '/app/' },
  layout: 'desktop',
  scenarios: [tutorielFr],
  validation: {
    sourceDirs: ['src'],
    // Options du composant Segmented et sections du rapport : identifiant passé en prop `demoId`.
    patterns: [/demoId:\s*['`]([^'`]+)['`]/],
  },
  network: { mode: 'offline' },
  theme: {
    brand: 'HydroR',
    url: 'nouhailler.github.io/hydror',
    logo: '../public/app/icons/icon-512.png',
    starfield: false,
    colors: {
      accent: '#22d3ee',
      accentLight: '#67e8f9',
      accentDark: '#0e7490',
      accentSoft: 'rgba(34,211,238,.13)',
      accentLine: 'rgba(34,211,238,.32)',
      accentInk: '#031525',
    },
  },
  // Prononciation de la voix de synthèse (le texte affiché et les sous-titres restent écrits).
  pronunciations: {
    fr: [
      [/\bGR4J\b/g, 'G R quatre J'],
      [/\bHydroR\b/g, 'Hydro R'],
      [/\bCemaNeige\b/g, 'Cémaneige'],
      [/\bGeoTIFF\b/g, 'Géo tiff'],
      [/\bA4\b/g, 'A quatre'],
      [/\bPDF\b/g, 'P D F'],
      [/\bHAND\b/g, 'Hand'],
      [/\bCORINE\b/g, 'Corinne'],
      [/\bX1\b/g, 'X un'],
      [/\bX4\b/g, 'X quatre'],
    ],
  },
})
