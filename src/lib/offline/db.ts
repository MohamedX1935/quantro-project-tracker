import type { PowerSyncDatabase, SyncStatus } from '@powersync/web';
import { isOfflineSyncConfigured } from './config';
import { isOfflineLicenseValid, readOfflineLicense, revokeOfflineLicense } from './license';

/**
 * Base locale PowerSync, une par utilisateur (fichier distinct : aucun mélange
 * de données sur un appareil partagé). Chargée à la demande : le code PowerSync
 * et SQLite (WebAssembly) ne sont téléchargés que si VITE_POWERSYNC_URL est
 * défini et que l'utilisateur n'est pas root.
 */
export interface OfflineState {
  db: PowerSyncDatabase | null;
  status: SyncStatus | null;
  userId: string | null;
}

let state: OfflineState = { db: null, status: null, userId: null };
let opening: Promise<PowerSyncDatabase | null> | null = null;
let disposeStatus: (() => void) | null = null;
const listeners = new Set<(s: OfflineState) => void>();

function emit(next: Partial<OfflineState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

/** Demande au service worker de garder SQLite (WebAssembly) pour les démarrages sans réseau. */
function cacheOfflineDbAssets() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.ready
    .then((registration) => registration.active?.postMessage('CACHE_OFFLINE_DB'))
    .catch(() => undefined);
}

export function getOfflineState(): OfflineState {
  return state;
}

export function subscribeOfflineState(listener: (s: OfflineState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function openOfflineDb(userId: string, role: string | undefined): Promise<PowerSyncDatabase | null> {
  if (!isOfflineSyncConfigured() || role === 'root') return null;
  if (state.db && state.userId === userId) return state.db;
  if (state.userId && state.userId !== userId) await closeOfflineDb({ clear: false });
  if (opening) return opening;

  opening = (async () => {
    const [{ PowerSyncDatabase }, { offlineSchema }, { SupabaseConnector }] = await Promise.all([
      import('@powersync/web'),
      import('./schema'),
      import('./connector'),
    ]);
    const db = new PowerSyncDatabase({
      schema: offlineSchema,
      database: { dbFilename: `quantro-${userId}.sqlite` },
    });
    await db.init();

    // Licence expirée hors connexion : données locales effacées avant tout usage.
    const license = readOfflineLicense(userId);
    if (license && !isOfflineLicenseValid(license)) {
      await db.disconnectAndClear();
      revokeOfflineLicense(userId);
    }

    disposeStatus?.();
    disposeStatus = db.registerListener({ statusChanged: (status) => emit({ status }) });
    emit({ db, userId, status: db.currentStatus });
    void db.connect(new SupabaseConnector(userId));
    cacheOfflineDbAssets();
    return db;
  })().finally(() => {
    opening = null;
  });
  return opening;
}

/** À la déconnexion : coupe la synchro et efface la base locale de cet utilisateur. */
export async function closeOfflineDb({ clear }: { clear: boolean }) {
  const { db, userId } = state;
  disposeStatus?.();
  disposeStatus = null;
  if (db) {
    if (clear) {
      await db.disconnectAndClear();
      if (userId) revokeOfflineLicense(userId);
    } else {
      await db.disconnect();
    }
    await db.close();
  }
  emit({ db: null, status: null, userId: null });
}

/**
 * Données locales utilisables : base ouverte, première synchro terminée et
 * licence hors ligne valide.
 */
export function canUseLocalData(s: OfflineState = state): boolean {
  if (!s.db || !s.userId || !s.status?.hasSynced) return false;
  return isOfflineLicenseValid(readOfflineLicense(s.userId));
}
