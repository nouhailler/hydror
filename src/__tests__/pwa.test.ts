/**
 * Tests de l'application installable (PWA) : choix des fichiers mis en cache
 * et service worker généré par vite-plugins/pwa.ts à la fin du build.
 */
import { describe, expect, it } from 'vitest';
import { CACHE_PREFIX, precacheList, serviceWorkerSource, versionOf } from '../../vite-plugins/pwa';

// Arborescence type d'un build (dist/), noms tirés d'un build réel
const BUILD = [
  'index.html',
  'app/index.html',
  'app/sw.js',
  'app/manifest.webmanifest',
  'app/icons/icon-192.png',
  'app/icons/maskable-512.png',
  'assets/app-D9_sjMOJ.js',
  'assets/app-DLPlQSNa.css',
  'assets/presentation-BZ7n84qO.css',
  'assets/carte-02GVJnj7.jpg',
  'assets/worker-C1FhWCBv.js',
  'assets/lerc-CJBmb5iJ.js',
  'assets/inter-latin-wght-normal-Dx4kXJAl.woff2',
  'assets/inter-latin-ext-wght-normal-D1UEuuI2.woff2',
  'assets/inter-cyrillic-wght-normal-DqGufNeO.woff2',
  'assets/inter-greek-wght-normal-CkhJZR-_.woff2',
];

describe('application installable : liste des fichiers mis en cache', () => {
  const list = precacheList(BUILD);

  it("garde la page, le manifeste, les icônes, les scripts (Web Worker et décodeurs compris) et la feuille de style de l'application", () => {
    for (const f of [
      'app/index.html',
      'app/manifest.webmanifest',
      'app/icons/icon-192.png',
      'app/icons/maskable-512.png',
      'assets/app-D9_sjMOJ.js',
      'assets/worker-C1FhWCBv.js',
      'assets/lerc-CJBmb5iJ.js',
      'assets/app-DLPlQSNa.css',
    ])
      expect(list).toContain(f);
  });

  it('laisse de côté la page de présentation, ses captures, le service worker lui-même et les polices non latines', () => {
    for (const f of [
      'index.html',
      'app/sw.js',
      'assets/presentation-BZ7n84qO.css',
      'assets/carte-02GVJnj7.jpg',
      'assets/inter-cyrillic-wght-normal-DqGufNeO.woff2',
      'assets/inter-greek-wght-normal-CkhJZR-_.woff2',
    ])
      expect(list).not.toContain(f);
    expect(list).toContain('assets/inter-latin-wght-normal-Dx4kXJAl.woff2');
    expect(list).toContain('assets/inter-latin-ext-wght-normal-D1UEuuI2.woff2');
  });

  it("ne dépend pas de l'ordre de lecture du disque", () => {
    expect(precacheList([...BUILD].reverse())).toEqual(list);
  });
});

describe('application installable : service worker généré', () => {
  const list = precacheList(BUILD);
  const src = serviceWorkerSource(list);

  it('écrit des chemins relatifs à app/sw.js, indépendants du sous-dossier de publication', () => {
    const precache = JSON.parse(src.match(/const PRECACHE = (\[[\s\S]*?\]);/)![1]) as string[];
    expect(precache).toContain('./');
    expect(precache).toContain('./manifest.webmanifest');
    expect(precache).toContain('./icons/icon-192.png');
    expect(precache).toContain('../assets/app-D9_sjMOJ.js');
    expect(precache.every((u) => u.startsWith('./') || u.startsWith('../'))).toBe(true);
    expect(src).not.toMatch(/hydror\//);
  });

  it('change de nom de cache quand un fichier change, et seulement dans ce cas', () => {
    expect(src).toContain(JSON.stringify(CACHE_PREFIX + versionOf(list)));
    const changed = precacheList(BUILD.map((f) => (f === 'assets/app-D9_sjMOJ.js' ? 'assets/app-XXXXXXXX.js' : f)));
    expect(versionOf(changed)).not.toBe(versionOf(list));
    expect(versionOf(precacheList([...BUILD]))).toBe(versionOf(list));
  });

  it("laisse passer au réseau les requêtes vers d'autres sites (débits Hub'Eau et USGS)", () => {
    expect(src).toMatch(/url\.origin !== self\.location\.origin\) return;/);
  });

  it('est du JavaScript valide', () => {
    expect(() => new Function(src)).not.toThrow();
  });
});
