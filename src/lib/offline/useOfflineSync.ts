import { useEffect, useRef, useSyncExternalStore } from 'react';
import { countPendingChanges, flushOutbox } from './outbox';
import { OFFLINE_RESYNC_EVENT, getOfflineStatus, requestResync, setOfflineStatus, subscribeOfflineStatus } from './status';

let started = false;

/** Écoute le réseau une seule fois pour toute l'application et envoie les modifications au retour. */
function startOfflineSync() {
  if (started || typeof window === 'undefined') return;
  started = true;

  window.addEventListener('online', () => {
    const wasShowingCache = getOfflineStatus().cachedSince !== null;
    setOfflineStatus({ online: true });
    void flushOutbox().finally(() => {
      if (wasShowingCache) requestResync();
    });
  });
  window.addEventListener('offline', () => setOfflineStatus({ online: false }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushOutbox();
  });
}

/** État du mode hors ligne (réseau, cache affiché, modifications en attente). */
export function useOfflineSync() {
  useEffect(() => {
    startOfflineSync();
    void countPendingChanges().then((pending) => {
      if (pending > 0) void flushOutbox();
    });
  }, []);
  return useSyncExternalStore(subscribeOfflineStatus, getOfflineStatus, getOfflineStatus);
}

/** Relance un chargement quand le réseau revient ou que des modifications hors ligne ont été envoyées. */
export function useRefetchOnResync(refetch: () => unknown) {
  const ref = useRef(refetch);
  ref.current = refetch;
  useEffect(() => {
    const handler = () => void ref.current();
    window.addEventListener(OFFLINE_RESYNC_EVENT, handler);
    return () => window.removeEventListener(OFFLINE_RESYNC_EVENT, handler);
  }, []);
}
