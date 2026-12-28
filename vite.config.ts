import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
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
        // Deux pages : l'application (index.html) et la page de présentation (presentation/)
        input: {
          main: path.resolve(__dirname, 'index.html'),
          presentation: path.resolve(__dirname, 'presentation/index.html'),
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
