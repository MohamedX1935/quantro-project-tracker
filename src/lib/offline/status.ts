/**
 * État du mode hors ligne, partagé par toute l'application (sans React) :
 * réseau, données affichées depuis le cache, modifications en attente, messages.
 */
export interface OfflineStatus {
  /** Le dernier appel à Supabase a abouti (ou le navigateur se dit en ligne). */
  online: boolean;
  /** Date (ms) de la plus ancienne donnée affichée depuis le cache, ou null. */
  cachedSince: number | null;
  /** Modifications enregistrées sur l'appareil, pas encore envoyées. */
  pending: number;
  /** Envoi des modifications en cours. */
  syncing: boolean;
}

export interface OfflineNotice {
  id: number;
  title: string;
  description: string;
  variant: 'default' | 'destructive';
}

let status: OfflineStatus = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  cachedSince: null,
  pending: 0,
  syncing: false,
};
const statusListeners = new Set<() => void>();
const noticeListeners = new Set<(notice: OfflineNotice) => void>();
let noticeId = 0;

export function getOfflineStatus(): OfflineStatus {
  return status;
}

export function setOfflineStatus(next: Partial<OfflineStatus>) {
  const merged = { ...status, ...next };
  if (
    merged.online === status.online &&
    merged.cachedSince === status.cachedSince &&
    merged.pending === status.pending &&
    merged.syncing === status.syncing
  ) {
    return;
  }
  status = merged;
  statusListeners.forEach((l) => l());
}

export function subscribeOfflineStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function markOnline() {
  setOfflineStatus({ online: true, cachedSince: null });
}

export function markServedFromCache(savedAt: number) {
  setOfflineStatus({
    online: false,
    cachedSince: status.cachedSince === null ? savedAt : Math.min(status.cachedSince, savedAt),
  });
}

export function pushOfflineNotice(notice: Omit<OfflineNotice, 'id'>) {
  const full = { ...notice, id: ++noticeId };
  noticeListeners.forEach((l) => l(full));
}

export function subscribeOfflineNotices(listener: (notice: OfflineNotice) => void): () => void {
  noticeListeners.add(listener);
  return () => noticeListeners.delete(listener);
}

/**
 * Événement envoyé quand les données doivent être relues : retour du réseau
 * après un affichage depuis le cache, ou modifications hors ligne envoyées.
 */
export const OFFLINE_RESYNC_EVENT = 'quantro:offline-resync';

export function requestResync() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OFFLINE_RESYNC_EVENT));
}
