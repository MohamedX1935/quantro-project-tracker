import { supabase } from '@/integrations/supabase/client';
import type { TaskReport } from '@/hooks/useTaskReports';
import type { Paragraph as DocxParagraph, Table as DocxTable, TableRow as DocxTableRow } from 'docx';
import type { WhiteLabelBranding } from '@/contexts/OrganizationContext';
import {
  buildExecutiveSummary,
  computeScheduleVariance,
  DELIVERY_META,
  formatQualityLabel,
  formatTimeSpent,
  isImageAttachment,
  REVIEW_META,
  type ReportAttachment,
} from '@/lib/reportFormatters';
import { computeReportSha256, isReportSealed } from '@/lib/probativeUtils';
import { DECISION_LABELS } from '@/lib/reception';
import { READING_STATUS_META } from '@/lib/sectorPacks';

interface LoadedImage {
  attachment: ReportAttachment;
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

interface LoadedLogo {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

function hexToRgb(hex?: string | null): [number, number, number] {
  const clean = (hex || '#C84B31').replace('#', '').trim();
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return [200, 75, 49];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function cleanHexNoHash(hex?: string | null): string {
  const clean = (hex || '#C84B31').replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : 'C84B31';
}

/**
 * Normalise les symboles hors encodage WinAnsi (Windows-1252) des polices standard jsPDF
 * afin d'éviter tout caractère illisible (flèches Unicode, lettres grecques Ω / Δ).
 */
function sanitizePdfText(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/MΩ/g, 'MOhms')
    .replace(/kΩ/g, 'kOhms')
    .replace(/Ω/g, 'Ohms')
    .replace(/ΔT/g, 'Delta T')
    .replace(/Δ/g, 'Delta ');
}

function buildLegalIdentityLine(branding?: WhiteLabelBranding): string {
  if (!branding) return 'Quantro — Suivi de projets & opérations';
  const parts = [
    branding.legalName || branding.organizationName,
    branding.ice ? `ICE : ${branding.ice}` : null,
    branding.rc ? `RC : ${branding.rc}` : null,
    branding.taxId ? `IF : ${branding.taxId}` : null,
    branding.patente ? `TP : ${branding.patente}` : null,
    branding.phone ? `Tél : ${branding.phone}` : null,
  ].filter(Boolean);
  return parts.join(' · ') || branding.organizationName;
}

async function blobToNormalizedPng(blob: Blob, maxDim = 1100): Promise<Omit<LoadedImage, 'attachment'> | null> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });

    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round((img.naturalWidth || 600) * ratio));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 400) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/png', 0.92);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png', 0.92)
    );
    if (!pngBlob) return null;
    const arrayBuf = await pngBlob.arrayBuffer();

    return {
      dataUrl,
      bytes: new Uint8Array(arrayBuf),
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function loadBrandLogo(logoPath?: string | null): Promise<LoadedLogo | null> {
  if (!logoPath) return null;
  try {
    const { data: blob, error } = await supabase.storage.from('org-assets').download(logoPath);
    if (error || !blob) return null;
    return await blobToNormalizedPng(blob, 500);
  } catch (err) {
    console.warn('Impossible de charger le logo entreprise:', err);
    return null;
  }
}

async function loadClientSignature(signaturePath?: string | null): Promise<LoadedLogo | null> {
  if (!signaturePath) return null;
  try {
    const { data: blob, error } = await supabase.storage
      .from('task-reports')
      .download(signaturePath);
    if (error || !blob) return null;
    return await blobToNormalizedPng(blob, 500);
  } catch (err) {
    console.warn('Impossible de charger la signature client:', err);
    return null;
  }
}

async function loadReportImages(attachments: ReportAttachment[]): Promise<LoadedImage[]> {
  const imageAttachments = attachments.filter(isImageAttachment);
  const loaded: LoadedImage[] = [];

  for (const att of imageAttachments) {
    try {
      const { data: blob, error } = await supabase.storage
        .from('task-reports')
        .download(att.path);

      if (error || !blob) continue;
      const norm = await blobToNormalizedPng(blob, 1100);
      if (norm) {
        loaded.push({ attachment: att, ...norm });
      }
    } catch (err) {
      console.warn('Impossible de charger une image pour l’export:', att.name, err);
    }
  }

  return loaded;
}

function formatPerson(
  person?: { first_name: string | null; last_name: string | null; username: string } | null
): string {
  if (!person) return 'Non renseigné';
  const full = `${person.first_name || ''} ${person.last_name || ''}`.trim();
  return full || person.username;
}

function buildSafeFilename(prefix: string, title: string, ext: string): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 48);
  const dateStr = new Date().toISOString().split('T')[0];
  return `${prefix}_${clean || 'rapport'}_${dateStr}.${ext}`;
}

/**
 * Exporte un rapport de fin de tâche / PV en PDF professionnel (Marque Blanche + Rapprochement DAF)
 */
export async function exportReportToPdf(
  report: TaskReport,
  branding?: WhiteLabelBranding
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const [images, logo, clientSig, computedHash] = await Promise.all([
    loadReportImages(report.attachments),
    loadBrandLogo(branding?.logoPath),
    loadClientSignature(report.client_signature_path),
    report.integrity_sha256 ? Promise.resolve(report.integrity_sha256) : computeReportSha256(report),
  ]);
  const sealed = isReportSealed(report);

  const brandName = (branding?.organizationName || 'QUANTRO').toUpperCase();
  const [ar, ag, ab] = hexToRgb(branding?.brandColor);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const bottomLimit = pageH - 24;

  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  // --- EN-TÊTE MARQUE BLANCHE ---
  doc.setFillColor(22, 21, 19); // #161513
  doc.rect(0, 0, pageW, 34, 'F');
  doc.setFillColor(ar, ag, ab);
  doc.rect(0, 34, pageW, 1.5, 'F');

  let titleStartX = margin;
  if (logo) {
    // Cartouche blanc propre pour logo client
    const boxW = 22;
    const boxH = 14;
    const lx = margin;
    const ly = 9.5;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(lx, ly, boxW, boxH, 1.5, 1.5, 'F');
    const scale = Math.min((boxW - 3) / logo.width, (boxH - 2.5) / logo.height);
    const dw = logo.width * scale;
    const dh = logo.height * scale;
    doc.addImage(
      logo.dataUrl,
      'PNG',
      lx + (boxW - dw) / 2,
      ly + (boxH - dh) / 2,
      dw,
      dh
    );
    titleStartX = margin + boxW + 4;
  } else {
    // Emblème géométrique aux couleurs de l'entreprise
    const lx = margin;
    const ly = 10;
    doc.setFillColor(36, 34, 31);
    doc.roundedRect(lx, ly, 12, 12, 1.8, 1.8, 'F');
    doc.setFillColor(246, 244, 239);
    doc.rect(lx + 2, ly + 2, 3.4, 3.4, 'F');
    doc.setFillColor(120, 115, 108);
    doc.rect(lx + 6.6, ly + 2, 3.4, 3.4, 'F');
    doc.rect(lx + 2, ly + 6.6, 3.4, 3.4, 'F');
    doc.setFillColor(ar, ag, ab);
    doc.rect(lx + 6.6, ly + 6.6, 3.4, 3.4, 'F');
    titleStartX = margin + 15.5;
  }

  doc.setTextColor(246, 244, 239);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const clippedBrand = doc.splitTextToSize(brandName, 95)[0] || brandName;
  doc.text(clippedBrand, titleStartX, 15.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(175, 170, 162);
  doc.text('PROCÈS-VERBAL & RAPPORT D’INTERVENTION', titleStartX, 21);

  const refCode = report.reference_code || `QTR-${report.id.slice(0, 6).toUpperCase()}`;
  const emitDate = new Date(report.created_at).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(246, 244, 239);
  doc.text(refCode, pageW - margin, 14.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(175, 170, 162);
  doc.text(`Émis le ${emitDate}`, pageW - margin, 20, { align: 'right' });

  const deliveryMeta = DELIVERY_META[report.delivery_status] ?? DELIVERY_META.conforme;
  const reviewMeta = REVIEW_META[report.review_status] ?? REVIEW_META.en_attente;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(235, 210, 195);
  doc.text(
    `${sealed ? 'PV SCELLÉ  ·  ' : ''}${deliveryMeta.shortLabel.toUpperCase()}  ·  ${reviewMeta.label.toUpperCase()}`,
    pageW - margin,
    27,
    { align: 'right' }
  );

  y = 43;

  // --- TITRE DE LA TÂCHE ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 23, 21);
  const titleLines = doc.splitTextToSize(report.task?.title || 'Tâche sans titre', contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 6 + 3;

  // --- CARTOUCHE MÉTADONNÉES + RÉFÉRENCES CLIENT & BC (Rapprochement DAF) ---
  const variance = computeScheduleVariance(report.task?.deadline, report.created_at);
  const employeeName = formatPerson(report.employee);
  const employeeLabel = report.employee?.specialty
    ? `${employeeName} (${report.employee.specialty})`
    : employeeName;

  const proj = report.task?.project;
  const metaRows: [string, string, string, string][] = [];

  if (proj?.client_name || proj?.po_number || proj?.client_ice) {
    const clientDisplay = proj?.client_name
      ? `${proj.client_name}${proj.client_ice ? ` (ICE : ${proj.client_ice})` : ''}`
      : proj?.client_ice
      ? `ICE : ${proj.client_ice}`
      : 'Non renseigné';
    metaRows.push([
      'Client / Maître d’ouvrage',
      clientDisplay,
      'N° BC / Marché / Contrat',
      proj?.po_number || 'Non spécifié',
    ]);
  }

  const timeDisplay =
    report.arrival_time || report.departure_time
      ? `${formatTimeSpent(report.time_spent)} (de ${report.arrival_time || '--:--'} à ${report.departure_time || '--:--'})`
      : formatTimeSpent(report.time_spent);

  const deliveryDisplay =
    report.delivery_status === 'avec_reserves' && report.reserve_lifted_at
      ? `${deliveryMeta.label} (Levées le ${new Date(report.reserve_lifted_at).toLocaleDateString('fr-FR')})`
      : deliveryMeta.label;

  metaRows.push(
    ['Projet / Chantier', proj?.name || 'Non spécifié', 'Intervenant', employeeLabel],
    [
      'Localisation / Site',
      report.location || proj?.location || 'Non spécifiée',
      'Temps & Horaires site',
      timeDisplay,
    ],
    [
      'Échéance / Écart',
      report.task?.deadline
        ? `${new Date(report.task.deadline).toLocaleDateString('fr-FR')}${variance ? ` (${variance.label})` : ''}`
        : 'Sans échéance',
      'Auto-évaluation',
      formatQualityLabel(report.quality_rating),
    ],
    ['État de livraison', deliveryDisplay, 'Statut validation', reviewMeta.label]
  );

  const colW = contentW / 2;
  const rowH = 11;
  doc.setDrawColor(221, 216, 206);
  doc.setLineWidth(0.25);

  for (let i = 0; i < metaRows.length; i++) {
    const [k1, v1, k2, v2] = metaRows[i];
    ensureSpace(rowH + 2);
    doc.setFillColor(i % 2 === 0 ? 250 : 255, i % 2 === 0 ? 249 : 255, i % 2 === 0 ? 246 : 255);
    doc.rect(margin, y, contentW, rowH, 'FD');
    doc.line(margin + colW, y, margin + colW, y + rowH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(110, 105, 99);
    doc.text(k1.toUpperCase(), margin + 3, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(24, 23, 21);
    doc.text(doc.splitTextToSize(v1, colW - 6)[0] || '', margin + 3, y + 8.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(110, 105, 99);
    doc.text(k2.toUpperCase(), margin + colW + 3, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(24, 23, 21);
    doc.text(doc.splitTextToSize(v2, colW - 6)[0] || '', margin + colW + 3, y + 8.8);

    y += rowH;
  }

  y += 7;

  // --- ENCADRÉ SYNTHÈSE EXÉCUTIVE ---
  const execSummary =
    report.generated_report?.trim() ||
    buildExecutiveSummary({
      taskTitle: report.task?.title,
      projectName: proj?.name,
      employeeName,
      deliveryStatus: report.delivery_status,
      timeSpent: report.time_spent,
      qualityRating: report.quality_rating,
      difficulties: report.difficulties,
      solutions: report.solutions,
      checklist: report.checklist,
    });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  const execLines = doc.splitTextToSize(execSummary, contentW - 10);
  const execBoxH = execLines.length * 4.6 + 11;
  ensureSpace(execBoxH + 4);

  doc.setFillColor(250, 248, 244);
  doc.rect(margin, y, contentW, execBoxH, 'F');
  doc.setFillColor(ar, ag, ab);
  doc.rect(margin, y, 1.6, execBoxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(ar, ag, ab);
  doc.text('SYNTHÈSE EXÉCUTIVE', margin + 5, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(35, 32, 29);
  doc.text(execLines, margin + 5, y + 10.5);
  y += execBoxH + 7;

  const drawSectionHeader = (title: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(24, 23, 21);
    doc.text(title.toUpperCase(), margin, y);
    doc.setDrawColor(ar, ag, ab);
    doc.setLineWidth(0.5);
    doc.line(margin, y + 1.8, margin + 24, y + 1.8);
    doc.setDrawColor(227, 223, 215);
    doc.setLineWidth(0.2);
    doc.line(margin + 24, y + 1.8, margin + contentW, y + 1.8);
    y += 7;
  };

  // --- RÉSUMÉ DES TRAVAUX ---
  drawSectionHeader('1. Résumé détaillé des travaux');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(45, 42, 38);
  const summaryLines = doc.splitTextToSize(report.summary || 'Non renseigné', contentW);
  for (const line of summaryLines) {
    ensureSpace(5.5);
    doc.text(line, margin, y);
    y += 4.8;
  }
  y += 5;

  // --- RELEVÉS TECHNIQUES, MESURES & NUMÉROS DE SÉRIE (SPRINT 3) ---
  const readings = report.technical_readings || [];
  if (readings.length > 0) {
    drawSectionHeader('Relevés techniques, Mesures & Équipements (S/N)');
    const rCols = [64, 42, 46, 26]; // total = 178mm = contentW
    const rHeaders = ['Équipement / Point', 'Réf. / N° Série', 'Valeur relevée', 'Statut'];
    ensureSpace(16);

    doc.setFillColor(24, 23, 21);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(246, 244, 239);
    let rcx = margin;
    rHeaders.forEach((h, i) => {
      doc.text(h, rcx + 2, y + 4.8);
      rcx += rCols[i];
    });
    y += 7;

    readings.forEach((rd, idx) => {
      ensureSpace(8);
      doc.setFillColor(
        idx % 2 === 0 ? 255 : 250,
        idx % 2 === 0 ? 255 : 249,
        idx % 2 === 0 ? 255 : 246
      );
      doc.setDrawColor(227, 223, 215);
      doc.rect(margin, y, contentW, 7.5, 'FD');

      const stMeta = READING_STATUS_META[rd.status] ?? READING_STATUS_META.conforme;
      let rx = margin;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(24, 23, 21);
      doc.text(
        doc.splitTextToSize(sanitizePdfText(rd.label) || '—', rCols[0] - 4)[0] || '',
        rx + 2,
        y + 5
      );
      rx += rCols[0];

      doc.setFont('courier', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(90, 86, 80);
      doc.text(
        doc.splitTextToSize(sanitizePdfText(rd.reference_sn) || '—', rCols[1] - 4)[0] || '',
        rx + 2,
        y + 5
      );
      rx += rCols[1];

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(24, 23, 21);
      doc.text(
        doc.splitTextToSize(sanitizePdfText(rd.value) || '—', rCols[2] - 4)[0] || '',
        rx + 2,
        y + 5
      );
      rx += rCols[2];

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(stMeta.pdfColor[0], stMeta.pdfColor[1], stMeta.pdfColor[2]);
      doc.text(stMeta.label, rx + 2, y + 5);

      y += 7.5;
    });
    y += 6;
  }

  // --- CHECKLIST DE CONTRÔLE ---
  if (report.checklist.length > 0) {
    drawSectionHeader('2. Points de contrôle qualité');
    for (const item of report.checklist) {
      ensureSpace(6.5);
      if (item.checked) {
        doc.setFillColor(30, 86, 65);
        doc.roundedRect(margin, y - 3.2, 3.6, 3.6, 0.6, 0.6, 'F');
        // Coche vectorielle nette (évite tout caractère hors WinAnsi dans Helvetica)
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.5);
        doc.line(margin + 0.85, y - 1.35, margin + 1.55, y - 0.65);
        doc.line(margin + 1.55, y - 0.65, margin + 2.8, y - 2.25);
      } else {
        doc.setDrawColor(160, 154, 145);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y - 3.2, 3.6, 3.6, 0.6, 0.6, 'S');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(item.checked ? 24 : 110, item.checked ? 23 : 105, item.checked ? 21 : 99);
      doc.text(sanitizePdfText(item.label), margin + 6, y - 0.3);
      y += 6;
    }
    y += 4;
  }

  // --- TABLEAU DIFFICULTÉS ↔ SOLUTIONS ---
  if (report.difficulties?.trim() || report.solutions?.trim()) {
    drawSectionHeader('Difficultés rencontrées & Solutions apportées');
    const halfW = contentW / 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const diffLines = doc.splitTextToSize(
      report.difficulties?.trim() || 'Aucune difficulté signalée.',
      halfW - 6
    );
    const solLines = doc.splitTextToSize(
      report.solutions?.trim() || 'Aucune action corrective spécifique.',
      halfW - 6
    );
    const maxLines = Math.max(diffLines.length, solLines.length);
    const headerH = 7;
    const bodyH = maxLines * 4.7 + 6;
    ensureSpace(headerH + bodyH + 4);

    doc.setFillColor(246, 244, 239);
    doc.setDrawColor(221, 216, 206);
    doc.rect(margin, y, halfW, headerH, 'FD');
    doc.rect(margin + halfW, y, halfW, headerH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(154, 91, 19);
    doc.text('DIFFICULTÉS / ALÉAS', margin + 3, y + 4.8);
    doc.setTextColor(30, 86, 65);
    doc.text('SOLUTIONS APPORTÉES', margin + halfW + 3, y + 4.8);

    y += headerH;

    doc.setFillColor(255, 255, 255);
    doc.rect(margin, y, halfW, bodyH, 'FD');
    doc.rect(margin + halfW, y, halfW, bodyH, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(45, 42, 38);
    doc.text(diffLines, margin + 3, y + 5);
    doc.text(solLines, margin + halfW + 3, y + 5);

    y += bodyH + 7;
  }

  // --- RECOMMANDATIONS ---
  if (report.recommendations?.trim()) {
    drawSectionHeader('Recommandations & Actions de suivi');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(45, 42, 38);
    const recLines = doc.splitTextToSize(report.recommendations.trim(), contentW);
    for (const line of recLines) {
      ensureSpace(5.5);
      doc.text(line, margin, y);
      y += 4.8;
    }
    y += 6;
  }

  // --- AVENANT DE LEVÉE DE RÉSERVES (SPRINT 3 & 4 CONTRADICTOIRE) ---
  const remotePvReception =
    report.client_receptions?.find((r) => r.purpose === 'pv') ?? null;
  const remoteLiftReception =
    report.client_receptions?.find((r) => r.purpose === 'levee_reserves') ?? null;

  if (report.delivery_status === 'avec_reserves' && report.reserve_lifted_at) {
    const liftLines = doc.splitTextToSize(
      report.reserve_lift_note || 'Réserves levées conformément aux prescriptions.',
      contentW - 10
    );
    const clientLiftLine = remoteLiftReception
      ? remoteLiftReception.decision === 'reserves_levees'
        ? `Visa client contradictoire : Levée validée par ${remoteLiftReception.signer_name} le ${new Date(remoteLiftReception.received_at).toLocaleString('fr-FR')} (Terminal client)`
        : `Visa client contradictoire : Réserves maintenues par ${remoteLiftReception.signer_name} le ${new Date(remoteLiftReception.received_at).toLocaleString('fr-FR')}${remoteLiftReception.comment ? ` — ${remoteLiftReception.comment}` : ''}`
      : null;
    const clientLiftWrapped = clientLiftLine
      ? doc.splitTextToSize(clientLiftLine, contentW - 10)
      : [];
    const liftBoxH =
      liftLines.length * 4.5 +
      (clientLiftWrapped.length > 0 ? clientLiftWrapped.length * 4 + 3 : 0) +
      15;
    ensureSpace(liftBoxH + 4);

    const liftRefused = remoteLiftReception?.decision === 'reserves_maintenues';
    doc.setFillColor(liftRefused ? 252 : 234, liftRefused ? 236 : 243, liftRefused ? 233 : 238);
    doc.setDrawColor(liftRefused ? 232 : 203, liftRefused ? 180 : 225, liftRefused ? 168 : 213);
    doc.rect(margin, y, contentW, liftBoxH, 'FD');
    doc.setFillColor(liftRefused ? 180 : 30, liftRefused ? 54 : 86, liftRefused ? 34 : 65);
    doc.rect(margin, y, 1.6, liftBoxH, 'F');

    const liftedDateStr = new Date(report.reserve_lifted_at).toLocaleString('fr-FR');
    const lifterName = report.reserve_lifter ? formatPerson(report.reserve_lifter) : 'Équipe technique';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(liftRefused ? 180 : 30, liftRefused ? 54 : 86, liftRefused ? 34 : 65);
    doc.text(
      `AVENANT — PROCÈS-VERBAL DE LEVÉE DE RÉSERVES (LE ${liftedDateStr.toUpperCase()})`,
      margin + 5,
      y + 5.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(24, 23, 21);
    doc.text(liftLines, margin + 5, y + 10.5);

    if (clientLiftWrapped.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(liftRefused ? 143 : 30, liftRefused ? 40 : 86, liftRefused ? 22 : 65);
      doc.text(clientLiftWrapped, margin + 5, y + 11.5 + liftLines.length * 4.5);
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.3);
    doc.setTextColor(90, 86, 80);
    doc.text(
      `Constaté par ${lifterName}${report.reserve_lift_attachment_name ? ` · Justificatif joint : ${report.reserve_lift_attachment_name}` : ''}`,
      margin + 5,
      y + liftBoxH - 2.5
    );

    y += liftBoxH + 6;
  }

  // --- PREUVES VISUELLES & DOCUMENTS JOINTS ---
  const nonImages = report.attachments.filter((a) => !isImageAttachment(a));
  if (images.length > 0 || nonImages.length > 0) {
    drawSectionHeader(`Preuves visuelles & Documents joints (${report.attachments.length})`);

    const gap = 6;
    const thumbBoxW = (contentW - gap) / 2;
    const maxThumbH = 58;

    for (let i = 0; i < images.length; i += 2) {
      const pair = images.slice(i, i + 2);
      const rowHeight = maxThumbH + 14;
      ensureSpace(rowHeight + 4);

      pair.forEach((img, colIdx) => {
        const x = margin + colIdx * (thumbBoxW + gap);
        doc.setDrawColor(221, 216, 206);
        doc.setFillColor(250, 249, 246);
        doc.rect(x, y, thumbBoxW, maxThumbH + 11, 'FD');

        const scale = Math.min((thumbBoxW - 4) / img.width, (maxThumbH - 2) / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const offsetX = x + (thumbBoxW - drawW) / 2;
        const offsetY = y + 2 + (maxThumbH - 2 - drawH) / 2;

        doc.addImage(img.dataUrl, 'PNG', offsetX, offsetY, drawW, drawH);

        const caption = img.attachment.caption?.trim() || img.attachment.name;
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(90, 86, 80);
        const capText = doc.splitTextToSize(caption, thumbBoxW - 6)[0] || '';
        doc.text(capText, x + 3, y + maxThumbH + 7.5);
      });

      y += rowHeight + 2;
    }

    if (nonImages.length > 0) {
      ensureSpace(nonImages.length * 5 + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(60, 56, 52);
      for (const file of nonImages) {
        const sizeKb = file.size ? ` (${Math.round(file.size / 1024)} Ko)` : '';
        doc.text(
          `• ${file.name}${sizeKb}${file.caption ? ` — ${file.caption}` : ''}`,
          margin + 2,
          y
        );
        y += 5;
      }
      y += 4;
    }
  }

  // --- BLOC VISAS / RÉCEPTION (3 colonnes : Intervenant · Direction · Réception Client & Cachet) ---
  const visaBoxH = 34;
  ensureSpace(visaBoxH + 8);
  y += 2;
  const thirdW = contentW / 3;
  doc.setDrawColor(221, 216, 206);
  doc.setFillColor(250, 249, 246);
  doc.rect(margin, y, thirdW, visaBoxH, 'FD');
  doc.rect(margin + thirdW, y, thirdW, visaBoxH, 'FD');
  doc.rect(margin + thirdW * 2, y, thirdW, visaBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(110, 105, 99);
  doc.text('INTERVENANT', margin + 2.5, y + 5);
  doc.text('VISA DIRECTION', margin + thirdW + 2.5, y + 5);
  doc.text('VISA & CACHET CLIENT', margin + thirdW * 2 + 2.5, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(24, 23, 21);
  doc.text(doc.splitTextToSize(employeeName, thirdW - 5)[0] || '', margin + 2.5, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(110, 105, 99);
  doc.text(`Le ${emitDate}`, margin + 2.5, y + 16.2);

  const reviewerName = report.reviewer ? formatPerson(report.reviewer) : 'En attente de visa';
  const reviewDateStr = report.reviewed_at
    ? new Date(report.reviewed_at).toLocaleDateString('fr-FR')
    : '—';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(reviewMeta.pdfColor[0], reviewMeta.pdfColor[1], reviewMeta.pdfColor[2]);
  doc.text(doc.splitTextToSize(reviewMeta.label, thirdW - 5)[0] || '', margin + thirdW + 2.5, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(90, 86, 80);
  doc.text(
    doc.splitTextToSize(`${reviewerName} (${reviewDateStr})`, thirdW - 5)[0] || '',
    margin + thirdW + 2.5,
    y + 16.2
  );

  const clientColX = margin + thirdW * 2;
  if (report.client_signer_name) {
    const signerHeader = report.client_signer_role
      ? `${report.client_signer_name} · ${report.client_signer_role}`
      : report.client_signer_name;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 86, 65);
    doc.text(doc.splitTextToSize(signerHeader, thirdW - 5)[0] || '', clientColX + 2.5, y + 10.5);

    if (report.client_signed_at) {
      const sigDateStr = new Date(report.client_signed_at).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(90, 86, 80);
      doc.text(`Signé le ${sigDateStr}`, clientColX + 2.5, y + 14.8);
    }

    if (clientSig) {
      const maxSigW = thirdW - 8;
      const maxSigH = 14.5;
      const sigScale = Math.min(maxSigW / clientSig.width, maxSigH / clientSig.height);
      const sw = clientSig.width * sigScale;
      const sh = clientSig.height * sigScale;
      doc.addImage(
        clientSig.dataUrl,
        'PNG',
        clientColX + (thirdW - sw) / 2,
        y + 16.8 + (maxSigH - sh) / 2,
        sw,
        sh
      );
    }
  } else if (remotePvReception) {
    const remoteHeader = remotePvReception.signer_role
      ? `${remotePvReception.signer_name} · ${remotePvReception.signer_role}`
      : remotePvReception.signer_name;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 86, 65);
    doc.text(doc.splitTextToSize(remoteHeader, thirdW - 5)[0] || '', clientColX + 2.5, y + 10.5);

    const remoteDateStr = new Date(remotePvReception.received_at).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(90, 86, 80);
    doc.text(
      doc.splitTextToSize(
        `${DECISION_LABELS[remotePvReception.decision]} · ${remoteDateStr}`,
        thirdW - 5
      )[0] || '',
      clientColX + 2.5,
      y + 14.8
    );

    if (
      remotePvReception.signature_data_url &&
      remotePvReception.signature_data_url.startsWith('data:image/png;base64,')
    ) {
      try {
        doc.addImage(
          remotePvReception.signature_data_url,
          'PNG',
          clientColX + 4,
          y + 17,
          thirdW - 8,
          14
        );
      } catch {
        // Ignorer si l'image base64 est invalide
      }
    } else if (remotePvReception.reception_channel === 'wet_stamp_upload') {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.8);
      doc.setTextColor(30, 86, 65);
      doc.text('PV tamponné (cachet humide) déposé', clientColX + 2.5, y + 25);
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.8);
      doc.setTextColor(90, 86, 80);
      doc.text('Visa certifié sur terminal client', clientColX + 2.5, y + 25);
    }
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 115, 108);
    doc.text(
      doc.splitTextToSize(proj?.client_name || 'Signature & cachet :', thirdW - 5)[0] || '',
      clientColX + 2.5,
      y + 11
    );
    doc.setFontSize(6.8);
    doc.setTextColor(150, 144, 136);
    doc.text('Emplacement cachet humide / visa', clientColX + 2.5, y + 29);
  }

  y += visaBoxH + 7;

  // --- CERTIFICAT D'INTÉGRITÉ & JOURNAL DE PREUVE (LOI 43-20 / ART. 334 C. COM.) ---
  const certHeaderH = 8.5;
  const certRowsH = 47.5;
  const certHashH = 14;
  const certFootH = 9.5;
  const certTotalH = certHeaderH + certRowsH + certHashH + certFootH;
  ensureSpace(certTotalH + 4);

  // Cadre global du certificat
  doc.setDrawColor(24, 23, 21);
  doc.setLineWidth(0.35);
  doc.setFillColor(252, 251, 249);
  doc.rect(margin, y, contentW, certTotalH, 'FD');

  // Bandeau supérieur sombre
  doc.setFillColor(22, 21, 19);
  doc.rect(margin, y, contentW, certHeaderH, 'F');
  doc.setFillColor(ar, ag, ab);
  doc.rect(margin, y + certHeaderH - 0.8, contentW, 0.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(246, 244, 239);
  doc.text(
    'CERTIFICAT D’INTÉGRITÉ & JOURNAL DE PREUVE (LOI 43-20 / ART. 334 C. COM.)',
    margin + 3.5,
    y + 5.5
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(sealed ? 168 : 230, sealed ? 228 : 195, sealed ? 192 : 140);
  doc.text(
    sealed ? 'STATUT : PV SCELLÉ' : 'STATUT : EN COURS DE VALIDATION',
    margin + contentW - 3.5,
    y + 5.5,
    { align: 'right' }
  );

  let cy = y + certHeaderH;
  const halfCertW = contentW / 2;
  const certRowH = 9.5;

  const formatUtcIso = (iso?: string | null) =>
    iso ? `${new Date(iso).toISOString().replace('T', ' ').slice(0, 19)} UTC` : '—';

  const gpsAuditStr =
    report.signed_latitude !== null &&
    report.signed_latitude !== undefined &&
    report.signed_longitude !== null &&
    report.signed_longitude !== undefined
      ? `GPS ${report.signed_latitude}, ${report.signed_longitude} (±${report.signed_accuracy_m ?? 0}m)`
      : 'Non activée (opt-in)';

  const authChannelLabel =
    remotePvReception?.reception_channel === 'wet_stamp_upload'
      ? 'Dépôt du PV tamponné au cachet humide (Lien certifié Direction)'
      : remotePvReception
      ? 'Terminal personnel du client (Lien certifié Direction)'
      : report.client_signature_path
      ? 'Terminal de l’intervenant sur site (signature tactile)'
      : 'En attente de réception client';

  const effectiveSignerStr = report.client_signer_name
    ? `${report.client_signer_name}${report.client_signer_role ? ` (${report.client_signer_role})` : ''} · Consentement validé`
    : remotePvReception
    ? `${remotePvReception.signer_name}${remotePvReception.signer_role ? ` (${remotePvReception.signer_role})` : ''} · Visa distant validé`
    : 'Non signé sur écran (parcours cachet humide / lien distant disponible)';

  const effectiveSignTimeStr = report.client_signed_at
    ? `${formatUtcIso(report.client_signed_at)}${
        report.signature_captured_offline ? ' (saisie hors ligne)' : ''
      } · ${gpsAuditStr}`
    : remotePvReception
    ? `${formatUtcIso(remotePvReception.received_at)} · Horodatage serveur`
    : '—';

  const effectiveStampStr = report.stamped_pv_path
    ? `Archivé (${report.stamped_pv_name || 'Scan joint'})`
    : remotePvReception?.stamped_scan_data_url
    ? `Déposé par le client (${remotePvReception.stamped_scan_name || 'PV tamponné'})`
    : 'Non rattaché';

  const remoteDecisionSummary = remotePvReception
    ? `${DECISION_LABELS[remotePvReception.decision]} (${formatUtcIso(remotePvReception.received_at)})`
    : remoteLiftReception
    ? `${DECISION_LABELS[remoteLiftReception.decision]} (${formatUtcIso(remoteLiftReception.received_at)})`
    : '—';

  const certPairs: [string, string, string, string][] = [
    [
      'Référence & Identifiant unique',
      `${refCode} · ID ${report.id.slice(0, 12)}`,
      'Horodatage émission rapport',
      formatUtcIso(report.created_at),
    ],
    [
      'Intervenant déclarant',
      employeeLabel,
      'Visa Direction',
      report.reviewed_at
        ? `${reviewMeta.label} (${formatUtcIso(report.reviewed_at)})`
        : reviewMeta.label,
    ],
    [
      'Signataire Client & Consentement',
      effectiveSignerStr,
      'Horodatage & Position signature',
      effectiveSignTimeStr,
    ],
    [
      'Canal d’authentification client',
      authChannelLabel,
      'Décision réception distante',
      remoteDecisionSummary,
    ],
    [
      'Archive PV Cachet Humide',
      effectiveStampStr,
      'Rapprochement BC / Facture',
      proj?.po_number
        ? `${proj.po_number}${proj.client_ice ? ` · ICE ${proj.client_ice}` : ''}`
        : proj?.client_ice
        ? `ICE ${proj.client_ice}`
        : 'Réf. interne projet',
    ],
  ];

  doc.setDrawColor(227, 223, 215);
  doc.setLineWidth(0.2);

  certPairs.forEach(([lk, lv, rk, rv], idx) => {
    if (idx > 0) {
      doc.line(margin, cy, margin + contentW, cy);
    }
    doc.line(margin + halfCertW, cy, margin + halfCertW, cy + certRowH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(110, 105, 99);
    doc.text(lk.toUpperCase(), margin + 3, cy + 3.5);
    doc.text(rk.toUpperCase(), margin + halfCertW + 3, cy + 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(24, 23, 21);
    doc.text(doc.splitTextToSize(lv, halfCertW - 6)[0] || '', margin + 3, cy + 7.6);
    doc.text(doc.splitTextToSize(rv, halfCertW - 6)[0] || '', margin + halfCertW + 3, cy + 7.6);

    cy += certRowH;
  });

  // Bandeau Empreinte cryptographique SHA-256
  doc.setFillColor(244, 241, 234);
  doc.rect(margin + 0.2, cy, contentW - 0.4, certHashH, 'F');
  doc.line(margin, cy, margin + contentW, cy);
  doc.line(margin, cy + certHashH, margin + contentW, cy + certHashH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(110, 105, 99);
  const hashLabel =
    report.integrity_schema === 'quantro-pv-v3'
      ? 'EMPREINTE D’INTÉGRITÉ SHA-256 (SCELLEMENT SERVEUR · QUANTRO-PV-V3) :'
      : report.integrity_sha256
      ? 'EMPREINTE D’INTÉGRITÉ SHA-256 (WEB CRYPTO · QUANTRO-PV-V2) :'
      : 'EMPREINTE SHA-256 INDICATIVE (BROUILLON NON SCELLÉ) :';
  doc.text(hashLabel, margin + 3, cy + 4.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(24, 23, 21);
  doc.text(computedHash, margin + 3, cy + 10.2);

  cy += certHashH;

  // Mention légale Loi 43-20 / Art. 334 C. Com. / CNDP Loi 09-08
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(110, 105, 99);
  const legalNotice =
    'Preuve littérale commerciale (Art. 334 Code de commerce & Loi 43-20). Conformité CNDP (Loi 09-08) : signature graphique statique sans captation biométrique dynamique (ni pression ni vitesse) et géolocalisation ponctuelle sur consentement explicite.';
  const noticeLines = doc.splitTextToSize(legalNotice, contentW - 6);
  doc.text(noticeLines, margin + 3, cy + 3.8);

  y += certTotalH + 4;

  // --- PIED DE PAGE LÉGAL MARQUE BLANCHE SUR CHAQUE PAGE ---
  const legalLine1 = buildLegalIdentityLine(branding);
  const legalLine2 = [branding?.address, branding?.contactEmail, branding?.footerNote]
    .filter(Boolean)
    .join(' · ');

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(227, 223, 215);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 16, pageW - margin, pageH - 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(95, 90, 84);
    doc.text(doc.splitTextToSize(legalLine1, contentW - 24)[0] || '', margin, pageH - 11.5);
    if (legalLine2) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(135, 130, 122);
      doc.text(doc.splitTextToSize(legalLine2, contentW - 24)[0] || '', margin, pageH - 7.5);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 115, 108);
    doc.text(`Page ${p} / ${totalPages}`, pageW - margin, pageH - 11.5, { align: 'right' });
  }

  const fileName = buildSafeFilename(refCode, report.task?.title || 'rapport', 'pdf');
  doc.save(fileName);
  return fileName;
}

/**
 * Exporte un rapport de fin de tâche en Word (.docx) éditable habillé à la marque de la PME
 */
export async function exportReportToDocx(
  report: TaskReport,
  branding?: WhiteLabelBranding
): Promise<string> {
  if (isReportSealed(report)) {
    throw new Error(
      'Ce procès-verbal est scellé (signé ou validé) : seul l’export PDF scellé est autorisé afin de garantir l’intégrité probante (Loi 43-20).'
    );
  }

  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
    ShadingType,
    AlignmentType,
    ImageRun,
  } = await import('docx');

  const [images, logo] = await Promise.all([
    loadReportImages(report.attachments),
    loadBrandLogo(branding?.logoPath),
  ]);

  const brandName = (branding?.organizationName || 'QUANTRO').toUpperCase();
  const brandHex = cleanHexNoHash(branding?.brandColor);
  const refCode = report.reference_code || `QTR-${report.id.slice(0, 6).toUpperCase()}`;
  const emitDate = new Date(report.created_at).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const employeeName = formatPerson(report.employee);
  const deliveryMeta = DELIVERY_META[report.delivery_status] ?? DELIVERY_META.conforme;
  const reviewMeta = REVIEW_META[report.review_status] ?? REVIEW_META.en_attente;
  const variance = computeScheduleVariance(report.task?.deadline, report.created_at);
  const proj = report.task?.project;

  const borderSpec = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'DDD8CE',
  };
  const cellBorders = {
    top: borderSpec,
    bottom: borderSpec,
    left: borderSpec,
    right: borderSpec,
  };

  const makeMetaCell = (label: string, value: string, shaded = false, widthPct = 50) =>
    new TableCell({
      borders: cellBorders,
      shading: shaded ? { type: ShadingType.CLEAR, fill: 'FAF9F6' } : undefined,
      margins: { top: 100, bottom: 100, left: 140, right: 140 },
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      children: [
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: label.toUpperCase(),
              bold: true,
              size: 15,
              color: '6E6963',
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: value,
              size: 20,
              color: '181715',
              font: 'Calibri',
            }),
          ],
        }),
      ],
    });

  const makeSectionTitle = (title: string) =>
    new Paragraph({
      spacing: { before: 320, after: 140 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 8, color: brandHex },
      },
      children: [
        new TextRun({
          text: title.toUpperCase(),
          bold: true,
          size: 21,
          color: '181715',
          font: 'Calibri',
        }),
      ],
    });

  const execSummary =
    report.generated_report?.trim() ||
    buildExecutiveSummary({
      taskTitle: report.task?.title,
      projectName: proj?.name,
      employeeName,
      deliveryStatus: report.delivery_status,
      timeSpent: report.time_spent,
      qualityRating: report.quality_rating,
      difficulties: report.difficulties,
      solutions: report.solutions,
      checklist: report.checklist,
    });

  const headerParagraphs: DocxParagraph[] = [];
  if (logo) {
    const scale = Math.min(1, 130 / logo.width, 48 / logo.height);
    headerParagraphs.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new ImageRun({
            type: 'png',
            data: logo.bytes,
            transformation: {
              width: Math.max(20, Math.round(logo.width * scale)),
              height: Math.max(16, Math.round(logo.height * scale)),
            },
          }),
        ],
      })
    );
  }

  headerParagraphs.push(
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: `${brandName}  ·  `,
          bold: true,
          size: 26,
          color: 'F6F4EF',
          font: 'Calibri',
        }),
        new TextRun({
          text: refCode,
          bold: true,
          size: 22,
          color: 'E58E7A',
          font: 'Consolas',
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Procès-verbal / Rapport d’intervention (Brouillon éditable) — Émis le ${emitDate} — ${deliveryMeta.shortLabel} · ${reviewMeta.label}`,
          size: 18,
          color: 'C8C2B8',
          font: 'Calibri',
        }),
      ],
    })
  );

  const metaTableRows: DocxTableRow[] = [];
  if (proj?.client_name || proj?.po_number || proj?.client_ice) {
    const clientDisplay = proj?.client_name
      ? `${proj.client_name}${proj.client_ice ? ` (ICE : ${proj.client_ice})` : ''}`
      : proj?.client_ice
      ? `ICE : ${proj.client_ice}`
      : 'Non renseigné';
    metaTableRows.push(
      new TableRow({
        children: [
          makeMetaCell('Client / Maître d’ouvrage', clientDisplay, true),
          makeMetaCell('N° BC / Marché / Contrat', proj?.po_number || 'Non spécifié', true),
        ],
      })
    );
  }

  metaTableRows.push(
    new TableRow({
      children: [
        makeMetaCell('Projet / Chantier', proj?.name || 'Non spécifié'),
        makeMetaCell(
          'Intervenant',
          report.employee?.specialty ? `${employeeName} (${report.employee.specialty})` : employeeName
        ),
      ],
    }),
    new TableRow({
      children: [
        makeMetaCell(
          'Localisation / Site',
          report.location || proj?.location || 'Non spécifiée',
          true
        ),
        makeMetaCell('Temps consacré', formatTimeSpent(report.time_spent), true),
      ],
    }),
    new TableRow({
      children: [
        makeMetaCell(
          'Échéance / Écart',
          report.task?.deadline
            ? `${new Date(report.task.deadline).toLocaleDateString('fr-FR')}${variance ? ` (${variance.label})` : ''}`
            : 'Sans échéance'
        ),
        makeMetaCell('Auto-évaluation', formatQualityLabel(report.quality_rating)),
      ],
    }),
    new TableRow({
      children: [
        makeMetaCell('État de livraison', deliveryMeta.label, true),
        makeMetaCell('Statut validation', reviewMeta.label, true),
      ],
    })
  );

  const children: (DocxParagraph | DocxTable)[] = [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: '161513' },
              margins: { top: 200, bottom: 200, left: 220, right: 220 },
              borders: {
                top: { style: BorderStyle.NONE, size: 0, color: '161513' },
                left: { style: BorderStyle.NONE, size: 0, color: '161513' },
                right: { style: BorderStyle.NONE, size: 0, color: '161513' },
                bottom: { style: BorderStyle.SINGLE, size: 18, color: brandHex },
              },
              children: headerParagraphs,
            }),
          ],
        }),
      ],
    }),

    new Paragraph({
      spacing: { before: 280, after: 200 },
      children: [
        new TextRun({
          text: report.task?.title || 'Tâche sans titre',
          bold: true,
          size: 30,
          color: '181715',
          font: 'Calibri',
        }),
      ],
    }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: metaTableRows,
    }),

    new Paragraph({ spacing: { before: 220, after: 0 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: 'FAF8F4' },
              margins: { top: 140, bottom: 140, left: 180, right: 180 },
              borders: {
                top: { style: BorderStyle.NONE, size: 0, color: 'FAF8F4' },
                right: { style: BorderStyle.NONE, size: 0, color: 'FAF8F4' },
                bottom: { style: BorderStyle.NONE, size: 0, color: 'FAF8F4' },
                left: { style: BorderStyle.SINGLE, size: 18, color: brandHex },
              },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: 'SYNTHÈSE EXÉCUTIVE',
                      bold: true,
                      size: 17,
                      color: brandHex,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: execSummary,
                      size: 20,
                      color: '23201D',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),

    makeSectionTitle('1. Résumé détaillé des travaux'),
    new Paragraph({
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: report.summary || 'Non renseigné',
          size: 21,
          color: '2D2A26',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  if (report.checklist.length > 0) {
    children.push(makeSectionTitle('2. Points de contrôle qualité'));
    for (const item of report.checklist) {
      children.push(
        new Paragraph({
          spacing: { after: 80 },
          children: [
            new TextRun({
              text: item.checked ? '☑  ' : '☐  ',
              bold: true,
              size: 20,
              color: item.checked ? '1E5641' : '8E8982',
            }),
            new TextRun({
              text: item.label,
              size: 20,
              color: item.checked ? '181715' : '6E6963',
              font: 'Calibri',
            }),
          ],
        })
      );
    }
  }

  if (report.difficulties?.trim() || report.solutions?.trim()) {
    children.push(makeSectionTitle('Difficultés rencontrées & Solutions apportées'));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders: cellBorders,
                shading: { type: ShadingType.CLEAR, fill: 'F6F4EF' },
                margins: { top: 100, bottom: 100, left: 140, right: 140 },
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: 'DIFFICULTÉS / ALÉAS',
                        bold: true,
                        size: 17,
                        color: '9A5B13',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                borders: cellBorders,
                shading: { type: ShadingType.CLEAR, fill: 'F6F4EF' },
                margins: { top: 100, bottom: 100, left: 140, right: 140 },
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: 'SOLUTIONS APPORTÉES',
                        bold: true,
                        size: 17,
                        color: '1E5641',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new TableRow({
            children: [
              new TableCell({
                borders: cellBorders,
                margins: { top: 120, bottom: 120, left: 140, right: 140 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: report.difficulties?.trim() || 'Aucune difficulté signalée.',
                        size: 20,
                        color: '2D2A26',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                borders: cellBorders,
                margins: { top: 120, bottom: 120, left: 140, right: 140 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: report.solutions?.trim() || 'Aucune action corrective spécifique.',
                        size: 20,
                        color: '2D2A26',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  if (report.recommendations?.trim()) {
    children.push(makeSectionTitle('Recommandations & Actions de suivi'));
    children.push(
      new Paragraph({
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: report.recommendations.trim(),
            size: 21,
            color: '2D2A26',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  const nonImages = report.attachments.filter((a) => !isImageAttachment(a));
  if (images.length > 0 || nonImages.length > 0) {
    children.push(makeSectionTitle(`Preuves visuelles & Documents joints (${report.attachments.length})`));

    for (const img of images) {
      const maxW = 440;
      const scale = Math.min(1, maxW / img.width);
      const drawW = Math.round(img.width * scale);
      const drawH = Math.round(img.height * scale);

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 60 },
          children: [
            new ImageRun({
              type: 'png',
              data: img.bytes,
              transformation: { width: drawW, height: drawH },
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 180 },
          children: [
            new TextRun({
              text: img.attachment.caption?.trim() || img.attachment.name,
              italics: true,
              size: 17,
              color: '6E6963',
              font: 'Calibri',
            }),
          ],
        })
      );
    }

    for (const file of nonImages) {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `• ${file.name}${file.caption ? ` — ${file.caption}` : ''}`,
              size: 19,
              color: '2D2A26',
              font: 'Calibri',
            }),
          ],
        })
      );
    }
  }

  // Bloc Visas
  children.push(new Paragraph({ spacing: { before: 280, after: 0 } }));
  const reviewerName = report.reviewer ? formatPerson(report.reviewer) : 'En attente de visa';
  const reviewDateStr = report.reviewed_at
    ? new Date(report.reviewed_at).toLocaleDateString('fr-FR')
    : '—';
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeMetaCell('Intervenant', `${employeeName} · Le ${emitDate}`, true, 33),
            makeMetaCell(
              'Visa Direction',
              `${reviewMeta.label} — ${reviewerName} (${reviewDateStr})`,
              true,
              34
            ),
            makeMetaCell(
              'Visa & Cachet Client',
              proj?.client_name || 'Signature & cachet :',
              true,
              33
            ),
          ],
        }),
      ],
    })
  );

  // Pied de page légal
  children.push(
    new Paragraph({
      spacing: { before: 260 },
      border: {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'DDD8CE' },
      },
      children: [
        new TextRun({
          text: buildLegalIdentityLine(branding),
          bold: true,
          size: 16,
          color: '6E6963',
          font: 'Calibri',
        }),
      ],
    })
  );
  if (branding?.address || branding?.footerNote) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: [branding?.address, branding?.footerNote].filter(Boolean).join(' — '),
            size: 15,
            color: '8E8982',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  const wordDoc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 900, right: 900, bottom: 900, left: 900 } },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(wordDoc);
  const fileName = buildSafeFilename(refCode, report.task?.title || 'rapport', 'docx');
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

/**
 * Exporte un dossier consolidé PDF regroupant tous les rapports d'un même projet (Marque Blanche + BC/ICE)
 */
export async function exportConsolidatedProjectPdf(
  projectName: string,
  reports: TaskReport[],
  branding?: WhiteLabelBranding
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const logo = await loadBrandLogo(branding?.logoPath);
  const brandName = (branding?.organizationName || 'QUANTRO').toUpperCase();
  const [ar, ag, ab] = hexToRgb(branding?.brandColor);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const bottomLimit = pageH - 24;

  let y = 0;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  doc.setFillColor(22, 21, 19);
  doc.rect(0, 0, pageW, 34, 'F');
  doc.setFillColor(ar, ag, ab);
  doc.rect(0, 34, pageW, 1.5, 'F');

  let titleStartX = margin;
  if (logo) {
    const boxW = 22;
    const boxH = 14;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, 9.5, boxW, boxH, 1.5, 1.5, 'F');
    const scale = Math.min((boxW - 3) / logo.width, (boxH - 2.5) / logo.height);
    const dw = logo.width * scale;
    const dh = logo.height * scale;
    doc.addImage(logo.dataUrl, 'PNG', margin + (boxW - dw) / 2, 9.5 + (boxH - dh) / 2, dw, dh);
    titleStartX = margin + boxW + 4;
  }

  doc.setTextColor(246, 244, 239);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(`${brandName} · DOSSIER PROJET CONSOLIDÉ`, titleStartX, 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(215, 210, 202);
  const firstProj = reports[0]?.task?.project;
  const subProjectLine = [
    projectName,
    firstProj?.client_name ? `Client : ${firstProj.client_name}` : null,
    firstProj?.po_number ? `BC : ${firstProj.po_number}` : null,
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(doc.splitTextToSize(subProjectLine, contentW - 32)[0] || projectName, titleStartX, 23);

  doc.setFontSize(8.2);
  doc.setTextColor(175, 170, 162);
  doc.text(`Édité le ${new Date().toLocaleDateString('fr-FR')}`, pageW - margin, 15.5, {
    align: 'right',
  });

  y = 44;

  const totalHours = reports.reduce((acc, r) => acc + (Number(r.time_spent) || 0), 0);
  const validatedCount = reports.filter((r) => r.review_status === 'valide').length;
  const conformeCount = reports.filter((r) => r.delivery_status === 'conforme').length;
  const conformePct = reports.length > 0 ? Math.round((conformeCount / reports.length) * 100) : 0;

  const kpis = [
    ['Rapports inclus', String(reports.length)],
    ['Heures cumulées', `${totalHours.toFixed(1)} h`],
    ['Rapports validés', `${validatedCount} / ${reports.length}`],
    ['Taux conformité', `${conformePct} %`],
  ];
  const kpiW = contentW / 4;
  doc.setDrawColor(221, 216, 206);
  kpis.forEach(([label, val], idx) => {
    const x = margin + idx * kpiW;
    doc.setFillColor(250, 249, 246);
    doc.rect(x, y, kpiW, 18, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(110, 105, 99);
    doc.text(label.toUpperCase(), x + 3, y + 6);
    doc.setFont('courier', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(24, 23, 21);
    doc.text(val, x + 3, y + 14);
  });

  y += 26;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 23, 21);
  doc.text('TABLEAU RÉCAPITULATIF DES INTERVENTIONS', margin, y);
  y += 5;

  const cols = [26, 62, 36, 18, 36];
  const headers = ['Réf.', 'Tâche', 'Intervenant', 'Temps', 'Statut'];

  doc.setFillColor(24, 23, 21);
  doc.rect(margin, y, contentW, 7.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(246, 244, 239);
  let cx = margin;
  headers.forEach((h, i) => {
    doc.text(h, cx + 2, y + 5);
    cx += cols[i];
  });
  y += 7.5;

  reports.forEach((r, idx) => {
    ensureSpace(8.5);
    doc.setFillColor(
      idx % 2 === 0 ? 255 : 250,
      idx % 2 === 0 ? 255 : 249,
      idx % 2 === 0 ? 255 : 246
    );
    doc.setDrawColor(231, 227, 219);
    doc.rect(margin, y, contentW, 8, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(24, 23, 21);
    const vals = [
      r.reference_code || r.id.slice(0, 8),
      r.task?.title || '—',
      formatPerson(r.employee),
      formatTimeSpent(r.time_spent),
      REVIEW_META[r.review_status]?.label || r.review_status,
    ];
    let rx = margin;
    vals.forEach((v, i) => {
      const txt = doc.splitTextToSize(v, cols[i] - 3)[0] || '';
      doc.text(txt, rx + 2, y + 5.3);
      rx += cols[i];
    });
    y += 8;
  });

  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 23, 21);
  ensureSpace(12);
  doc.text('DÉTAIL DES RAPPORTS D’INTERVENTION', margin, y);
  y += 6;

  for (const r of reports) {
    const summaryLines = doc.splitTextToSize(r.summary || '', contentW - 8);
    const recLines = r.recommendations
      ? doc.splitTextToSize(`Recommandations : ${r.recommendations}`, contentW - 8)
      : [];
    const blockH =
      16 +
      summaryLines.length * 4.5 +
      (recLines.length > 0 ? recLines.length * 4.5 + 3 : 0);
    ensureSpace(blockH + 4);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(221, 216, 206);
    doc.rect(margin, y, contentW, blockH, 'FD');
    doc.setFillColor(ar, ag, ab);
    doc.rect(margin, y, 1.4, blockH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(24, 23, 21);
    doc.text(`${r.reference_code || ''} · ${r.task?.title || 'Tâche'}`, margin + 4, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(110, 105, 99);
    doc.text(
      `${formatPerson(r.employee)}  |  ${formatTimeSpent(r.time_spent)}  |  ${DELIVERY_META[r.delivery_status]?.shortLabel}  |  ${formatQualityLabel(r.quality_rating)}`,
      margin + 4,
      y + 11
    );

    doc.setFontSize(8.6);
    doc.setTextColor(40, 37, 34);
    doc.text(summaryLines, margin + 4, y + 16);

    if (recLines.length > 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(110, 105, 99);
      doc.text(recLines, margin + 4, y + 16 + summaryLines.length * 4.5 + 2);
    }

    y += blockH + 4;
  }

  const legalLine1 = buildLegalIdentityLine(branding);
  const legalLine2 = [branding?.address, branding?.contactEmail, branding?.footerNote]
    .filter(Boolean)
    .join(' · ');

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(227, 223, 215);
    doc.line(margin, pageH - 16, pageW - margin, pageH - 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(95, 90, 84);
    doc.text(doc.splitTextToSize(legalLine1, contentW - 24)[0] || '', margin, pageH - 11.5);
    if (legalLine2) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(135, 130, 122);
      doc.text(doc.splitTextToSize(legalLine2, contentW - 24)[0] || '', margin, pageH - 7.5);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 115, 108);
    doc.text(`Page ${p} / ${totalPages}`, pageW - margin, pageH - 11.5, { align: 'right' });
  }

  const fileName = buildSafeFilename('dossier_projet', projectName, 'pdf');
  doc.save(fileName);
  return fileName;
}
