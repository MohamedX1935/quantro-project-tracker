import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { MorphButton } from '@/components/MorphButton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { QuantroBrand } from '@/components/QuantroMark';
import SignaturePad, { type SignaturePadHandle } from '@/components/SignaturePad';
import { usePageTitle } from '@/hooks/usePageTitle';
import { describeDbError } from '@/lib/dbErrors';
import {
  buildContactLinks,
  DECISION_LABELS,
  DECISIONS_BY_PURPOSE,
  decisionNeedsComment,
  RECEPTION_CHANNEL_LABELS,
  type ReceptionChannel,
  type ReceptionDecision,
  type ReceptionPurpose,
} from '@/lib/reception';
import { parseTechnicalReadings, type TechnicalReadingItem } from '@/lib/sectorPacks';
import { LegalLinks } from '@/pages/legal/LegalLinks';
import { FileCheck2, MessageCircle, PenLine, Phone, Upload, X } from 'lucide-react';

interface ReceptionData {
  purpose: ReceptionPurpose;
  expires_at: string;
  already_answered: boolean;
  answer: {
    decision: ReceptionDecision;
    signer_name: string;
    received_at: string;
    reception_channel?: ReceptionChannel | null;
    has_signature?: boolean;
    has_stamped_scan?: boolean;
    stamped_scan_name?: string | null;
  } | null;
  organization: { name: string | null; legal_name: string | null; brand_color: string | null; phone?: string | null } | null;
  project: {
    name: string;
    client_name: string | null;
    location: string | null;
    po_number: string | null;
    client_contact_name?: string | null;
  };
  task_title: string;
  report: {
    reference_code: string | null;
    summary: string | null;
    delivery_status: string;
    difficulties: string | null;
    recommendations: string | null;
    time_spent?: number | null;
    arrival_time?: string | null;
    departure_time?: string | null;
    technical_readings?: unknown;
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

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(blob);
  });

const prepareStampedScanDataUrl = async (file: File): Promise<string> => {
  if (file.type === 'application/pdf') {
    if (file.size > 1_500_000) {
      throw new Error('Le fichier PDF dépasse 1,5 Mo. Compressez-le ou prenez une photo du PV tamponné.');
    }
    return blobToDataUrl(file);
  }
  if (file.type.startsWith('image/')) {
    const rawUrl = await blobToDataUrl(file);
    return new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1500;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Traitement d’image indisponible sur ce navigateur.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        if (compressed.length > 2_100_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.65));
        } else {
          resolve(compressed);
        }
      };
      img.onerror = () => reject(new Error('Impossible de lire cette image.'));
      img.src = rawUrl;
    });
  }
  throw new Error('Format non supporté. Utilisez une photo (JPG, PNG) ou un fichier PDF.');
};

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
  const [channel, setChannel] = useState<ReceptionChannel>('client_remote_link');
  const sigPadRef = useRef<SignaturePadHandle | null>(null);
  const [hasSig, setHasSig] = useState(false);
  const [stampedScanDataUrl, setStampedScanDataUrl] = useState<string | null>(null);
  const [stampedScanName, setStampedScanName] = useState<string | null>(null);
  const [processingScan, setProcessingScan] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const [done, setDone] = useState<{
    received_at: string;
    decision: ReceptionDecision;
    channel: ReceptionChannel;
  } | null>(null);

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
      const parsed = result as unknown as ReceptionData;
      setData(parsed);
      if (parsed.project?.client_contact_name) {
        setSignerName((prev) => (prev.trim() ? prev : parsed.project.client_contact_name || ''));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleStampedScanSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setProcessingScan(true);
    try {
      const dataUrl = await prepareStampedScanDataUrl(file);
      setStampedScanDataUrl(dataUrl);
      setStampedScanName(file.name.slice(0, 180));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Fichier invalide.');
    } finally {
      setProcessingScan(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !decision) return setFormError('Choisissez votre réponse.');
    if (signerName.trim().length < 2) return setFormError('Indiquez votre nom.');
    if (decisionNeedsComment(decision) && !comment.trim())
      return setFormError('Précisez vos réserves ou le motif.');
    if (channel === 'wet_stamp_upload' && !stampedScanDataUrl)
      return setFormError('Joignez la photo ou le scan PDF du PV tamponné au cachet humide.');
    if (!consent) return setFormError('Cochez la case de confirmation.');

    setFormError(null);
    setSubmitting(true);

    let signatureDataUrl: string | null = null;
    if (channel === 'client_remote_link' && hasSig && sigPadRef.current && !sigPadRef.current.isEmpty()) {
      const blob = await sigPadRef.current.toPngBlob();
      if (blob) {
        signatureDataUrl = await blobToDataUrl(blob);
      }
    }

    const { data: result, error } = await supabase.rpc('submit_reception_v2', {
      p_token: token,
      p_decision: decision,
      p_signer_name: signerName.trim(),
      p_signer_role: signerRole.trim() || null,
      p_signer_email: signerEmail.trim() || null,
      p_comment: comment.trim() || null,
      p_consent: consent,
      p_signature_data_url: signatureDataUrl,
      p_stamped_scan_data_url: channel === 'wet_stamp_upload' ? stampedScanDataUrl : null,
      p_stamped_scan_name: channel === 'wet_stamp_upload' ? stampedScanName : null,
      p_channel: channel,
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
    window.setTimeout(() => setDone({ received_at: r.received_at, decision, channel }), 650);
  };

  const brand = data?.organization?.brand_color || '#C84B31';
  const r = data?.report;
  const technicalReadings: TechnicalReadingItem[] = r?.technical_readings
    ? parseTechnicalReadings(r.technical_readings)
    : [];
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
                {(r.arrival_time || r.departure_time || r.time_spent) && (
                  <div>
                    <dt className="text-[#6E6963]">Horaires / Durée</dt>
                    <dd className="font-mono text-xs">
                      {r.arrival_time && r.departure_time
                        ? `${r.arrival_time} → ${r.departure_time}`
                        : r.arrival_time || r.departure_time || ''}
                      {r.time_spent ? `${r.arrival_time || r.departure_time ? ' · ' : ''}${r.time_spent} h` : ''}
                    </dd>
                  </div>
                )}
              </dl>
              {r.summary && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[#44403B]">{r.summary}</p>}
              {technicalReadings.length > 0 && (
                <div className="mt-4 overflow-x-auto rounded-[5px] border border-[#E3DFD7]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF9F6] font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                      <tr>
                        <th className="px-3 py-2">Paramètre / Équipement</th>
                        <th className="px-3 py-2">Valeur / Mesure</th>
                        <th className="px-3 py-2">N° Série / Réf.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6]">
                      {technicalReadings.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5 font-medium text-[#181715]">{item.label || '—'}</td>
                          <td className="px-3 py-1.5 font-mono text-[#44403B]">
                            {item.value || '—'}{item.unit ? ` ${item.unit}` : ''}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-[#6E6963]">{item.reference_sn || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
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
                {(done?.channel || data.answer?.reception_channel) && (
                  <p className="mt-2 font-mono text-[11px] text-[#1E5641]/85">
                    Canal certifié :{' '}
                    {RECEPTION_CHANNEL_LABELS[(done?.channel ?? data.answer?.reception_channel) as ReceptionChannel] ??
                      RECEPTION_CHANNEL_LABELS.client_remote_link}
                  </p>
                )}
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

                {/* Mode de visa client : Signature tactile OU Dépôt PV tamponné (Cachet humide) */}
                <div className="space-y-3 rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5">
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Visa &amp; Authentification client
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="tablist" aria-label="Mode de visa">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={channel === 'client_remote_link'}
                      onClick={() => {
                        setChannel('client_remote_link');
                        setFormError(null);
                      }}
                      className={`flex items-center justify-center gap-2 rounded-[5px] border px-3 py-2 text-xs font-medium transition-colors ${
                        channel === 'client_remote_link'
                          ? 'border-[#181715] bg-[#181715] text-[#F6F4EF]'
                          : 'border-[#D6D1C7] bg-white text-[#44403B] hover:border-[#181715]'
                      }`}
                    >
                      <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                      Signer sur mon écran
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={channel === 'wet_stamp_upload'}
                      onClick={() => {
                        setChannel('wet_stamp_upload');
                        setFormError(null);
                      }}
                      className={`flex items-center justify-center gap-2 rounded-[5px] border px-3 py-2 text-xs font-medium transition-colors ${
                        channel === 'wet_stamp_upload'
                          ? 'border-[#181715] bg-[#181715] text-[#F6F4EF]'
                          : 'border-[#D6D1C7] bg-white text-[#44403B] hover:border-[#181715]'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      Déposer le PV tamponné (Cachet humide)
                    </button>
                  </div>

                  {channel === 'client_remote_link' ? (
                    <div className="space-y-1.5">
                      <SignaturePad ref={sigPadRef} onChange={setHasSig} />
                      <p className="text-[11px] text-[#6E6963]">
                        Trace manuscrite statique non biométrique (conforme Loi 09-08 / CNDP) associée au certificat SHA-256.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-[#44403B]">
                        Si votre procédure interne exige un cachet humide de l’entreprise, photographiez ou scannez le PV tamponné (JPG, PNG ou PDF &le; 1,5 Mo).
                      </p>
                      {stampedScanDataUrl ? (
                        <div className="flex items-center justify-between gap-2 rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE] px-3 py-2 text-xs text-[#1E5641]">
                          <span className="flex min-w-0 items-center gap-1.5 font-medium">
                            <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">{stampedScanName || 'PV tamponné prêt'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setStampedScanDataUrl(null);
                              setStampedScanName(null);
                            }}
                            className="rounded p-1 hover:bg-[#CBE1D5]/60"
                            aria-label="Retirer le fichier"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[5px] border border-dashed border-[#BDB6AA] bg-white px-4 py-5 text-center text-xs text-[#6E6963] transition-colors hover:border-[#181715]">
                          <Upload className="h-5 w-5 text-[#C84B31]" aria-hidden="true" />
                          <span className="font-medium text-[#181715]">
                            {processingScan ? 'Compression en cours…' : 'Choisir une photo ou un PDF du PV tamponné'}
                          </span>
                          <span className="text-[11px]">Appareil photo mobile, JPG, PNG ou PDF</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={handleStampedScanSelect}
                            disabled={processingScan}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>
                  )}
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
