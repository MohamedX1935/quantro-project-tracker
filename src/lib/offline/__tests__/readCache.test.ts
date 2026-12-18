import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { idbPut, OUTBOX, resetOfflineIdbForTests } from '../idb';
import { clearOfflineData, createOfflineFetch, NETWORK_ONLY_HEADER, setOfflineOwner } from '../readCache';
import { getOfflineStatus, setOfflineStatus } from '../status';

const URL_TASKS = 'https://demo.supabase.co/rest/v1/project_tasks?select=*&assignee_id=eq.u1';
const token = (sub: string) => `Bearer h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`;
const init = (sub = 'u1'): RequestInit => ({
  method: 'GET',
  headers: { Authorization: token(sub), Accept: 'application/json' },
});
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));
const flush = () => new Promise((r) => setTimeout(r, 20));

let online = true;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineIdbForTests();
  setOfflineOwner('u1');
  setOfflineStatus({ online: true, cachedSince: null, pending: 0, syncing: false });
  online = true;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
});

afterEach(() => {
  setOfflineOwner(null);
});

describe('cache de lecture', () => {
  it('garde la dernière réponse et la ressert sans réseau, avec sa date', async () => {
    const tasks = [{ id: 't1', status: 'À faire' }];
    await createOfflineFetch(() => Promise.resolve(json(tasks)))(URL_TASKS, init());
    await flush();

    const res = await createOfflineFetch(networkDown)(URL_TASKS, init());
    expect(await res.json()).toEqual(tasks);
    expect(res.headers.get('x-quantro-cached-at')).toBeTruthy();
    expect(getOfflineStatus().online).toBe(false);
    expect(getOfflineStatus().cachedSince).not.toBeNull();
  });

  it('ne tente même pas le réseau quand l’appareil se sait hors ligne', async () => {
    await createOfflineFetch(() => Promise.resolve(json([{ id: 't1' }])))(URL_TASKS, init());
    await flush();
    online = false;
    const base = vi.fn(networkDown);
    const res = await createOfflineFetch(base)(URL_TASKS, init());
    expect(await res.json()).toEqual([{ id: 't1' }]);
    expect(base).not.toHaveBeenCalled();
  });

  it('affiche les modifications en attente par-dessus le cache', async () => {
    await createOfflineFetch(() => Promise.resolve(json([{ id: 't1', status: 'À faire' }])))(URL_TASKS, init());
    await flush();
    await idbPut(OUTBOX, {
      id: 'op1',
      owner: 'u1',
      kind: 'update',
      table: 'project_tasks',
      rowId: 't1',
      patch: { status: 'En cours' },
      base: { status: 'À faire' },
      createdAt: 1,
    });
    const res = await createOfflineFetch(networkDown)(URL_TASKS, init());
    expect(await res.json()).toEqual([{ id: 't1', status: 'En cours' }]);
  });

  it('isole les comptes et efface tout à la déconnexion', async () => {
    await createOfflineFetch(() => Promise.resolve(json([{ id: 't1' }])))(URL_TASKS, init());
    await flush();

    setOfflineOwner('u2');
    await expect(createOfflineFetch(networkDown)(URL_TASKS, init('u2'))).rejects.toThrow('Failed to fetch');

    setOfflineOwner('u1');
    await clearOfflineData('u1');
    await expect(createOfflineFetch(networkDown)(URL_TASKS, init())).rejects.toThrow('Failed to fetch');
  });

  it('ne garde pas une réponse obtenue avec le jeton d’un autre compte', async () => {
    await createOfflineFetch(() => Promise.resolve(json([{ id: 'x' }])))(URL_TASKS, init('autre'));
    await flush();
    await expect(createOfflineFetch(networkDown)(URL_TASKS, init())).rejects.toThrow('Failed to fetch');
  });

  it('laisse passer écritures et authentification sans cache', async () => {
    const base = vi.fn(networkDown);
    const f = createOfflineFetch(base);
    await expect(f(URL_TASKS, { ...init(), method: 'PATCH' })).rejects.toThrow();
    await expect(f('https://demo.supabase.co/auth/v1/token', init())).rejects.toThrow();
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('lecture « réseau seulement » : jamais servie depuis le cache, en-tête interne retiré', async () => {
    await createOfflineFetch(() => Promise.resolve(json([{ id: 't1' }])))(URL_TASKS, init());
    await flush();
    const base = vi.fn((_input: RequestInfo | URL, reqInit?: RequestInit) => {
      expect(new Headers(reqInit?.headers).has(NETWORK_ONLY_HEADER)).toBe(false);
      return networkDown();
    });
    const headers = { ...(init().headers as Record<string, string>), [NETWORK_ONLY_HEADER]: '1' };
    await expect(createOfflineFetch(base)(URL_TASKS, { method: 'GET', headers })).rejects.toThrow('Failed to fetch');
    expect(base).toHaveBeenCalledTimes(1);
  });

  it('sans compte connecté, rien n’est gardé', async () => {
    setOfflineOwner(null);
    await createOfflineFetch(() => Promise.resolve(json([{ id: 't1' }])))(URL_TASKS, init());
    await flush();
    setOfflineOwner('u1');
    await expect(createOfflineFetch(networkDown)(URL_TASKS, init())).rejects.toThrow('Failed to fetch');
  });
});
