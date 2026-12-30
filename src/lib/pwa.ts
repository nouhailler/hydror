/// <reference types="vite/client" />
/**
 * Application installable (PWA), côté page : enregistrement du service worker
 * (build de production seulement), proposition d'installation du navigateur et
 * annonce d'une nouvelle version.
 *
 * Une nouvelle version publiée est téléchargée en arrière-plan ; elle
 * s'applique quand toutes les fenêtres d'HydroR ont été fermées, pour qu'une
 * page ouverte ne mélange jamais les fichiers de deux versions.
 */

/** Événement `beforeinstallprompt` (Chrome, Edge), absent des définitions DOM standard. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Listener = () => void;
let installEvent: InstallPromptEvent | null = null;
let updateReady = false;
const installListeners = new Set<Listener>();
const updateListeners = new Set<Listener>();

/** L'application est-elle ouverte comme application installée (fenêtre à part) ? */
export function isStandalone(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);
}

export function canInstall(): boolean {
  return installEvent !== null && !isStandalone();
}

/** Ouvre la proposition d'installation du navigateur ; renvoie true si l'utilisateur l'accepte. */
export async function promptInstall(): Promise<boolean> {
  const e = installEvent;
  if (!e) return false;
  installEvent = null;
  installListeners.forEach((l) => l());
  await e.prompt();
  return (await e.userChoice).outcome === 'accepted';
}

/** Abonnement aux changements de disponibilité de l'installation ; renvoie la fonction de désabonnement. */
export function onInstallAvailabilityChange(l: Listener): () => void {
  installListeners.add(l);
  return () => installListeners.delete(l);
}

/** Appelé une fois quand une nouvelle version est prête (immédiatement si elle l'est déjà). */
export function onUpdateReady(l: Listener): () => void {
  if (updateReady) l();
  updateListeners.add(l);
  return () => updateListeners.delete(l);
}

function announceUpdate() {
  if (updateReady) return;
  updateReady = true;
  updateListeners.forEach((l) => l());
}

export function setupPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    // Le bouton « Installer » de l'application remplace la proposition automatique
    e.preventDefault();
    installEvent = e as InstallPromptEvent;
    installListeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    installListeners.forEach((l) => l());
  });
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // Une version est déjà en attente (publiée pendant une visite précédente)
        if (reg.waiting && navigator.serviceWorker.controller) announceUpdate();
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          sw?.addEventListener('statechange', () => {
            // « installed » avec une version déjà active : c'est une mise à jour, pas une première installation
            if (sw.state === 'installed' && navigator.serviceWorker.controller) announceUpdate();
          });
        });
      })
      .catch(() => {
        /* service worker refusé (navigation privée, réglages) : l'application reste utilisable en ligne */
      });
  });
}
