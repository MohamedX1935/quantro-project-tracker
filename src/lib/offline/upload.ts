/**
 * Règles d'envoi des modifications faites hors ligne. Seules les opérations
 * listées ici partent vers Supabase (où la RLS et les triggers restent juges) ;
 * tout le reste est refusé localement. Fichier sans dépendance à PowerSync
 * pour pouvoir être testé seul.
 */
export type CrudOp = 'PUT' | 'PATCH' | 'DELETE';

export interface PendingChange {
  op: CrudOp;
  table: string;
  id: string;
  opData?: Record<string, unknown>;
}

export interface UploadPlan {
  table: string;
  id: string;
  patch: Record<string, unknown>;
}

const ALLOWED_PATCHES: Record<string, readonly string[]> = {
  // Le collaborateur change le statut de sa tâche sur le terrain.
  project_tasks: ['status', 'updated_at'],
};

// « Terminé » passe toujours par le PV (brouillons hors ligne du Lot 5), jamais par ce chemin.
const TASK_STATUSES = new Set(['À faire', 'En cours']);

export function planUpload(change: PendingChange): UploadPlan | { rejected: string } {
  const allowed = ALLOWED_PATCHES[change.table];
  if (change.op !== 'PATCH' || !allowed) {
    return { rejected: `opération ${change.op} non autorisée hors ligne sur ${change.table}` };
  }
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(change.opData ?? {})) {
    if (!allowed.includes(key)) return { rejected: `colonne ${key} non modifiable hors ligne` };
    patch[key] = value;
  }
  if (change.table === 'project_tasks' && 'status' in patch && !TASK_STATUSES.has(String(patch.status))) {
    return { rejected: `statut de tâche inconnu : ${String(patch.status)}` };
  }
  if (Object.keys(patch).length === 0) return { rejected: 'modification vide' };
  return { table: change.table, id: change.id, patch };
}

/**
 * Erreurs Postgres définitives (données refusées par la base) : on abandonne la
 * modification au lieu de bloquer la file pour toujours. Les erreurs réseau ou
 * serveur sont réessayées.
 */
export function isFatalUploadError(code: string | undefined): boolean {
  if (!code) return false;
  return /^(22|23)/.test(code) || code === '42501' || code === 'P0001' || code === 'PGRST116';
}
