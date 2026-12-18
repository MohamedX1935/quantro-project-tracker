import { supabase } from '@/integrations/supabase/client';
import { captureError } from '@/lib/monitoring';
import { idbAllByOwner, idbCountByOwner, idbDelete, idbPut, OUTBOX } from './idb';
import { isFatalDbError, threeWayMerge, type Row } from './merge';
import { isNetworkFailure } from './profileCache';
import { getOfflineOwner, NETWORK_ONLY_HEADER } from './readCache';
import { pushOfflineNotice, requestResync, setOfflineStatus } from './status';

/**
 * File d'envoi hors ligne. Une modification faite sans réseau est rangée sur
 * l'appareil (IndexedDB), affichée tout de suite, puis envoyée à Supabase dans
 * l'ordre dès que le réseau revient. Supabase reste seul juge : la RLS et les
 * triggers s'appliquent à l'envoi.
 *
 * Conflits : avant d'envoyer, on relit la ligne. Les champs que personne n'a
 * modifiés entre-temps reçoivent la valeur saisie hors ligne ; un champ changé
 * aussi par quelqu'un d'autre garde la valeur du serveur et l'utilisateur est prévenu.
 */

/** Tables et colonnes modifiables hors ligne (le reste demande le réseau). */
const OFFLINE_UPDATES = {
  project_tasks: ['status'],
} as const;
const OFFLINE_INSERTS = ['extension_requests'] as const;

export type OfflineUpdateTable = keyof typeof OFFLINE_UPDATES;
export type OfflineInsertTable = (typeof OFFLINE_INSERTS)[number];

interface BaseOp {
  id: string;
  owner: string;
  createdAt: number;
  attempts: number;
  /** Libellé lisible pour les messages (ex. « Pose des panneaux »). */
  label: string;
}
export interface UpdateOp extends BaseOp {
  kind: 'update';
  table: OfflineUpdateTable;
  rowId: string;
  patch: Row;
  base: Row;
}
export interface InsertOp extends BaseOp {
  kind: 'insert';
  table: OfflineInsertTable;
  row: Row & { id: string };
}
export type OutboxOp = UpdateOp | InsertOp;

/** Erreurs serveur répétées (hors coupure réseau) : abandon après ce nombre d'essais. */
const MAX_ATTEMPTS = 8;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function refreshPendingCount(owner: string | null = getOfflineOwner()) {
  if (!owner) {
    setOfflineStatus({ pending: 0 });
    return 0;
  }
  const pending = await idbCountByOwner(OUTBOX, owner).catch(() => 0);
  setOfflineStatus({ pending });
  return pending;
}

export const countPendingChanges = refreshPendingCount;

export async function listPendingInserts(table: OfflineInsertTable): Promise<InsertOp[]> {
  const owner = getOfflineOwner();
  if (!owner) return [];
  const ops = await idbAllByOwner<OutboxOp>(OUTBOX, owner).catch(() => [] as OutboxOp[]);
  return ops.filter((op): op is InsertOp => op.kind === 'insert' && op.table === table);
}

async function enqueue(op: OutboxOp) {
  await idbPut(OUTBOX, op);
  await refreshPendingCount(op.owner);
  scheduleRetry();
}

function assertAllowedUpdate(table: OfflineUpdateTable, patch: Row) {
  const allowed: readonly string[] = OFFLINE_UPDATES[table];
  const extra = Object.keys(patch).filter((k) => !allowed.includes(k));
  if (extra.length) throw new Error(`Colonnes non modifiables hors ligne : ${extra.join(', ')}`);
}

/**
 * Modifie une ligne : tout de suite si le réseau répond, sinon sur l'appareil
 * (envoi automatique au retour du réseau). Renvoie `queued: true` dans ce cas.
 * Les erreurs de la base (droits, validation) sont renvoyées telles quelles.
 */
export async function updateWithOfflineFallback(params: {
  table: OfflineUpdateTable;
  rowId: string;
  patch: Row;
  base: Row;
  label: string;
}): Promise<{ queued: boolean }> {
  assertAllowedUpdate(params.table, params.patch);
  const owner = getOfflineOwner();
  const pending = owner ? await refreshPendingCount(owner) : 0;

  // En ligne et rien en attente : envoi direct (l'ordre des modifications est préservé).
  if (!isOffline() && pending === 0) {
    const { error } = await supabase
      .from(params.table)
      .update({ ...params.patch, updated_at: new Date().toISOString() })
      .eq('id', params.rowId);
    if (!error) return { queued: false };
    if (!owner || !isNetworkFailure(error)) throw error;
  }
  if (!owner) throw new Error('Pas de réseau');

  await enqueue({
    id: newId(),
    owner,
    createdAt: Date.now(),
    attempts: 0,
    label: params.label,
    kind: 'update',
    table: params.table,
    rowId: params.rowId,
    patch: params.patch,
    base: params.base,
  });
  void flushOutbox();
  return { queued: true };
}

/** Crée une ligne : tout de suite si possible, sinon sur l'appareil. L'identifiant est fixé ici. */
export async function insertWithOfflineFallback(params: {
  table: OfflineInsertTable;
  row: Row;
  label: string;
}): Promise<{ queued: boolean; id: string }> {
  const row = { ...params.row, id: typeof params.row.id === 'string' ? params.row.id : newId() };
  const owner = getOfflineOwner();
  const pending = owner ? await refreshPendingCount(owner) : 0;

  if (!isOffline() && pending === 0) {
    const { error } = await supabase.from(params.table).insert(row as never);
    if (!error) return { queued: false, id: row.id };
    if (!owner || !isNetworkFailure(error)) throw error;
  }
  if (!owner) throw new Error('Pas de réseau');

  await enqueue({
    id: newId(),
    owner,
    createdAt: Date.now(),
    attempts: 0,
    label: params.label,
    kind: 'insert',
    table: params.table,
    row,
  });
  void flushOutbox();
  return { queued: true, id: row.id };
}

type Outcome = 'done' | 'retry';

function refused(op: OutboxOp, reason: string): Outcome {
  pushOfflineNotice({
    title: 'Modification hors ligne non enregistrée',
    description: `« ${op.label} » : ${reason}`,
    variant: 'destructive',
  });
  return 'done';
}

async function onError(op: OutboxOp, error: { code?: string; message?: string }): Promise<Outcome> {
  if (isNetworkFailure(error)) return 'retry';
  if (isFatalDbError(error.code)) {
    captureError(new Error(`Modification hors ligne refusée (${error.code}) : ${error.message}`));
    return refused(op, 'refusée par le serveur (droits insuffisants ou donnée invalide).');
  }
  const attempts = op.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    captureError(new Error(`Modification hors ligne abandonnée après ${attempts} essais : ${error.message}`));
    return refused(op, 'le serveur ne répond pas correctement, la modification a été abandonnée.');
  }
  await idbPut(OUTBOX, { ...op, attempts });
  return 'retry';
}

async function sendUpdate(op: UpdateOp): Promise<Outcome> {
  const columns = [...new Set([...Object.keys(op.patch), 'updated_at'])].join(',');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data: server, error } = await supabase
      .from(op.table)
      .select(columns)
      .eq('id', op.rowId)
      .setHeader(NETWORK_ONLY_HEADER, '1')
      .maybeSingle();
    if (error) return onError(op, error);
    if (!server) return refused(op, "l'élément n'existe plus ou ne vous est plus accessible.");

    const serverRow = server as unknown as Row;
    const { apply, conflicts } = threeWayMerge(op.base, op.patch, serverRow);
    if (conflicts.length) {
      pushOfflineNotice({
        title: 'Modifié entre-temps',
        description: `« ${op.label} » a été changé par quelqu'un d'autre pendant que vous étiez hors ligne. Sa version est gardée.`,
        variant: 'default',
      });
    }
    if (Object.keys(apply).length === 0) return 'done';

    const { data: updated, error: updateError } = await supabase
      .from(op.table)
      .update({ ...apply, updated_at: new Date().toISOString() })
      .eq('id', op.rowId)
      .eq('updated_at', String(serverRow.updated_at))
      .select('id');
    if (updateError) return onError(op, updateError);
    if (updated && updated.length > 0) return 'done';
    // Aucune ligne modifiée : changée entre la lecture et l'envoi (on relit), ou refusée par la RLS.
  }
  return refused(op, 'refusée par le serveur ou modifiée en même temps par quelqu’un d’autre.');
}

async function sendInsert(op: InsertOp): Promise<Outcome> {
  // ignoreDuplicates : si un premier envoi est arrivé sans réponse, pas de doublon.
  const { error } = await supabase
    .from(op.table)
    .upsert(op.row as never, { onConflict: 'id', ignoreDuplicates: true });
  if (error) return onError(op, error);
  return 'done';
}

let flushing: Promise<void> | null = null;

/** Envoie les modifications en attente, dans l'ordre. Sans effet si déjà en cours ou hors ligne. */
export function flushOutbox(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const owner = getOfflineOwner();
    if (!owner || isOffline()) return;
    const ops = (await idbAllByOwner<OutboxOp>(OUTBOX, owner).catch(() => [] as OutboxOp[])).sort(
      (a, b) => a.createdAt - b.createdAt,
    );
    if (ops.length === 0) {
      setOfflineStatus({ pending: 0 });
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id !== owner) return; // session expirée : on réessaiera après reconnexion

    setOfflineStatus({ syncing: true });
    let sent = 0;
    try {
      for (const op of ops) {
        let outcome: Outcome;
        try {
          outcome = op.kind === 'update' ? await sendUpdate(op) : await sendInsert(op);
        } catch (error) {
          outcome = isNetworkFailure(error) ? 'retry' : await onError(op, error as { message?: string });
        }
        if (outcome === 'retry') break;
        await idbDelete(OUTBOX, op.id);
        sent += 1;
      }
    } finally {
      const remaining = await refreshPendingCount(owner);
      setOfflineStatus({ syncing: false });
      if (sent > 0) {
        if (remaining === 0) {
          pushOfflineNotice({
            title: 'Synchronisation terminée',
            description:
              sent === 1
                ? 'Votre modification faite hors ligne a été envoyée.'
                : `Vos ${sent} modifications faites hors ligne ont été envoyées.`,
            variant: 'default',
          });
        }
        requestResync();
      }
      if (remaining > 0) scheduleRetry();
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Nouvel essai dans 30 s (en plus du retour du réseau, qui relance tout de suite). */
function scheduleRetry() {
  if (retryTimer || typeof window === 'undefined') return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushOutbox();
  }, 30_000);
}
