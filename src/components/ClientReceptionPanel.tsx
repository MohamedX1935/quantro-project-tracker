import { useCallback, useEffect, useState } from 'react';
import { Copy, Link2, Mail, Ban } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { reportDbError } from '@/lib/dbErrors';
import {
  buildReceptionUrl,
  DECISION_LABELS,
  RESERVE_STATUS_LABELS,
  reserveStatus,
  type ClientReception,
  type ReceptionPurpose,
} from '@/lib/reception';
import type { TaskReport } from '@/hooks/useTaskReports';
import { useOrganization } from '@/contexts/OrganizationContext';

interface TokenRow {
  id: string;
  purpose: ReceptionPurpose;
  recipient_email: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

const PURPOSE_LABELS: Record<ReceptionPurpose, string> = {
  pv: 'Réception du PV',
  levee_reserves: 'Visa de levée des réserves',
};

const tokenState = (t: TokenRow) =>
  t.used_at ? 'Répondu' : t.revoked_at ? 'Révoqué' : new Date(t.expires_at) < new Date() ? 'Expiré' : 'Actif';

/**
 * Liens de réception client (chef de projet / Super-Admin) : création, copie, révocation et réponses.
 * Le lien en clair n'est affiché qu'une fois, juste après sa création.
 */
export const ClientReceptionPanel = ({ report, onChanged }: { report: TaskReport; onChanged?: () => void }) => {
  const { organization } = useOrganization();
  const mode = organization?.reception_mode ?? 'souple';
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [freshLink, setFreshLink] = useState<{ purpose: ReceptionPurpose; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const receptions: ClientReception[] = report.client_receptions ?? [];

  const loadTokens = useCallback(async () => {
    const { data, error } = await supabase
      .from('reception_tokens')
      .select('id, purpose, recipient_email, created_at, expires_at, used_at, revoked_at')
      .eq('report_id', report.id)
      .order('created_at', { ascending: false });
    if (!error) setTokens((data ?? []) as TokenRow[]);
  }, [report.id]);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  const canSendPv = report.review_status === 'valide';
  const canSendLift = report.delivery_status === 'avec_reserves' && Boolean(report.reserve_lifted_at);
  const status = reserveStatus(report, receptions, mode);

  const createLink = async (purpose: ReceptionPurpose) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('create_reception_link', {
      p_report_id: report.id,
      p_purpose: purpose,
      p_valid_days: 7,
      p_recipient_email: report.client_signer_email ?? null,
    });
    setBusy(false);
    if (error || !data?.[0]) {
      reportDbError('Lien non créé', error);
      return;
    }
    setFreshLink({ purpose, url: buildReceptionUrl(data[0].token) });
    loadTokens();
  };

  const revoke = async (id: string) => {
    const { error } = await supabase
      .from('reception_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return reportDbError('Révocation impossible', error);
    toast({ title: 'Lien révoqué', description: 'Le client ne pourra plus l’utiliser.' });
    loadTokens();
    onChanged?.();
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Lien copié', description: 'Collez-le dans votre e-mail ou votre message au client.' });
    } catch {
      toast({ title: 'Copie impossible', description: 'Sélectionnez le lien et copiez-le manuellement.' });
    }
  };

  const mailto = (url: string, purpose: ReceptionPurpose) => {
    const subject = `${PURPOSE_LABELS[purpose]} · ${report.reference_code ?? ''}`.trim();
    const body = `Bonjour,\n\nMerci de consulter et de confirmer ${
      purpose === 'pv' ? 'la réception de notre intervention' : 'la levée des réserves'
    } à l'adresse suivante (lien personnel, valable 7 jours) :\n${url}\n\nCordialement,\n${organization?.name ?? ''}`;
    return `mailto:${report.client_signer_email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <section aria-labelledby="client-reception-title" className="space-y-3 rounded-[6px] border border-[#DDD8CE] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="client-reception-title" className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
          <Link2 className="h-4 w-4 text-[#C84B31]" />
          Lien de réception client
        </h4>
        {report.delivery_status === 'avec_reserves' && (
          <Badge variant="outline" className="rounded-[4px] text-[10.5px]">
            {RESERVE_STATUS_LABELS[status]}
            {mode === 'strict' ? ' · mode strict' : ''}
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!canSendPv || busy} onClick={() => createLink('pv')}
          title={canSendPv ? undefined : 'Disponible une fois le PV validé'}>
          Envoyer le PV au client
        </Button>
        {report.delivery_status === 'avec_reserves' && (
          <Button type="button" size="sm" variant="outline" disabled={!canSendLift || busy} onClick={() => createLink('levee_reserves')}
            title={canSendLift ? undefined : 'Enregistrez d’abord la levée des réserves'}>
            Faire viser la levée des réserves
          </Button>
        )}
      </div>

      {freshLink && (
        <div role="status" className="space-y-2 rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE] p-3 text-xs">
          <p className="font-medium text-[#1E5641]">
            Lien créé. Il ne sera plus affiché ensuite : copiez-le maintenant.
          </p>
          <code className="block select-all break-all rounded bg-white px-2 py-1.5 font-mono">{freshLink.url}</code>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => copy(freshLink.url)}>
              <Copy className="mr-1.5 h-3.5 w-3.5" /> Copier
            </Button>
            <Button type="button" size="sm" variant="outline" asChild>
              <a href={mailto(freshLink.url, freshLink.purpose)}>
                <Mail className="mr-1.5 h-3.5 w-3.5" /> Préparer l’e-mail
              </a>
            </Button>
          </div>
        </div>
      )}

      {receptions.length > 0 && (
        <ul className="space-y-1.5 text-xs">
          {receptions.map((r) => (
            <li key={r.id} className="rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-2.5">
              <span className="font-medium">{DECISION_LABELS[r.decision]}</span> · {r.signer_name}
              {r.signer_role ? ` (${r.signer_role})` : ''} · {new Date(r.received_at).toLocaleString('fr-FR')}
              {r.comment && <p className="mt-1 whitespace-pre-wrap text-[#44403B]">« {r.comment} »</p>}
              {r.report_integrity_sha256 && (
                <p className="mt-1 break-all font-mono text-[10px] text-[#8E8982]">
                  Version acceptée : {r.report_integrity_sha256}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {tokens.length > 0 && (
        <details className="text-xs text-[#6E6963]">
          <summary className="cursor-pointer">Historique des liens ({tokens.length})</summary>
          <ul className="mt-2 space-y-1">
            {tokens.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {PURPOSE_LABELS[t.purpose]} · créé le {new Date(t.created_at).toLocaleDateString('fr-FR')} ·{' '}
                  {tokenState(t)}
                </span>
                {tokenState(t) === 'Actif' && (
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => revoke(t.id)}>
                    <Ban className="mr-1 h-3 w-3" /> Révoquer
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
