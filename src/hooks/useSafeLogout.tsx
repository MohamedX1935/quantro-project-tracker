import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import ConfirmDialog from '@/components/ConfirmDialog';
import { listOfflineDraftTaskIds, purgeOfflineDrafts } from '@/lib/offlineDraftStore';
import { closeOfflineDb, getOfflineState } from '@/lib/offline/db';

/**
 * Déconnexion qui protège les brouillons hors ligne : s'il reste des rapports non envoyés,
 * on prévient avant de les effacer de l'appareil (appareil partagé sur chantier).
 */
export function useSafeLogout() {
  const { user, logout } = useAuth();
  const [pendingDrafts, setPendingDrafts] = useState(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const finishLogout = async () => {
    setIsLoggingOut(true);
    try {
      if (user) await purgeOfflineDrafts(user.id);
      await closeOfflineDb({ clear: true }).catch(() => undefined);
      await logout();
    } finally {
      setIsLoggingOut(false);
      setPendingDrafts(0);
    }
  };

  const requestLogout = async () => {
    const drafts = user ? await listOfflineDraftTaskIds(user.id) : [];
    const offlineDb = getOfflineState().db;
    const queued = offlineDb ? (await offlineDb.getUploadQueueStats().catch(() => ({ count: 0 }))).count : 0;
    if (drafts.length + queued > 0) {
      setPendingDrafts(drafts.length + queued);
      return;
    }
    await finishLogout();
  };

  const logoutDialog = (
    <ConfirmDialog
      open={pendingDrafts > 0}
      onOpenChange={(o) => {
        if (!o) setPendingDrafts(0);
      }}
      title="Travail non envoyé sur cet appareil"
      description={`${pendingDrafts} modification(s) ou rapport(s) enregistré(s) hors ligne n'ont pas encore été envoyés. Si vous vous déconnectez, ils seront supprimés de cet appareil. Annulez pour les envoyer d'abord.`}
      confirmLabel="Supprimer et se déconnecter"
      cancelLabel="Annuler"
      variant="destructive"
      isLoading={isLoggingOut}
      onConfirm={finishLogout}
    />
  );

  return { requestLogout, logoutDialog };
}
