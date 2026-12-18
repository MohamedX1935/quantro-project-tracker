import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { canUseLocalData, getOfflineState, openOfflineDb, subscribeOfflineState, type OfflineState } from './db';
import { offlineDaysLeft, readOfflineLicense } from './license';

/** État de la synchronisation hors ligne pour l'utilisateur connecté. */
export function useOfflineSync() {
  const { user } = useAuth();
  const [state, setState] = useState<OfflineState>(getOfflineState());

  useEffect(() => subscribeOfflineState(setState), []);

  useEffect(() => {
    if (!user) return;
    openOfflineDb(user.id, user.role).catch((err) => {
      console.warn('Synchronisation hors ligne indisponible', err);
    });
  }, [user]);

  const license = user ? readOfflineLicense(user.id) : null;
  return {
    enabled: Boolean(state.db),
    db: state.db,
    status: state.status,
    useLocal: canUseLocalData(state),
    daysLeft: offlineDaysLeft(license),
  };
}
