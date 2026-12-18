import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

/**
 * Faux client Supabase en mémoire : juste ce que la file d'envoi utilise.
 * `network.up = false` simule une coupure (erreur « Failed to fetch »).
 */
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const network = { up: true };
const calls: string[] = [];
const NET_ERROR = { message: 'TypeError: Failed to fetch', code: '' };
let clock = 0;
const tick = () => `2026-12-18T10:00:${String(++clock).padStart(2, '0')}.000000+00:00`;

function from(table: string) {
  const filters: [string, unknown][] = [];
  const matches = (r: Row) => filters.every(([k, v]) => String(r[k]) === String(v));
  let mode: 'select' | 'update' = 'select';
  let patch: Row = {};
  const builder = {
    select: () => builder,
    setHeader: () => builder,
    eq: (k: string, v: unknown) => {
      filters.push([k, v]);
      return builder;
    },
    update: (p: Row) => {
      mode = 'update';
      patch = p;
      return builder;
    },
    maybeSingle: async () => {
      calls.push(`select ${table}`);
      if (!network.up) return { data: null, error: NET_ERROR };
      return { data: (db[table] ?? []).find(matches) ?? null, error: null };
    },
    then: (resolve: (v: unknown) => void) => {
      calls.push(`${mode} ${table}`);
      if (!network.up) return resolve({ data: null, error: NET_ERROR });
      const rows = (db[table] ?? []).filter(matches);
      rows.forEach((r) => Object.assign(r, patch, { updated_at: tick() }));
      return resolve({ data: rows.map((r) => ({ id: r.id })), error: null });
    },
  };
  return {
    ...builder,
    insert: async (row: Row) => {
      calls.push(`insert ${table}`);
      if (!network.up) return { error: NET_ERROR };
      (db[table] ??= []).push({ ...row });
      return { error: null };
    },
    upsert: async (row: Row) => {
      calls.push(`upsert ${table}`);
      if (!network.up) return { error: NET_ERROR };
      if (!(db[table] ??= []).some((r) => r.id === row.id)) db[table].push({ ...row });
      return { error: null };
    },
  };
}

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => from(table),
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
  },
}));
vi.mock('@/lib/monitoring', () => ({ captureError: () => undefined }));

const { resetOfflineIdbForTests } = await import('../idb');
const { setOfflineOwner } = await import('../readCache');
const { flushOutbox, insertWithOfflineFallback, listPendingInserts, updateWithOfflineFallback, countPendingChanges } =
  await import('../outbox');
const { subscribeOfflineNotices, getOfflineStatus } = await import('../status');

let online = true;
let notices: string[] = [];

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineIdbForTests();
  setOfflineOwner('u1');
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  online = true;
  network.up = true;
  calls.length = 0;
  notices = [];
  db.project_tasks = [{ id: 't1', status: 'À faire', updated_at: tick() }];
  db.extension_requests = [];
  subscribeOfflineNotices((n) => notices.push(n.title));
});

const goOffline = () => {
  online = false;
  network.up = false;
};
const goOnline = () => {
  online = true;
  network.up = true;
};
const statusUpdate = (status: string, base = 'À faire') =>
  updateWithOfflineFallback({ table: 'project_tasks', rowId: 't1', patch: { status }, base: { status: base }, label: 'Pose' });

describe('file d’envoi hors ligne', () => {
  it('en ligne : envoi direct, rien en attente', async () => {
    expect(await statusUpdate('En cours')).toEqual({ queued: false });
    expect(db.project_tasks[0].status).toBe('En cours');
    expect(await countPendingChanges()).toBe(0);
  });

  it('hors ligne : gardé sur l’appareil puis envoyé au retour du réseau', async () => {
    goOffline();
    expect(await statusUpdate('En cours')).toEqual({ queued: true });
    expect(db.project_tasks[0].status).toBe('À faire');
    expect(getOfflineStatus().pending).toBe(1);

    goOnline();
    await flushOutbox();
    expect(db.project_tasks[0].status).toBe('En cours');
    expect(getOfflineStatus().pending).toBe(0);
    expect(notices).toContain('Synchronisation terminée');
  });

  it('coupure réseau pendant l’envoi direct : mis en file au lieu d’échouer', async () => {
    network.up = false; // le navigateur se croit en ligne mais rien ne passe
    expect(await statusUpdate('En cours')).toEqual({ queued: true });
    network.up = true;
    await flushOutbox();
    expect(db.project_tasks[0].status).toBe('En cours');
  });

  it('conflit : la version du serveur est gardée et l’utilisateur prévenu', async () => {
    goOffline();
    await statusUpdate('En cours');
    // Pendant ce temps, quelqu'un d'autre change le statut.
    db.project_tasks[0].status = 'Terminé';
    goOnline();
    await flushOutbox();
    expect(db.project_tasks[0].status).toBe('Terminé');
    expect(notices).toContain('Modifié entre-temps');
    expect(await countPendingChanges()).toBe(0);
  });

  it('garde l’ordre : une deuxième modification attend la première', async () => {
    goOffline();
    await statusUpdate('En cours');
    goOnline();
    network.up = false; // réseau encore instable
    await flushOutbox();
    network.up = true;
    // En ligne, mais une modification attend : la nouvelle passe aussi par la file.
    expect(await statusUpdate('À faire', 'En cours')).toEqual({ queued: true });
    await flushOutbox();
    expect(db.project_tasks[0].status).toBe('À faire');
    expect(await countPendingChanges()).toBe(0);
  });

  it('élément supprimé entre-temps : abandon avec message', async () => {
    goOffline();
    await statusUpdate('En cours');
    db.project_tasks = [];
    goOnline();
    await flushOutbox();
    expect(notices).toContain('Modification hors ligne non enregistrée');
    expect(await countPendingChanges()).toBe(0);
  });

  it('refuse les colonnes non prévues hors ligne', async () => {
    await expect(
      updateWithOfflineFallback({ table: 'project_tasks', rowId: 't1', patch: { title: 'x' }, base: {}, label: 'Pose' }),
    ).rejects.toThrow('non modifiables');
  });

  it('création hors ligne : visible en attente, envoyée une seule fois', async () => {
    goOffline();
    const { queued, id } = await insertWithOfflineFallback({
      table: 'extension_requests',
      row: { task_id: 't1', employee_id: 'u1', reason: 'Pluie', requested_extension: '2 jours' },
      label: 'Demande de délai — Pose',
    });
    expect(queued).toBe(true);
    expect((await listPendingInserts('extension_requests')).map((op) => op.row.id)).toEqual([id]);

    goOnline();
    await flushOutbox();
    await flushOutbox();
    expect(db.extension_requests).toHaveLength(1);
    expect(db.extension_requests[0].id).toBe(id);
    expect(await listPendingInserts('extension_requests')).toEqual([]);
  });
});
