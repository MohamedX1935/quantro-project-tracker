import { CloudOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useOfflineSync } from '@/lib/offline/useOfflineSync';

/** Indicateur discret de la synchronisation hors ligne (affiché seulement si elle est active). */
export function OfflineSyncBadge({ className }: { className?: string }) {
  const { enabled, status, daysLeft } = useOfflineSync();
  if (!enabled || !status) return null;

  let icon = <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />;
  let label = 'Synchronisation…';
  if (!status.connected && status.hasSynced) {
    icon = <CloudOff className="h-3.5 w-3.5" aria-hidden />;
    label = daysLeft > 0 ? `Hors ligne · encore ${daysLeft} j` : 'Hors ligne · reconnexion requise';
  } else if (status.connected && status.hasSynced && !status.dataFlowStatus.uploading) {
    icon = <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />;
    label = 'Données disponibles hors ligne';
  }

  return (
    <p role="status" aria-live="polite" className={className} title={status.lastSyncedAt ? `Dernière synchro : ${status.lastSyncedAt.toLocaleString('fr-FR')}` : undefined}>
      {icon}
      <span>{label}</span>
    </p>
  );
}
