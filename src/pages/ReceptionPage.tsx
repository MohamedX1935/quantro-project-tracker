import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { MorphButton } from '@/components/MorphButton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { QuantroBrand } from '@/components/QuantroMark';
import { usePageTitle } from '@/hooks/usePageTitle';
import { describeDbError } from '@/lib/dbErrors';
import {
  buildContactLinks,
  DECISION_LABELS,
  DECISIONS_BY_PURPOSE,
  decisionNeedsComment,
  type ReceptionDecision,
  type ReceptionPurpose,
} from '@/lib/reception';
import { LegalLinks } from '@/pages/legal/LegalLinks';
import { MessageCircle, Phone } from 'lucide-react';

interface ReceptionData {
  purpose: ReceptionPurpose;
  expires_at: string;
  already_answered: boolean;
  answer: { decision: ReceptionDecision; signer_name: string; received_at: string } | null;
  organization: { name: string | null; legal_name: string | null; brand_color: string | null; phone?: string | null } | null;
  project: { name: string; client_name: string | null; location: string | null; po_number: string | null };
  task_title: string;
  report: {
    reference_code: string | null;
    summary: string | null;
    delivery_status: string;
    difficulties: string | null;
    recommendations: string | null;
    completed_at: string;
    validated_at: string | null;
    integrity_sha256: string | null;
    sealed_at: string | null;
    reserve_lifted_at: string | null;
    reserve_lift_note: string | null;
    technician: string | null;
  };
}

const DELIVERY_LABELS: Record<string, string> = {
  conforme: 'Conforme',
  avec_reserves: 'Avec réserves',
  partiel: 'Partiel',
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR') : '—');

/** Page publique ouverte par le client depuis le lien reçu (aucun compte requis). */
const ReceptionPage = () => {
  const { token = '' } = useParams();
  usePageTitle('Réception client');
  const [data, setData] = useState<ReceptionData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decision, setDecision] = useState<ReceptionDecision | null>(null);
  const [signerName, setSignerName] = useState('');
  const [signerRole, setSignerRole] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [comment, setComment] = useState('');
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const [done, setDone] = useState<{ received_at: string; decision: ReceptionDecision } | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('get_reception', { p_token: token }).then(({ data: result, error }) => {
      if (cancelled) return;
      if (error || !result) {
        setLoadError(
          error?.code === '54000'
            ? describeDbError(error)
            : 'Ce lien est invalide, a expiré ou a été remplacé. Demandez un nouveau lien à votre interlocuteur.'
        );
        return;
      }
      setData(result as unknown as ReceptionData);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !decision) return setFormError('Choisissez votre réponse.');
    if (signerName.trim().length < 2) return setFormError('Indiquez votre nom.');
    if (decisionNeedsComment(decision) && !comment.trim())
      return setFormError('Précisez vos réserves ou le motif.');
    if (!consent) return setFormError('Cochez la case de confirmation.');
    setFormError(null);
    setSubmitting(true);
    const { data: result, error } = await supabase.rpc('submit_reception', {
      p_token: token,
      p_decision: decision,
      p_signer_name: signerName.trim(),
      p_signer_role: signerRole.trim() || null,
      p_signer_email: signerEmail.trim() || null,
      p_comment: comment.trim() || null,
      p_consent: consent,
    });
    setSubmitting(false);
    if (error) {
      setFormError(
        error.code === '23505' ? 'Une réponse a déjà été enregistrée pour ce lien.' : describeDbError(error)
      );
      return;
    }
    const r = result as unknown as { received_at: string };
    // Le bouton affiche « Réponse envoyée » un instant avant l'accusé de réception
    setJustSent(true);
    window.setTimeout(() => setDone({ received_at: r.received_at, decision }), 650);
  };

  const brand = data?.organization?.brand_color || '#C84B31';
  const r = data?.report;
  const contact = buildContactLinks(data?.organization?.phone, r?.reference_code);

  return (
    <div className={`min-h-screen bg-[#F6F4EF] px-4 py-8 text-[#181715] ${contact ? 'pb-28 sm:pb-8' : ''}`}>
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex items-center justify-between">
          <QuantroBrand variant="light" />
          <div className="flex items-center gap-3">
            {data?.organization?.name && (
              <span className="text-sm font-medium" style={{ color: brand }}>
                {data.organization.name}
              </span>
            )}
            {contact && (
              <a
                href={contact.tel}
                className="hidden items-center gap-1.5 rounded-[5px] bg-[#181715] px-3 py-1.5 text-xs font-medium text-[#F6F4EF] transition-colors hover:bg-[#C84B31] sm:inline-flex"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {contact.display}
              </a>
            )}
          </div>
        </header>

        {!data && !loadError && (
          <main>
            <p role="status" className="py-12 text-center text-sm text-[#6E6963]">
              Chargement du document…
            </p>
          </main>
        )}

        {loadError && (
          <main>
            <div role="alert" className="rounded-[6px] border border-[#E8B4A8] bg-white p-6">
              <h1 className="font-display text-xl font-semibold">Lien indisponible</h1>
              <p className="mt-2 text-sm text-[#6E6963]">{loadError}</p>
            </div>
          </main>
        )}

        {data && r && (
          <main className="space-y-5">
            <section className="rounded-[6px] border border-[#DDD8CE] bg-white p-6">
              <p className="font-mono text-xs uppercase tracking-[0.14em]" style={{ color: brand }}>
                {data.purpose === 'pv' ? 'Procès-verbal d’intervention' : 'Levée des réserves'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-semibold">{data.project.name}</h1>
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div><dt className="text-[#6E6963]">Intervention</dt><dd>{data.task_title}</dd></div>
                <div><dt className="text-[#6E6963]">Référence</dt><dd className="font-mono">{r.reference_code ?? '—'}</dd></div>
                {data.project.client_name && <div><dt className="text-[#6E6963]">Client</dt><dd>{data.project.client_name}</dd></div>}
                {data.project.po_number && <div><dt className="text-[#6E6963]">N° BC / marché</dt><dd>{data.project.po_number}</dd></div>}
                {data.project.location && <div><dt className="text-[#6E6963]">Site</dt><dd>{data.project.location}</dd></div>}
                <div><dt className="text-[#6E6963]">Résultat</dt><dd>{DELIVERY_LABELS[r.delivery_status] ?? r.delivery_status}</dd></div>
                <div><dt className="text-[#6E6963]">Réalisé le</dt><dd>{fmt(r.completed_at)}{r.technician ? ` · ${r.technician}` : ''}</dd></div>
                <div><dt className="text-[#6E6963]">Validé le</dt><dd>{fmt(r.validated_at)}</dd></div>
              </dl>
              {r.summary && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[#44403B]">{r.summary}</p>}
              {r.difficulties && (
                <p className="mt-3 whitespace-pre-wrap text-sm text-[#44403B]"><strong>Réserves / difficultés : </strong>{r.difficulties}</p>
              )}
              {data.purpose === 'levee_reserves' && r.reserve_lift_note && (
                <p className="mt-3 whitespace-pre-wrap rounded-[5px] bg-[#EAF3EE] p-3 text-sm text-[#1E5641]">
                  <strong>Correction réalisée le {fmt(r.reserve_lifted_at)} : </strong>{r.reserve_lift_note}
                </p>
              )}
              {r.integrity_sha256 && (
                <p className="mt-4 break-all font-mono text-[10.5px] text-[#8E8982]">
                  Empreinte SHA-256 du document scellé le {fmt(r.sealed_at)} : {r.integrity_sha256}
                </p>
              )}
            </section>

            {(done || data.already_answered) ? (
              <section role="status" className="rounded-[6px] border border-[#CBE1D5] bg-[#EAF3EE] p-6">
                <h2 className="font-display text-lg font-semibold text-[#1E5641]">Réponse enregistrée</h2>
                <p className="mt-1 text-sm text-[#1E5641]">
                  {DECISION_LABELS[(done?.decision ?? data.answer?.decision) as ReceptionDecision]}
                  {data.answer?.signer_name && !done ? ` par ${data.answer.signer_name}` : ''} le{' '}
                  {fmt(done?.received_at ?? data.answer?.received_at ?? null)}.
                  Ce lien ne peut plus être utilisé.
                </p>
              </section>
            ) : (
              <form onSubmit={submit} className="space-y-4 rounded-[6px] border border-[#DDD8CE] bg-white p-6">
                <h2 className="font-display text-lg font-semibold">Votre réponse</h2>
                <fieldset className="space-y-2">
                  <legend className="sr-only">Décision</legend>
                  {DECISIONS_BY_PURPOSE[data.purpose].map((d) => (
                    <label key={d} className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="decision"
                        value={d}
                        checked={decision === d}
                        onChange={() => setDecision(d)}
                      />
                      {DECISION_LABELS[d]}
                    </label>
                  ))}
                </fieldset>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="signer-name">Nom et prénom *</Label>
                    <Input id="signer-name" autoComplete="name" value={signerName} onChange={(e) => setSignerName(e.target.value)} maxLength={120} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signer-role">Fonction</Label>
                    <Input id="signer-role" autoComplete="organization-title" value={signerRole} onChange={(e) => setSignerRole(e.target.value)} maxLength={120} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="signer-email">E-mail (pour garder une trace)</Label>
                    <Input id="signer-email" type="email" autoComplete="email" value={signerEmail} onChange={(e) => setSignerEmail(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comment">
                    Commentaire{decision && decisionNeedsComment(decision) ? ' *' : ''}
                  </Label>
                  <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} rows={3} />
                </div>
                <label className="flex items-start gap-2 text-sm text-[#44403B]">
                  <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  Je confirme avoir pris connaissance de ce document et être habilité(e) à répondre. Ma réponse est
                  horodatée par le serveur et rattachée à l’empreinte du document ci-dessus.
                </label>
                {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
                <MorphButton
                  type="submit"
                  state={submitting ? 'loading' : justSent ? 'success' : 'idle'}
                  loadingLabel="Envoi…"
                  successLabel="Réponse envoyée"
                  className="w-full"
                >
                  Envoyer ma réponse
                </MorphButton>
                <p className="text-xs text-[#8E8982]">Lien valable jusqu’au {fmt(data.expires_at)}.</p>
              </form>
            )}
          </main>
        )}
        <footer><LegalLinks /></footer>
      </div>

      {contact && (
        /* Sur mobile, appeler ou écrire à l'entreprise reste toujours à un pouce */
        <nav
          aria-label="Contacter l’entreprise"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DDD8CE] bg-[#F6F4EF]/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:hidden"
        >
          <div className="mx-auto flex max-w-2xl gap-2">
            <a
              href={contact.tel}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-[5px] bg-[#181715] py-3 text-sm font-medium text-[#F6F4EF] transition-transform active:scale-[0.97]"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              Appeler
            </a>
            <a
              href={contact.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-[5px] border border-[#1E5641] bg-white py-3 text-sm font-medium text-[#1E5641] transition-transform active:scale-[0.97]"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              WhatsApp
            </a>
          </div>
        </nav>
      )}
    </div>
  );
};

export default ReceptionPage;
