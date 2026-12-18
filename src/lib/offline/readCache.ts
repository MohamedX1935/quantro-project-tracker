import { idbAllByOwner, idbDeleteByOwner, idbDeleteWhere, idbGet, idbPut, OUTBOX, RESPONSES } from './idb';
import { applyPendingPatches, cacheKey, isCacheableRead, jwtSubject, tableFromRestUrl, type PendingPatch } from './merge';
import { markOnline, markServedFromCache } from './status';

/**
 * Cache de lecture : chaque lecture Supabase réussie (`/rest/v1/<table>`) est
 * gardée sur l'appareil. Sans réseau, ou si le réseau ne répond pas, la même
 * requête reçoit la dernière réponse connue, avec les modifications en attente
 * par-dessus. Les écrans n'ont rien à changer : supabase-js utilise ce fetch.
 *
 * Seules les lectures sont concernées ; l'authentification, le stockage et les
 * écritures passent toujours par le réseau.
 */

/** Au-delà, on montre le cache (s'il existe) sans attendre ; la réponse réseau le remplacera. */
const SLOW_NETWORK_MS = 8000;
/** Réponses trop lourdes non gardées (protège le quota de stockage). */
const MAX_BODY_CHARS = 2_000_000;
/** Une donnée non relue depuis 30 jours est retirée du cache. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** En-tête interne : demande une lecture réseau uniquement (envoi des modifications). Jamais transmis. */
export const NETWORK_ONLY_HEADER = 'x-quantro-network-only';

interface CachedResponse {
  key: string;
  owner: string;
  table: string | null;
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  savedAt: number;
}

interface OutboxEntry {
  kind: string;
  table: string;
  rowId?: string;
  patch?: Record<string, unknown>;
  createdAt: number;
}

let owner: string | null = null;
let writesSincePrune = 0;

/** Compte dont les données sont gardées sur l'appareil (null : aucun, ex. root ou déconnecté). */
export function setOfflineOwner(userId: string | null) {
  owner = userId;
}

export function getOfflineOwner(): string | null {
  return owner;
}

/** Efface le cache et les modifications en attente d'un compte (déconnexion). */
export async function clearOfflineData(userId: string) {
  await Promise.all([idbDeleteByOwner(RESPONSES, userId), idbDeleteByOwner(OUTBOX, userId)]).catch(() => undefined);
}

const KEPT_HEADERS = ['content-type', 'content-range', 'preference-applied'];

async function storeResponse(key: string, ownerId: string, url: string, res: Response) {
  try {
    const body = await res.text();
    if (body.length > MAX_BODY_CHARS) return;
    const headers: [string, string][] = [];
    KEPT_HEADERS.forEach((h) => {
      const v = res.headers.get(h);
      if (v !== null) headers.push([h, v]);
    });
    const entry: CachedResponse = {
      key,
      owner: ownerId,
      table: tableFromRestUrl(url),
      status: res.status,
      statusText: res.statusText,
      headers,
      body,
      savedAt: Date.now(),
    };
    await idbPut(RESPONSES, entry);
    writesSincePrune += 1;
    if (writesSincePrune >= 50) {
      writesSincePrune = 0;
      const limit = Date.now() - MAX_AGE_MS;
      await idbDeleteWhere<CachedResponse>(RESPONSES, ownerId, (e) => e.savedAt < limit);
    }
  } catch {
    /* stockage plein ou indisponible : l'app fonctionne, sans cache */
  }
}

async function readCached(key: string): Promise<CachedResponse | null> {
  try {
    return (await idbGet<CachedResponse>(RESPONSES, key)) ?? null;
  } catch {
    return null;
  }
}

async function pendingPatches(ownerId: string): Promise<PendingPatch[]> {
  try {
    const ops = await idbAllByOwner<OutboxEntry>(OUTBOX, ownerId);
    return ops
      .filter((op) => op.kind === 'update' && op.rowId && op.patch)
      .map((op) => ({ table: op.table, rowId: op.rowId as string, patch: op.patch as Record<string, unknown>, createdAt: op.createdAt }));
  } catch {
    return [];
  }
}

async function serveCached(entry: CachedResponse, method: string): Promise<Response> {
  let body = entry.body;
  const isJson = entry.headers.some(([h, v]) => h === 'content-type' && v.includes('json'));
  if (isJson && body) {
    const patches = await pendingPatches(entry.owner);
    if (patches.length) {
      try {
        body = JSON.stringify(applyPendingPatches(entry.table, JSON.parse(body), patches));
      } catch {
        /* réponse illisible : servie telle quelle */
      }
    }
  }
  markServedFromCache(entry.savedAt);
  const headers = new Headers(entry.headers);
  headers.set('x-quantro-cached-at', new Date(entry.savedAt).toISOString());
  const noBody = method === 'HEAD' || entry.status === 204 || entry.status === 304;
  return new Response(noBody ? null : body, { status: entry.status, statusText: entry.statusText, headers });
}

const TIMEOUT = Symbol('timeout');

export function createOfflineFetch(baseFetch: typeof fetch = (input, init) => fetch(input, init)): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (!isCacheableRead(method, url)) return baseFetch(input, init);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const networkOnly = headers.has(NETWORK_ONLY_HEADER);
    if (networkOnly) {
      // En-tête interne : retiré avant l'envoi (Supabase refuserait un en-tête inconnu en CORS).
      headers.delete(NETWORK_ONLY_HEADER);
      init = { ...init, headers };
    }

    const ownerId = owner;
    if (!ownerId || networkOnly) return baseFetch(input, init);
    const key = cacheKey(ownerId, method, url, headers);
    const canStore = jwtSubject(headers.get('authorization')) === ownerId;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const cached = await readCached(key);
      if (cached) return serveCached(cached, method);
      return baseFetch(input, init);
    }

    const network = baseFetch(input, init).then((res) => {
      markOnline();
      if (res.ok && canStore) void storeResponse(key, ownerId, url, res.clone());
      return res;
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<typeof TIMEOUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMEOUT), SLOW_NETWORK_MS);
    });

    try {
      const first = await Promise.race([network, slow]);
      if (first !== TIMEOUT) return first;
      const cached = await readCached(key);
      if (!cached) return await network;
      network.catch(() => undefined); // la réponse tardive mettra le cache à jour
      return serveCached(cached, method);
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      const cached = await readCached(key);
      if (!cached) throw error;
      return serveCached(cached, method);
    } finally {
      clearTimeout(timer);
    }
  };
}

export const offlineFetch = createOfflineFetch();
