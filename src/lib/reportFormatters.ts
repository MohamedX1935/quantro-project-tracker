export type DeliveryStatus = 'conforme' | 'avec_reserves' | 'partiel';
export type ReviewStatus = 'en_attente' | 'valide' | 'revision_demandee';

export interface ReportAttachment {
  name: string;
  path: string;
  size?: number;
  type?: string;
  caption?: string;
  // Empreinte SHA-256 du contenu du fichier, calculée avant l'envoi et scellée avec le PV
  sha256?: string;
}

export interface ReportChecklistItem {
  label: string;
  checked: boolean;
}

export const DEFAULT_CHECKLIST_ITEMS: ReportChecklistItem[] = [
  { label: 'Travaux réalisés conformément au cahier des charges', checked: true },
  { label: 'Tests et vérifications fonctionnelles effectués', checked: false },
  { label: 'Site propre et sécurisé en fin d’intervention', checked: false },
  { label: 'Validation / retour du responsable sur place', checked: false },
];

export const QUALITY_LABELS: Record<string, string> = {
  excellent: 'Excellent',
  'tres-bon': 'Très bon',
  bon: 'Bon',
  satisfaisant: 'Satisfaisant',
};

export const DELIVERY_META: Record<
  DeliveryStatus,
  { label: string; shortLabel: string; badgeClass: string; pdfColor: [number, number, number] }
> = {
  conforme: {
    label: '100 % conforme',
    shortLabel: 'Conforme',
    badgeClass: 'border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]',
    pdfColor: [30, 86, 65],
  },
  avec_reserves: {
    label: 'Livré avec réserves',
    shortLabel: 'Avec réserves',
    badgeClass: 'border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]',
    pdfColor: [154, 91, 19],
  },
  partiel: {
    label: 'Réalisation partielle',
    shortLabel: 'Partiel',
    badgeClass: 'border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]',
    pdfColor: [180, 54, 34],
  },
};

export const REVIEW_META: Record<
  ReviewStatus,
  { label: string; badgeClass: string; pdfColor: [number, number, number] }
> = {
  en_attente: {
    label: 'En attente de validation',
    badgeClass: 'border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]',
    pdfColor: [154, 91, 19],
  },
  valide: {
    label: 'Validé par la direction',
    badgeClass: 'border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]',
    pdfColor: [30, 86, 65],
  },
  revision_demandee: {
    label: 'Complément demandé',
    badgeClass: 'border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]',
    pdfColor: [180, 54, 34],
  },
};

export function formatQualityLabel(rating: string | null | undefined): string {
  if (!rating || !rating.trim()) return 'Non renseignée';
  const normalized = rating.trim().toLowerCase();
  return QUALITY_LABELS[normalized] ?? rating;
}

export function formatTimeSpent(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) {
    return 'Non renseigné';
  }
  const num = Number(hours);
  return `${num} h`;
}

export function parseAttachments(raw: unknown): ReportAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      name: String(item.name ?? 'Fichier'),
      path: String(item.path ?? ''),
      size: typeof item.size === 'number' ? item.size : undefined,
      type: typeof item.type === 'string' ? item.type : undefined,
      caption: typeof item.caption === 'string' ? item.caption : undefined,
      ...(typeof item.sha256 === 'string' ? { sha256: item.sha256 } : {}),
    }))
    .filter((a) => a.path.length > 0);
}

export function parseChecklist(raw: unknown): ReportChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      label: String(item.label ?? ''),
      checked: Boolean(item.checked),
    }))
    .filter((c) => c.label.trim().length > 0);
}

export function isImageAttachment(att: ReportAttachment): boolean {
  if (att.type?.startsWith('image/')) return true;
  const lower = att.name.toLowerCase();
  return ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'].some((ext) => lower.endsWith(ext));
}

export function computeScheduleVariance(
  deadline: string | null | undefined,
  completedAt: string | Date
): { label: string; badgeClass: string } | null {
  if (!deadline) return null;
  // Écart en jours calendaires (heure locale) : terminer le jour de l'échéance = « Dans les délais ».
  const [y, m, d] = deadline.slice(0, 10).split('-').map(Number);
  const done = new Date(completedAt);
  if (!y || !m || !d || Number.isNaN(done.getTime())) return null;
  const dueDay = Date.UTC(y, m - 1, d);
  const doneDay = Date.UTC(done.getFullYear(), done.getMonth(), done.getDate());
  const diffDays = Math.round((doneDay - dueDay) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) {
    return {
      label: diffDays === 0 ? 'Dans les délais' : `Avance (${Math.abs(diffDays)} j)`,
      badgeClass: 'border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]',
    };
  }
  return {
    label: `Retard (+${diffDays} j)`,
    badgeClass: 'border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]',
  };
}

/**
 * Nettoie et met en forme localement des notes brutes (puces, majuscules, ponctuation)
 * sans aucune dépendance à une API IA payante.
 */
export function cleanAndFormatNotes(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return '';

  return lines
    .map((line) => {
      const stripped = line.replace(/^[-•*]\s*/, '');
      const capitalized = stripped.charAt(0).toUpperCase() + stripped.slice(1);
      const endsWithPunctuation = /[.!?;:]$/.test(capitalized);
      const formatted = endsWithPunctuation ? capitalized : `${capitalized}.`;
      return lines.length > 1 ? `• ${formatted}` : formatted;
    })
    .join('\n');
}

/**
 * Génère une synthèse exécutive concise (3 lignes max) à partir des données structurées du rapport.
 */
export function buildExecutiveSummary(params: {
  taskTitle?: string;
  projectName?: string;
  employeeName?: string;
  deliveryStatus?: DeliveryStatus;
  timeSpent?: number | null;
  qualityRating?: string | null;
  difficulties?: string | null;
  solutions?: string | null;
  checklist?: ReportChecklistItem[];
}): string {
  const delivery = DELIVERY_META[params.deliveryStatus ?? 'conforme'].label.toLowerCase();
  const timeText =
    params.timeSpent !== null && params.timeSpent !== undefined && !Number.isNaN(Number(params.timeSpent))
      ? `en ${params.timeSpent} heure(s)`
      : '';
  const qualityText = params.qualityRating
    ? ` avec une auto-évaluation « ${formatQualityLabel(params.qualityRating)} »`
    : '';

  const parts: string[] = [
    `L’intervention « ${params.taskTitle || 'Tâche'} » (${params.projectName || 'Projet'}) réalisée par ${params.employeeName || 'le collaborateur'} est déclarée ${delivery}${timeText ? ` ${timeText}` : ''}${qualityText}.`,
  ];

  const checkedCount = (params.checklist ?? []).filter((c) => c.checked).length;
  const totalCheck = (params.checklist ?? []).length;
  if (totalCheck > 0) {
    parts.push(`Contrôle qualité : ${checkedCount}/${totalCheck} point(s) de vérification validé(s).`);
  }

  if (params.difficulties?.trim()) {
    parts.push(
      params.solutions?.trim()
        ? 'Des aléas terrain ont été rencontrés et résolus avec actions correctives documentées.'
        : 'Des points de vigilance ont été signalés et nécessitent un suivi.'
    );
  } else {
    parts.push('Aucun blocage majeur signalé lors de l’exécution.');
  }

  return parts.join(' ');
}
