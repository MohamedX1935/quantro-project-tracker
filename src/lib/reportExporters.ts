import { supabase } from '@/integrations/supabase/client';
import type { TaskReport } from '@/hooks/useTaskReports';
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

interface LoadedImage {
  attachment: ReportAttachment;
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Télécharge une pièce jointe image depuis le bucket privé Supabase et la normalise en PNG via Canvas
 * (permet d'intégrer proprement WebP, PNG, JPEG dans jsPDF ET Word .docx sans erreur de codec).
 */
async function loadReportImages(attachments: ReportAttachment[]): Promise<LoadedImage[]> {
  const imageAttachments = attachments.filter(isImageAttachment);
  const loaded: LoadedImage[] = [];

  for (const att of imageAttachments) {
    try {
      const { data: blob, error } = await supabase.storage
        .from('task-reports')
        .download(att.path);

      if (error || !blob) continue;

      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = objectUrl;
        });

        // Limiter la résolution max pour garder des PDF/DOCX rapides et légers
        const maxDim = 1100;
        const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const targetW = Math.max(1, Math.round((img.naturalWidth || 600) * ratio));
        const targetH = Math.max(1, Math.round((img.naturalHeight || 400) * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/png', 0.92);
        const pngBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png', 0.92)
        );
        if (!pngBlob) continue;
        const arrayBuf = await pngBlob.arrayBuffer();

        loaded.push({
          attachment: att,
          dataUrl,
          bytes: new Uint8Array(arrayBuf),
          width: targetW,
          height: targetH,
        });
      } finally {
        URL.revokeObjectURL(objectUrl);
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
 * Exporte un rapport de fin de tâche en PDF professionnel mis en page (jsPDF)
 */
export async function exportReportToPdf(report: TaskReport): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const images = await loadReportImages(report.attachments);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const bottomLimit = pageH - 20;

  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  // --- EN-TÊTE OBSIDIENNE QUANTRO ---
  doc.setFillColor(22, 21, 19); // #161513
  doc.rect(0, 0, pageW, 34, 'F');
  // Filet Terracotta en bas de l'en-tête
  doc.setFillColor(200, 75, 49); // #C84B31
  doc.rect(0, 34, pageW, 1.4, 'F');

  // Emblème 4 quadrants Quantro (vectoriel natif)
  const lx = margin;
  const ly = 9.5;
  doc.setFillColor(36, 34, 31);
  doc.roundedRect(lx, ly, 12, 12, 1.8, 1.8, 'F');
  doc.setFillColor(246, 244, 239);
  doc.rect(lx + 2, ly + 2, 3.4, 3.4, 'F');
  doc.setFillColor(120, 115, 108);
  doc.rect(lx + 6.6, ly + 2, 3.4, 3.4, 'F');
  doc.rect(lx + 2, ly + 6.6, 3.4, 3.4, 'F');
  doc.setFillColor(200, 75, 49);
  doc.rect(lx + 6.6, ly + 6.6, 3.4, 3.4, 'F');

  // Titre & sous-titre
  doc.setTextColor(246, 244, 239);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('QUANTRO', lx + 16, 15.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(175, 170, 162);
  doc.text('RAPPORT D’INTERVENTION ET DE FIN DE TÂCHE', lx + 16, 20.8);

  // Référence + date à droite
  const refCode = report.reference_code || `QTR-${report.id.slice(0, 6).toUpperCase()}`;
  const emitDate = new Date(report.created_at).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(246, 244, 239);
  doc.text(refCode, pageW - margin, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(175, 170, 162);
  doc.text(`Émis le ${emitDate}`, pageW - margin, 20.5, { align: 'right' });

  // Badges de statut dans le bandeau droit
  const deliveryMeta = DELIVERY_META[report.delivery_status] ?? DELIVERY_META.conforme;
  const reviewMeta = REVIEW_META[report.review_status] ?? REVIEW_META.en_attente;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const badgeText = `${deliveryMeta.shortLabel.toUpperCase()}  ·  ${reviewMeta.label.toUpperCase()}`;
  doc.setTextColor(240, 180, 155);
  doc.text(badgeText, pageW - margin, 27.5, { align: 'right' });

  y = 43;

  // --- TITRE DE LA TÂCHE ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 23, 21);
  const titleLines = doc.splitTextToSize(report.task?.title || 'Tâche sans titre', contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 6 + 3;

  // --- CARTOUCHE DE MÉTADONNÉES (tableau 2 colonnes) ---
  const variance = computeScheduleVariance(report.task?.deadline, report.created_at);
  const employeeName = formatPerson(report.employee);
  const employeeLabel = report.employee?.specialty
    ? `${employeeName} (${report.employee.specialty})`
    : employeeName;

  const metaRows: [string, string, string, string][] = [
    ['Projet', report.task?.project?.name || 'Non spécifié', 'Intervenant', employeeLabel],
    [
      'Localisation / Site',
      report.location || report.task?.project?.location || 'Non spécifiée',
      'Temps consacré',
      formatTimeSpent(report.time_spent),
    ],
    [
      'Échéance / Écart',
      report.task?.deadline
        ? `${new Date(report.task.deadline).toLocaleDateString('fr-FR')}${variance ? ` (${variance.label})` : ''}`
        : 'Sans échéance',
      'Auto-évaluation',
      formatQualityLabel(report.quality_rating),
    ],
    [
      'État de livraison',
      deliveryMeta.label,
      'Statut validation',
      reviewMeta.label,
    ],
  ];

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

    // Col 1
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(110, 105, 99);
    doc.text(k1.toUpperCase(), margin + 3, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(24, 23, 21);
    doc.text(doc.splitTextToSize(v1, colW - 6)[0] || '', margin + 3, y + 8.8);

    // Col 2
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(110, 105, 99);
    doc.text(k2.toUpperCase(), margin + colW + 3, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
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
      projectName: report.task?.project?.name,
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

  doc.setFillColor(251, 241, 238); // #FBF1EE
  doc.rect(margin, y, contentW, execBoxH, 'F');
  doc.setFillColor(200, 75, 49); // #C84B31
  doc.rect(margin, y, 1.6, execBoxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(180, 54, 34);
  doc.text('SYNTHÈSE EXÉCUTIVE', margin + 5, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(35, 32, 29);
  doc.text(execLines, margin + 5, y + 10.5);
  y += execBoxH + 7;

  // Helper de titre de section
  const drawSectionHeader = (title: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(24, 23, 21);
    doc.text(title.toUpperCase(), margin, y);
    doc.setDrawColor(200, 75, 49);
    doc.setLineWidth(0.5);
    doc.line(margin, y + 1.8, margin + 22, y + 1.8);
    doc.setDrawColor(227, 223, 215);
    doc.setLineWidth(0.2);
    doc.line(margin + 22, y + 1.8, margin + contentW, y + 1.8);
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

  // --- CHECKLIST DE CONTRÔLE ---
  if (report.checklist.length > 0) {
    drawSectionHeader('2. Points de contrôle qualité');
    for (const item of report.checklist) {
      ensureSpace(6.5);
      if (item.checked) {
        doc.setFillColor(30, 86, 65);
        doc.roundedRect(margin, y - 3.2, 3.6, 3.6, 0.6, 0.6, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text('✓', margin + 0.7, y - 0.5);
      } else {
        doc.setDrawColor(160, 154, 145);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y - 3.2, 3.6, 3.6, 0.6, 0.6, 'S');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(item.checked ? 24 : 110, item.checked ? 23 : 105, item.checked ? 21 : 99);
      doc.text(item.label, margin + 6, y - 0.3);
      y += 6;
    }
    y += 4;
  }

  // --- TABLEAU COMPARATIF DIFFICULTÉS ↔ SOLUTIONS ---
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

    // En-tête du tableau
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

    // Corps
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

  // --- PREUVES VISUELLES (PHOTOS INTÉGRÉES) & PIÈCES JOINTES ---
  const nonImages = report.attachments.filter((a) => !isImageAttachment(a));
  if (images.length > 0 || nonImages.length > 0) {
    drawSectionHeader(`Preuves visuelles & Documents joints (${report.attachments.length})`);

    // Grille 2 colonnes pour les photos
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

  // --- BLOC VISA / SIGNATURE ---
  ensureSpace(34);
  y += 2;
  const halfW = contentW / 2;
  doc.setDrawColor(221, 216, 206);
  doc.setFillColor(250, 249, 246);
  doc.rect(margin, y, halfW, 26, 'FD');
  doc.rect(margin + halfW, y, halfW, 26, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(110, 105, 99);
  doc.text('RÉDIGÉ PAR (INTERVENANT)', margin + 3, y + 5);
  doc.text('VISA DIRECTION / VALIDATION', margin + halfW + 3, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 23, 21);
  doc.text(employeeName, margin + 3, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(110, 105, 99);
  doc.text(`Soumis le ${emitDate}`, margin + 3, y + 17.5);

  const reviewerName = report.reviewer ? formatPerson(report.reviewer) : 'En attente de visa';
  const reviewDateStr = report.reviewed_at
    ? new Date(report.reviewed_at).toLocaleDateString('fr-FR')
    : '—';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(reviewMeta.pdfColor[0], reviewMeta.pdfColor[1], reviewMeta.pdfColor[2]);
  doc.text(reviewMeta.label, margin + halfW + 3, y + 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 86, 80);
  doc.text(`${reviewerName} · ${reviewDateStr}`, margin + halfW + 3, y + 17);
  if (report.reviewer_comment) {
    const cmt = doc.splitTextToSize(`Note : ${report.reviewer_comment}`, halfW - 6)[0] || '';
    doc.text(cmt, margin + halfW + 3, y + 22);
  }

  // --- PIED DE PAGE PAGINÉ SUR CHAQUE PAGE ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(227, 223, 215);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 13, pageW - margin, pageH - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(135, 130, 122);
    doc.text(
      `Quantro · ${refCode} · ${report.task?.project?.name || ''}`,
      margin,
      pageH - 8
    );
    doc.text(`Page ${p} / ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  const fileName = buildSafeFilename(refCode, report.task?.title || 'rapport', 'pdf');
  doc.save(fileName);
  return fileName;
}

/**
 * Exporte un rapport de fin de tâche en document Word (.docx) mis en page avec tableaux et images intégrées
 */
export async function exportReportToDocx(report: TaskReport): Promise<string> {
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

  const images = await loadReportImages(report.attachments);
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

  const makeMetaCell = (label: string, value: string, shaded = false) =>
    new TableCell({
      borders: cellBorders,
      shading: shaded ? { type: ShadingType.CLEAR, fill: 'FAF9F6' } : undefined,
      margins: { top: 100, bottom: 100, left: 140, right: 140 },
      width: { size: 50, type: WidthType.PERCENTAGE },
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
        bottom: { style: BorderStyle.SINGLE, size: 8, color: 'C84B31' },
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
      projectName: report.task?.project?.name,
      employeeName,
      deliveryStatus: report.delivery_status,
      timeSpent: report.time_spent,
      qualityRating: report.quality_rating,
      difficulties: report.difficulties,
      solutions: report.solutions,
      checklist: report.checklist,
    });

  const children: any[] = [
    // En-tête sombre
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
                bottom: { style: BorderStyle.SINGLE, size: 18, color: 'C84B31' },
              },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: 'QUANTRO  ·  ',
                      bold: true,
                      size: 28,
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
                      text: `Rapport de fin de tâche — Émis le ${emitDate} — ${deliveryMeta.shortLabel} · ${reviewMeta.label}`,
                      size: 18,
                      color: 'C8C2B8',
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

    // Titre de tâche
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

    // Tableau métadonnées
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeMetaCell('Projet', report.task?.project?.name || 'Non spécifié', true),
            makeMetaCell(
              'Intervenant',
              report.employee?.specialty
                ? `${employeeName} (${report.employee.specialty})`
                : employeeName,
              true
            ),
          ],
        }),
        new TableRow({
          children: [
            makeMetaCell(
              'Localisation / Site',
              report.location || report.task?.project?.location || 'Non spécifiée'
            ),
            makeMetaCell('Temps consacré', formatTimeSpent(report.time_spent)),
          ],
        }),
        new TableRow({
          children: [
            makeMetaCell(
              'Échéance / Écart',
              report.task?.deadline
                ? `${new Date(report.task.deadline).toLocaleDateString('fr-FR')}${variance ? ` (${variance.label})` : ''}`
                : 'Sans échéance',
              true
            ),
            makeMetaCell('Auto-évaluation', formatQualityLabel(report.quality_rating), true),
          ],
        }),
        new TableRow({
          children: [
            makeMetaCell('État de livraison', deliveryMeta.label),
            makeMetaCell('Statut validation', reviewMeta.label),
          ],
        }),
      ],
    }),

    // Synthèse exécutive
    new Paragraph({ spacing: { before: 220, after: 0 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: 'FBF1EE' },
              margins: { top: 140, bottom: 140, left: 180, right: 180 },
              borders: {
                top: { style: BorderStyle.NONE, size: 0, color: 'FBF1EE' },
                right: { style: BorderStyle.NONE, size: 0, color: 'FBF1EE' },
                bottom: { style: BorderStyle.NONE, size: 0, color: 'FBF1EE' },
                left: { style: BorderStyle.SINGLE, size: 18, color: 'C84B31' },
              },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: 'SYNTHÈSE EXÉCUTIVE',
                      bold: true,
                      size: 17,
                      color: 'B43622',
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

    // Résumé des travaux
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

  // Checklist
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

  // Difficultés vs Solutions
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

  // Recommandations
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

  // Photos intégrées + pièces jointes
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

  // Bloc Visa / Signature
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
            makeMetaCell('Rédigé par (Intervenant)', `${employeeName} · Soumis le ${emitDate}`, true),
            makeMetaCell(
              'Visa Direction / Validation',
              `${reviewMeta.label} — ${reviewerName} (${reviewDateStr})${report.reviewer_comment ? ` · ${report.reviewer_comment}` : ''}`,
              true
            ),
          ],
        }),
      ],
    })
  );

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
 * Exporte un dossier consolidé PDF regroupant tous les rapports d'un même projet
 */
export async function exportConsolidatedProjectPdf(
  projectName: string,
  reports: TaskReport[]
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const bottomLimit = pageH - 20;

  let y = 0;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  // En-tête
  doc.setFillColor(22, 21, 19);
  doc.rect(0, 0, pageW, 34, 'F');
  doc.setFillColor(200, 75, 49);
  doc.rect(0, 34, pageW, 1.4, 'F');

  doc.setTextColor(246, 244, 239);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('QUANTRO · DOSSIER CONSOLIDÉ DE PROJET', margin, 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(215, 210, 202);
  doc.text(projectName, margin, 23.5);
  doc.setFontSize(8.5);
  doc.setTextColor(175, 170, 162);
  doc.text(
    `Généré le ${new Date().toLocaleDateString('fr-FR')}`,
    pageW - margin,
    15.5,
    { align: 'right' }
  );

  y = 44;

  // Bandeau KPI consolidés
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

  // Tableau récapitulatif
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 23, 21);
  doc.text('TABLEAU RÉCAPITULATIF DES INTERVENTIONS', margin, y);
  y += 5;

  const cols = [26, 62, 36, 18, 36]; // total = 178mm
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
    doc.setFillColor(idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 249, idx % 2 === 0 ? 255 : 246);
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

  // Fiches détaillées par rapport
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
    const blockH = 16 + summaryLines.length * 4.5 + (recLines.length > 0 ? recLines.length * 4.5 + 3 : 0);
    ensureSpace(blockH + 4);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(221, 216, 206);
    doc.rect(margin, y, contentW, blockH, 'FD');
    doc.setFillColor(200, 75, 49);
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

  // Pied de page paginé
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(227, 223, 215);
    doc.line(margin, pageH - 13, pageW - margin, pageH - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(135, 130, 122);
    doc.text(`Quantro · Dossier consolidé · ${projectName}`, margin, pageH - 8);
    doc.text(`Page ${p} / ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  const fileName = buildSafeFilename('dossier_projet', projectName, 'pdf');
  doc.save(fileName);
  return fileName;
}
