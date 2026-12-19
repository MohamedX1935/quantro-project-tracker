/** Lien de réception client : libellés, statut des réserves et construction de l'URL. */

export type ReceptionPurpose = 'pv' | 'levee_reserves';
export type ReceptionDecision =
  | 'accepte'
  | 'accepte_avec_reserves'
  | 'refuse'
  | 'reserves_levees'
  | 'reserves_maintenues';

export type ReceptionChannel = 'client_remote_link' | 'wet_stamp_upload';

export interface ClientReception {
  id: string;
  report_id: string;
  purpose: ReceptionPurpose;
  decision: ReceptionDecision;
  signer_name: string;
  signer_role: string | null;
  signer_email: string | null;
  comment: string | null;
  signature_data_url?: string | null;
  stamped_scan_data_url?: string | null;
  stamped_scan_name?: string | null;
  reception_channel?: ReceptionChannel | string | null;
  report_integrity_sha256: string | null;
  received_at: string;
  user_agent?: string | null;
}

export const RECEPTION_CHANNEL_LABELS: Record<string, string> = {
  client_remote_link: 'Terminal personnel du client (Lien certifié Direction)',
  wet_stamp_upload: 'Dépôt du PV tamponné au cachet humide (Lien certifié Direction)',
  technician_device: 'Terminal de l’intervenant sur site',
};

export const DECISION_LABELS: Record<ReceptionDecision, string> = {
  accepte: 'Réception acceptée',
  accepte_avec_reserves: 'Acceptée avec réserves',
  refuse: 'Réception refusée',
  reserves_levees: 'Réserves levées par le client',
  reserves_maintenues: 'Réserves maintenues par le client',
};

export const DECISIONS_BY_PURPOSE: Record<ReceptionPurpose, ReceptionDecision[]> = {
  pv: ['accepte', 'accepte_avec_reserves', 'refuse'],
  levee_reserves: ['reserves_levees', 'reserves_maintenues'],
};

/** Une réponse négative exige un commentaire (même règle que la base). */
export const decisionNeedsComment = (d: ReceptionDecision) =>
  d === 'accepte_avec_reserves' || d === 'refuse' || d === 'reserves_maintenues';

export type ReserveStatus =
  | 'aucune'
  | 'en_cours'
  | 'correction_soumise'
  | 'levees'
  | 'levees_par_client'
  | 'maintenues_par_client';

export const RESERVE_STATUS_LABELS: Record<ReserveStatus, string> = {
  aucune: 'Sans réserve',
  en_cours: 'Réserves en cours',
  correction_soumise: 'Correction soumise · en attente visa client',
  levees: 'Réserves levées',
  levees_par_client: 'Levées par le client',
  maintenues_par_client: 'Maintenues par le client',
};

/**
 * Statut des réserves d'un PV.
 * Mode souple (défaut) : comportement historique, la levée par le chef de projet suffit.
 * Mode strict : la levée n'est acquise qu'après le visa du client via le lien de réception.
 */
export function reserveStatus(
  report: { delivery_status: string; reserve_lifted_at: string | null },
  receptions: Pick<ClientReception, 'purpose' | 'decision' | 'received_at'>[],
  mode: 'souple' | 'strict' = 'souple'
): ReserveStatus {
  if (report.delivery_status !== 'avec_reserves') return 'aucune';
  if (!report.reserve_lifted_at) return 'en_cours';

  const latest = receptions
    .filter((r) => r.purpose === 'levee_reserves' && r.received_at >= report.reserve_lifted_at!)
    .sort((a, b) => b.received_at.localeCompare(a.received_at))[0];
  if (latest?.decision === 'reserves_levees') return 'levees_par_client';
  if (latest?.decision === 'reserves_maintenues') return 'maintenues_par_client';
  return mode === 'strict' ? 'correction_soumise' : 'levees';
}

export const isReserveSettled = (s: ReserveStatus) =>
  s === 'aucune' || s === 'levees' || s === 'levees_par_client';

/** Adresse web publique (dans l'application mobile, window.location vaut https://localhost). */
export const publicAppOrigin = (): string =>
  (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.replace(/\/$/, '') || window.location.origin;

export function buildReceptionUrl(token: string, origin = publicAppOrigin()): string {
  return `${origin}/reception/${token}`;
}

/**
 * Liens « Appeler » et « WhatsApp » vers l'entreprise depuis la page de réception.
 * Numéros marocains acceptés sous les formes 06…, 05…, +212…, 00212….
 * Renvoie null si le numéro est absent ou inexploitable.
 */
export function buildContactLinks(
  phone: string | null | undefined,
  reference?: string | null
): { tel: string; whatsapp: string; display: string } | null {
  const raw = (phone || '').trim();
  let digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) digits = `212${digits.slice(1)}`;
  if (digits.length < 9 || digits.length > 15) return null;
  const text = reference ? `Bonjour, je vous contacte au sujet du document ${reference}.` : 'Bonjour,';
  return {
    tel: `tel:+${digits}`,
    whatsapp: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
    display: raw,
  };
}

/**
 * Construit un lien WhatsApp pré-adressé vers le contact officiel du client (verrouillé sur le projet)
 * pour lui transmettre directement le lien de réception / levée de réserves.
 */
export function buildClientReceptionWhatsAppUrl(params: {
  phone?: string | null;
  url: string;
  purpose: ReceptionPurpose;
  referenceCode?: string | null;
  projectName?: string | null;
  organizationName?: string | null;
  recipientName?: string | null;
}): string {
  const raw = (params.phone || '').trim();
  let digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) digits = `212${digits.slice(1)}`;
  const validPhone = digits.length >= 9 && digits.length <= 15 ? digits : '';

  const action =
    params.purpose === 'pv'
      ? 'consulter et signer la réception de notre intervention'
      : 'vérifier et confirmer la levée des réserves';

  const lines = [
    `Bonjour${params.recipientName ? ` ${params.recipientName}` : ''},`,
    '',
    `Merci de ${action}${params.projectName ? ` (${params.projectName})` : ''}${
      params.referenceCode ? ` — Réf. *${params.referenceCode}*` : ''
    } via ce lien sécurisé (sans compte, valable 7 jours) :`,
    params.url,
    '',
    `Cordialement,`,
    params.organizationName || 'Direction',
  ];

  const base = validPhone ? `https://wa.me/${validPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`;
}
