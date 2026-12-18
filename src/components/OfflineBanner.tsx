import { useEffect } from 'react';
import { CloudOff, RefreshCw, Clock } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { useOfflineSync } from '@/lib/offline/useOfflineSync';
import { subscribeOfflineNotices } from '@/lib/offline/status';

const formatSavedAt = (ms: number) => {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `aujourd’hui à ${time}` : `du ${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} à ${time}`;
};

const pendingLabel = (n: number) =>
  n === 1 ? '1 modification en attente d’envoi' : `${n} modifications en attente d’envoi`;

/**
 * Bandeau du mode hors ligne : réseau coupé, données affichées depuis le cache
 * (avec leur date), modifications gardées sur l'appareil, envoi en cours.
 * Affiche aussi les messages de synchronisation (envoi terminé, conflit, refus).
 */
export function OfflineBanner() {
  const { online, cachedSince, pending, syncing } = useOfflineSync();

  useEffect(
    () =>
      subscribeOfflineNotices((notice) =>
        toast({ title: notice.title, description: notice.description, variant: notice.variant }),
      ),
    [],
  );

  let icon = <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  let text: string | null = null;

  if (syncing) {
    icon = <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />;
    text = 'Envoi de vos modifications faites hors ligne…';
  } else if (!online) {
    const parts = ['Hors ligne'];
    if (cachedSince !== null) parts.push(`données ${formatSavedAt(cachedSince)}`);
    parts.push(pending > 0 ? pendingLabel(pending) : 'vos saisies sont gardées sur l’appareil');
    text = `${parts.join(' · ')}. Tout part automatiquement au retour du réseau.`;
  } else if (cachedSince !== null) {
    icon = <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    text = `Réseau lent · données ${formatSavedAt(cachedSince)}, mise à jour en cours.`;
  } else if (pending > 0) {
    icon = <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    text = `${pendingLabel(pending)}. Nouvel essai automatique.`;
  }

  if (!text) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 border-b border-[#EAD4B0] bg-[#FDF4E7] px-4 py-2 text-center text-xs font-medium text-[#9A5B13]"
    >
      {icon}
      <span>{text}</span>
    </div>
  );
}
