import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {pwaPlugin} from './vite-plugins/pwa';

export default defineConfig(() => {
  return {
    // Chemins relatifs : le même build fonctionne à la racine d'un domaine comme dans un
    // sous-dossier (https://nouhailler.github.io/hydror/ sur GitHub Pages)
    base: './',
    // pwaPlugin : service worker de l'application (app/sw.js), généré à la fin du build
    plugins: [react(), tailwindcss(), pwaPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // Worker d'import de MNT : format ES (geotiff charge ses décodeurs par import dynamique)
    worker: {
      format: 'es' as const,
    },
    build: {
      rollupOptions: {
        // Deux pages : la présentation (index.html, racine du site) et l'application (app/)
        input: {
          presentation: path.resolve(__dirname, 'index.html'),
          app: path.resolve(__dirname, 'app/index.html'),
        },
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
            ui: ['motion', 'lucide-react', 'd3-contour'],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
