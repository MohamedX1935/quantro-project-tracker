import type { TaskReport } from '@/hooks/useTaskReports';
import type { WhiteLabelBranding } from '@/contexts/OrganizationContext';
import {
  DELIVERY_META,
  REVIEW_META,
  type DeliveryStatus,
  type ReportAttachment,
  type ReportChecklistItem,
  type ReviewStatus,
} from '@/lib/reportFormatters';
import type { TechnicalReadingItem } from '@/lib/sectorPacks';

export interface PunctualGpsPosition {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface CanonicalReportHashInput {
  id?: string | null;
  reference_code?: string | null;
  task_id: string;
  employee_id?: string | null;
  summary: string;
  difficulties?: string | null;
  solutions?: string | null;
  recommendations?: string | null;
  time_spent?: number | null;
  arrival_time?: string | null;
  departure_time?: string | null;
  technical_readings?: TechnicalReadingItem[];
  quality_rating?: string | null;
  delivery_status?: DeliveryStatus | string | null;
  location?: string | null;
  checklist?: ReportChecklistItem[];
  attachments?: ReportAttachment[];
  review_status?: ReviewStatus | string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  client_signer_name?: string | null;
  client_signer_role?: string | null;
  client_signer_email?: string | null;
  client_signature_path?: string | null;
  client_signed_at?: string | null;
  client_consent_accepted?: boolean;
  signed_latitude?: number | null;
  signed_longitude?: number | null;
}

/**
 * Un rapport est considéré comme scellé (Loi 43-20 / Art. 334 C. Com.) dès lors qu'il a
 * recueilli la signature tactile du client OU le visa de validation de la direction.
 * Une fois scellé, l'export Word (.docx) éditable est verrouillé au profit du PDF scellé.
 */
export function isReportSealed(
  report: Pick<TaskReport, 'review_status' | 'client_signature_path' | 'sealed_at'>
): boolean {
  return (
    report.review_status === 'valide' ||
    Boolean(report.client_signature_path) ||
    Boolean(report.sealed_at)
  );
}

/**
 * Empreinte SHA-256 (hexadécimale) du contenu binaire d'un fichier ou d'une image.
 * Calculée avant l'envoi, elle est scellée avec le PV par la base de données.
 */
export async function sha256OfBlob(blob: Blob): Promise<string> {
  const buffer =
    typeof blob.arrayBuffer === 'function'
      ? await blob.arrayBuffer()
      : await new Response(blob).arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Empreinte historique « quantro-pv-v2 », calculée dans le navigateur.
 * Depuis le schéma v3, le scellement est calculé par la base de données ;
 * cette fonction reste utilisée pour vérifier les PV scellés avant cette évolution.
 *
 * Calcule une empreinte cryptographique déterministe SHA-256 (Web Crypto API native)
 * sur les données probantes du rapport, ses pièces jointes et ses visas.
 */
export async function computeReportSha256(input: CanonicalReportHashInput): Promise<string> {
  const hasFieldMetrics = Boolean(
    input.arrival_time ||
      input.departure_time ||
      (input.technical_readings && input.technical_readings.length > 0)
  );

  const canonical: Record<string, unknown> = {
    schema: 'quantro-pv-v2',
    task_id: input.task_id,
    employee_id: input.employee_id || null,
    summary: (input.summary || '').trim(),
    difficulties: (input.difficulties || '').trim() || null,
    solutions: (input.solutions || '').trim() || null,
    recommendations: (input.recommendations || '').trim() || null,
    time_spent: input.time_spent !== null && input.time_spent !== undefined ? Number(input.time_spent) : null,
    quality_rating: input.quality_rating || null,
    delivery_status: input.delivery_status || 'conforme',
    location: (input.location || '').trim() || null,
    checklist: (input.checklist || []).map((c) => ({
      label: c.label.trim(),
      checked: Boolean(c.checked),
    })),
    attachments: (input.attachments || []).map((a) => ({
      name: a.name,
      path: a.path,
      size: a.size ?? null,
    })),
    review_status: input.review_status || 'en_attente',
    reviewed_by: input.reviewed_by || null,
    reviewed_at: input.reviewed_at || null,
    client_signer_name: (input.client_signer_name || '').trim() || null,
    client_signer_role: (input.client_signer_role || '').trim() || null,
    client_signer_email: (input.client_signer_email || '').trim().toLowerCase() || null,
    client_signature_path: input.client_signature_path || null,
    client_signed_at: input.client_signed_at || null,
    client_consent_accepted: Boolean(input.client_consent_accepted),
    signed_latitude:
      input.signed_latitude !== null && input.signed_latitude !== undefined
        ? Number(Number(input.signed_latitude).toFixed(6))
        : null,
    signed_longitude:
      input.signed_longitude !== null && input.signed_longitude !== undefined
        ? Number(Number(input.signed_longitude).toFixed(6))
        : null,
  };

  if (hasFieldMetrics) {
    canonical.arrival_time = input.arrival_time || null;
    canonical.departure_time = input.departure_time || null;
    canonical.technical_readings = (input.technical_readings || []).map((r) => ({
      label: r.label.trim(),
      reference_sn: r.reference_sn.trim(),
      value: r.value.trim(),
      status: r.status,
    }));
  }

  const payload = JSON.stringify(canonical);
  const bytes = new TextEncoder().encode(payload);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Capture ponctuelle et explicite (opt-in) des coordonnées GPS lors de la signature sur site.
 * Conforme CNDP Loi 09-08 : aucun suivi continu en arrière-plan.
 */
export function capturePunctualGps(): Promise<PunctualGpsPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('La géolocalisation n’est pas supportée par ce navigateur.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Number((pos.coords.accuracy || 0).toFixed(1)),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Permission de localisation refusée dans le navigateur.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Délai dépassé lors de l’acquisition du signal GPS.'));
        } else {
          reject(new Error('Position GPS momentanément indisponible.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}

function formatShortFrDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

/**
 * Génère un lien gratuit WhatsApp (wa.me) pré-formaté pour notifier instantanément
 * le client, le maître d'ouvrage ou la comptabilité avec les références du PV.
 */
export function buildWhatsAppShareUrl(
  report: TaskReport,
  branding?: WhiteLabelBranding,
  phone?: string
): string {
  const orgName = branding?.organizationName || 'Quantro';
  const refCode = report.reference_code || `QTR-${report.id.slice(0, 6).toUpperCase()}`;
  const proj = report.task?.project;
  const delivery = DELIVERY_META[report.delivery_status]?.label || report.delivery_status;
  const review = REVIEW_META[report.review_status]?.label || report.review_status;

  const lines: string[] = [
    `*${orgName}* — Procès-Verbal d’Intervention`,
    `Réf. PV : *${refCode}*`,
    `Projet : ${proj?.name || 'Non spécifié'}`,
  ];

  if (proj?.client_name) {
    lines.push(`Client : ${proj.client_name}`);
  }
  if (proj?.po_number) {
    lines.push(`N° BC / Marché : ${proj.po_number}`);
  }

  lines.push(`Prestation : ${report.task?.title || 'Intervention'}`);
  lines.push(`État de livraison : ${delivery}`);
  lines.push(`Statut : ${review}`);

  if (report.client_signer_name && report.client_signed_at) {
    const roleSuffix = report.client_signer_role ? ` (${report.client_signer_role})` : '';
    lines.push(
      `Réception client : ${report.client_signer_name}${roleSuffix} — le ${formatShortFrDateTime(
        report.client_signed_at
      )}`
    );
  }

  if (report.stamped_pv_path) {
    lines.push(`PV cacheté (cachet humide) : Archivé`);
  }

  if (report.integrity_sha256) {
    lines.push(
      `Empreinte SHA-256 : ${report.integrity_sha256.slice(0, 14)}…${report.integrity_sha256.slice(-8)}`
    );
  }

  lines.push(
    '',
    `Merci de trouver ci-joint le PV PDF scellé correspondant pour vos archives et rapprochement comptable.`
  );

  const cleanPhone = (phone || '').replace(/[^\d]/g, '');
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/**
 * Génère un lien mailto: contradictoire à destination du signataire client (Art. 334 C. Com.)
 */
export function buildClientMailtoUrl(
  report: TaskReport,
  branding?: WhiteLabelBranding
): string {
  const orgName = branding?.organizationName || 'Quantro';
  const refCode = report.reference_code || `QTR-${report.id.slice(0, 6).toUpperCase()}`;
  const proj = report.task?.project;
  const recipient = report.client_signer_email?.trim() || '';

  const subject = `[${orgName}] Procès-Verbal de réception ${refCode} — ${
    proj?.name || report.task?.title || 'Intervention'
  }`;

  const bodyLines = [
    `Bonjour${report.client_signer_name ? ` ${report.client_signer_name}` : ''},`,
    '',
    `Veuillez trouver ci-joint l’exemplaire PDF scellé du procès-verbal d’intervention réalisé par ${orgName} :`,
    '',
    `• Référence PV : ${refCode}`,
    `• Projet / Chantier : ${proj?.name || 'Non spécifié'}`,
    proj?.po_number ? `• N° Bon de Commande / Marché : ${proj.po_number}` : null,
    `• Prestation : ${report.task?.title || 'Intervention'}`,
    `• État de livraison : ${DELIVERY_META[report.delivery_status]?.label || report.delivery_status}`,
    report.client_signed_at
      ? `• Date de signature contradictoire : ${formatShortFrDateTime(report.client_signed_at)}`
      : null,
    report.integrity_sha256 ? `• Empreinte d’intégrité SHA-256 : ${report.integrity_sha256}` : null,
    '',
    `Astuce : pensez à glisser en pièce jointe le fichier PDF scellé téléchargé depuis votre espace ${orgName}.`,
    '',
    `Cordialement,`,
    branding?.legalName || orgName,
    branding?.phone ? `Tél : ${branding.phone}` : null,
  ].filter((l): l is string => l !== null);

  return `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(bodyLines.join('\r\n'))}`;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/\r?\n/g, ' ').trim();
  return `"${str.replace(/"/g, '""')}"`;
}

function formatCsvDate(iso?: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('fr-FR');
}

function computeLoi6921InvoiceDeadline(serviceDoneIso: string): string {
  const d = new Date(serviceDoneIso);
  d.setDate(d.getDate() + 30);
  return d.toLocaleDateString('fr-FR');
}

/**
 * Exporte un journal comptable CSV (UTF-8 avec BOM, séparateur point-virgule ';')
 * compatible Excel Maroc, Sage 100, Odoo et Manageo pour le rapprochement BC / PV / Facture
 * et le suivi du délai légal de facturation (Loi 69-21 sur les délais de paiement).
 */
export function exportAccountingCsv(
  reports: TaskReport[],
  branding?: WhiteLabelBranding
): string {
  const headers = [
    'Reference_PV',
    'Date_Service_Fait',
    'Limite_Emission_Facture_J30_Loi_69_21',
    'Statut_Validation',
    'Signe_Client',
    'Signataire_Client',
    'Fonction_Signataire',
    'Date_Signature_Client',
    'PV_Cachet_Humide_Archive',
    'Client_Maitre_Ouvrage',
    'ICE_Client',
    'Numero_BC_Marche',
    'Projet_Chantier',
    'Tache_Prestation',
    'Etat_Livraison',
    'Statut_Reserves',
    'Intervenant',
    'Horaires_Site',
    'Heures_Declarees',
    'Nb_Releves_Techniques',
    'Date_Validation_Direction',
    'Position_GPS_Signature',
    'Empreinte_SHA256',
  ];

  const rows = reports.map((r) => {
    const proj = r.task?.project;
    const empName = r.employee
      ? `${r.employee.first_name || ''} ${r.employee.last_name || ''}`.trim() || r.employee.username
      : '';
    const serviceDoneIso = r.client_signed_at || r.created_at;
    const hoursFr =
      r.time_spent !== null && r.time_spent !== undefined
        ? String(r.time_spent).replace('.', ',')
        : '';
    const horairesStr =
      r.arrival_time || r.departure_time
        ? `${r.arrival_time || '—'} -> ${r.departure_time || '—'}`
        : '';
    const reserveStatus =
      r.delivery_status === 'avec_reserves'
        ? r.reserve_lifted_at
          ? `Levees le ${formatCsvDate(r.reserve_lifted_at)}`
          : 'Reserves actives'
        : 'Sans reserve';
    const gpsText =
      r.signed_latitude !== null &&
      r.signed_latitude !== undefined &&
      r.signed_longitude !== null &&
      r.signed_longitude !== undefined
        ? `${r.signed_latitude}, ${r.signed_longitude}`
        : '';

    const cells = [
      escapeCsvCell(r.reference_code || r.id.slice(0, 8)),
      escapeCsvCell(formatCsvDate(serviceDoneIso)),
      escapeCsvCell(computeLoi6921InvoiceDeadline(serviceDoneIso)),
      escapeCsvCell(REVIEW_META[r.review_status]?.label || r.review_status),
      escapeCsvCell(r.client_signature_path ? 'Oui' : 'Non'),
      escapeCsvCell(r.client_signer_name || ''),
      escapeCsvCell(r.client_signer_role || ''),
      escapeCsvCell(formatCsvDate(r.client_signed_at)),
      escapeCsvCell(r.stamped_pv_path ? 'Oui' : 'Non'),
      escapeCsvCell(proj?.client_name || ''),
      // Formule texte Excel : conserve les 15 chiffres (y compris les zéros initiaux) sans apostrophe visible
      proj?.client_ice ? `="${proj.client_ice.replace(/"/g, '')}"` : '""',
      escapeCsvCell(proj?.po_number || ''),
      escapeCsvCell(proj?.name || ''),
      escapeCsvCell(r.task?.title || ''),
      escapeCsvCell(DELIVERY_META[r.delivery_status]?.label || r.delivery_status),
      escapeCsvCell(reserveStatus),
      escapeCsvCell(empName),
      escapeCsvCell(horairesStr),
      escapeCsvCell(hoursFr),
      escapeCsvCell(r.technical_readings?.length ?? 0),
      escapeCsvCell(formatCsvDate(r.reviewed_at)),
      escapeCsvCell(gpsText),
      escapeCsvCell(r.integrity_sha256 || ''),
    ];

    return cells.join(';');
  });

  const bom = '\uFEFF';
  const csvContent = `${bom}${headers.join(';')}\r\n${rows.join('\r\n')}`;
  const orgSlug = (branding?.organizationName || 'quantro')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  const dateStr = new Date().toISOString().split('T')[0];
  const fileName = `journal_pv_facturation_${orgSlug}_${dateStr}.csv`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return fileName;
}
