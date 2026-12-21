/**
 * Appels HTTP vers les services de données : délai maximal, annulation,
 * erreurs explicites en français. Aucun appel n'est fait sans action de
 * l'utilisateur ; l'application reste utilisable hors ligne.
 */

export type ObsErrorKind = 'hors-ligne' | 'delai' | 'limite' | 'http' | 'format' | 'annule' | 'volume';

export class ObsError extends Error {
  constructor(
    public kind: ObsErrorKind,
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = 'ObsError';
  }
}

export type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<Response>;

export interface HttpOptions {
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** GET JSON. Les codes 200 et 206 (page partielle Hub'Eau) sont des succès. */
export async function getJson<T>(url: string, opt: HttpOptions = {}): Promise<T> {
  const f: FetchLike = opt.fetchImpl ?? ((u, i) => fetch(u, i));
  const ctl = new AbortController();
  const timeout = setTimeout(() => ctl.abort(new ObsError('delai', 'timeout')), opt.timeoutMs ?? 30000);
  const onAbort = () => ctl.abort(new ObsError('annule', 'annulé'));
  opt.signal?.addEventListener('abort', onAbort);
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  })();
  let res: Response;
  try {
    res = await f(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    const reason = ctl.signal.reason;
    if (reason instanceof ObsError && reason.kind === 'annule') throw new ObsError('annule', 'Requête annulée.');
    if (reason instanceof ObsError && reason.kind === 'delai') throw new ObsError('delai', `Pas de réponse de ${host} dans le délai imparti : service lent ou indisponible. Réessayez plus tard.`);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw new ObsError('hors-ligne', offline ? 'Pas de connexion réseau : seules les données déjà en cache sont disponibles.' : `Service ${host} injoignable (réseau, pare-feu ou service arrêté) : ${(e as Error).message}`);
  } finally {
    clearTimeout(timeout);
    opt.signal?.removeEventListener('abort', onAbort);
  }
  if (res.status === 429) throw new ObsError('limite', `${host} limite le nombre de requêtes (HTTP 429). Patientez avant de réessayer.`, 429);
  if (res.status !== 200 && res.status !== 206) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      /* sans détail */
    }
    throw new ObsError('http', `${host} a répondu HTTP ${res.status}${detail ? ` : ${detail}` : ''}.`, res.status);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new ObsError('format', `Réponse de ${host} illisible (JSON attendu).`);
  }
}

/** Ajoute des paramètres de requête à une URL de base. */
export function withQuery(base: string, params: Record<string, string | number | undefined>) {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v)).replace(/%2C/g, ',').replace(/%2F/g, '/')}`)
    .join('&');
  return q ? `${base}?${q}` : base;
}
