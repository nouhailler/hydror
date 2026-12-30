/**
 * Application installable (PWA) : génération du service worker de l'application
 * à la fin du build, sans dépendance supplémentaire.
 *
 * Le service worker (dist/app/sw.js) met en cache, à son installation, tout ce
 * qu'il faut pour lancer l'application sans réseau : sa page, ses scripts (y
 * compris le Web Worker d'import de MNT et les décodeurs GeoTIFF chargés à la
 * demande), sa feuille de style, les polices latines, le manifeste et les
 * icônes. La page de présentation n'est pas mise en cache.
 *
 * Les noms de fichiers du build contiennent une empreinte de leur contenu : la
 * liste des fichiers suffit à dater une version. Le nom du cache en dépend, ce
 * qui rend chaque publication distincte de la précédente.
 */
import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

/** Dossier de l'application dans le site publié (le service worker y est écrit). */
export const APP_DIR = 'app';
export const CACHE_PREFIX = 'hydror-app-';

/**
 * Fichiers du site (chemins relatifs à la racine de dist/, séparateur « / »)
 * à mettre en cache pour l'application.
 */
export function precacheList(files: string[]): string[] {
  const keep = files.filter((f) => {
    if (f === `${APP_DIR}/index.html` || f === `${APP_DIR}/manifest.webmanifest`) return true;
    if (f.startsWith(`${APP_DIR}/icons/`)) return true;
    if (!f.startsWith('assets/')) return false;
    const name = f.slice('assets/'.length);
    // Page de présentation : sa feuille de style et ses captures ne servent pas à l'application
    if (name.startsWith('presentation-') || name.endsWith('.jpg')) return false;
    if (name.endsWith('.js') || name.endsWith('.wasm')) return true;
    if (name.endsWith('.css')) return true;
    // Polices : jeux latins seulement (ceux que les textes français demandent)
    if (name.endsWith('.woff2')) return /-latin(-ext)?-/.test(name);
    return false;
  });
  return [...new Set(keep)].sort();
}

/** Empreinte de version : dépend uniquement de la liste (les noms portent déjà l'empreinte du contenu). */
export function versionOf(files: string[]): string {
  return createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
}

/**
 * Source du service worker. Les chemins sont relatifs à son emplacement
 * (dist/app/sw.js), ce qui le rend indépendant du sous-dossier de publication.
 */
export function serviceWorkerSource(files: string[]): string {
  const version = versionOf(files);
  const urls = files.map((f) => (f === `${APP_DIR}/index.html` ? './' : f.startsWith(`${APP_DIR}/`) ? `./${f.slice(APP_DIR.length + 1)}` : `../${f}`));
  return `/* Service worker d'HydroR, généré par vite-plugins/pwa.ts : ne pas modifier. */
const CACHE = ${JSON.stringify(CACHE_PREFIX + version)};
const PRECACHE = ${JSON.stringify(urls, null, 1)};
const APP_PAGE = new URL('./', self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith(${JSON.stringify(CACHE_PREFIX)}) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Débits observés (Hub'Eau, USGS) et autres sites : toujours le réseau, jamais le cache
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Page de l'application : celle de cette version, cohérente avec ses scripts en cache
    event.respondWith(caches.match(APP_PAGE, { cacheName: CACHE }).then((hit) => hit || fetch(request)));
    return;
  }
  event.respondWith(caches.match(request, { cacheName: CACHE }).then((hit) => hit || fetch(request)));
});
`;
}

function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(root, p).split(sep).join('/'));
    }
  };
  walk(root);
  return out;
}

/** Écrit dist/app/sw.js une fois tous les fichiers du build écrits (Web Worker compris). */
export function pwaPlugin(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'hydror-pwa',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    closeBundle() {
      const outDir = config.build.outDir;
      const files = precacheList(listFiles(outDir));
      if (!files.includes(`${APP_DIR}/index.html`)) throw new Error('PWA : page de l’application introuvable dans le build');
      writeFileSync(join(outDir, APP_DIR, 'sw.js'), serviceWorkerSource(files));
      config.logger.info(`PWA : ${APP_DIR}/sw.js, ${files.length} fichiers mis en cache (version ${versionOf(files)})`);
    },
  };
}
