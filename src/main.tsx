import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {getBasinDefinition} from './data/basins';
import {ensureImportedTerrain, loadImportedRegistry} from './lib/dem/importedBasins';
import {setupPwa} from './lib/pwa';

// Application installable : service worker (production) et proposition d'installation
setupPwa();

/**
 * Démarrage : les fiches des MNT importés sont lues dans le stockage local
 * (IndexedDB) ; si le dernier bassin ouvert est un MNT importé, il est
 * analysé avant l'affichage. En cas d'échec, le bassin de démonstration
 * par défaut est ouvert.
 */
async function bootstrap() {
  const root = document.getElementById('root')!;
  try {
    await loadImportedRegistry();
    const stored = JSON.parse(localStorage.getItem('hydrosphere.basin') ?? 'null') as {id?: string} | null;
    const def = stored?.id ? getBasinDefinition(stored.id) : null;
    if (def && def.id === stored?.id && def.source === 'imported') {
      root.innerHTML =
        '<div style="height:100vh;display:flex;align-items:center;justify-content:center;color:#94a3b8;font:14px system-ui">Analyse du MNT importé…</div>';
      await ensureImportedTerrain(def);
    }
  } catch {
    /* stockage ou analyse indisponible : démarrage sur les bassins de démonstration */
  }
  root.innerHTML = '';
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

bootstrap();
