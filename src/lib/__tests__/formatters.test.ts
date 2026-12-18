import { describe, expect, it } from 'vitest';
import {
  cleanAndFormatNotes,
  computeScheduleVariance,
  formatQualityLabel,
  formatTimeSpent,
  parseAttachments,
  parseChecklist,
} from '@/lib/reportFormatters';
import {
  SECTOR_PACKS,
  computeDurationFromTimes,
  normalizeSectorPackId,
  parseTechnicalReadings,
} from '@/lib/sectorPacks';

describe('reportFormatters', () => {
  it('formate les durées et la qualité', () => {
    expect(formatTimeSpent(null)).toBe('Non renseigné');
    expect(formatTimeSpent(2.5)).toBe('2.5 h');
    expect(formatQualityLabel('')).toBe('Non renseignée');
  });

  it('ignore les pièces jointes et points de contrôle invalides', () => {
    expect(parseAttachments([{ name: 'a', path: '' }, null, { path: 'x/y.png', size: 3 }])).toEqual([
      { name: 'Fichier', path: 'x/y.png', size: 3, type: undefined, caption: undefined },
    ]);
    expect(parseChecklist([{ label: ' ' }, { label: 'OK', checked: 1 }])).toEqual([
      { label: 'OK', checked: true },
    ]);
    expect(parseAttachments('nope')).toEqual([]);
  });

  it('met en forme les notes sans API externe', () => {
    expect(cleanAndFormatNotes('- câble posé\n- test ok!')).toBe('• Câble posé.\n• Test ok!');
    expect(cleanAndFormatNotes('')).toBe('');
  });

  it('calcule l’écart au délai', () => {
    expect(computeScheduleVariance('2026-12-10', '2026-12-08T09:00:00')?.label).toBe('Avance (2 j)');
    expect(computeScheduleVariance('2026-12-10', '2026-12-08T23:59:59')?.label).toBe('Avance (2 j)');
    expect(computeScheduleVariance('2026-12-10', '2026-12-11T00:30:00')?.label).toBe('Retard (+1 j)');
    expect(computeScheduleVariance('2026-12-10', '2026-12-13T10:00:00')?.label).toBe('Retard (+3 j)');
    expect(computeScheduleVariance(null, new Date())).toBeNull();
  });

  it('affiche « Dans les délais » pour une tâche terminée le jour de l’échéance', () => {
    expect(computeScheduleVariance('2026-12-10', '2026-12-10T08:00:00')?.label).toBe('Dans les délais');
    expect(computeScheduleVariance('2026-12-10', '2026-12-10T23:30:00')?.label).toBe('Dans les délais');
    expect(computeScheduleVariance('2026-12-10', 'pas une date')).toBeNull();
  });
});

describe('sectorPacks', () => {
  it('expose les packs métiers avec 4 jalons chacun hors standard', () => {
    for (const id of ['it_securite', 'solaire_pv', 'cvc_multitech'] as const) {
      expect(SECTOR_PACKS[id]).toBeDefined();
      expect(SECTOR_PACKS[id].milestoneTasks.length).toBe(4);
    }
    expect(normalizeSectorPackId('inconnu')).toBe('standard');
  });

  it('calcule la durée sur site, y compris de nuit', () => {
    expect(computeDurationFromTimes('08:30', '13:00')).toBe(4.5);
    expect(computeDurationFromTimes('22:00', '02:00')).toBe(4);
    expect(computeDurationFromTimes('8h', '13:00')).toBeNull();
  });

  it('normalise les relevés techniques', () => {
    expect(parseTechnicalReadings([{ label: ' Voc ', value: '640', status: 'x' }, {}])).toEqual([
      { label: 'Voc', reference_sn: '', value: '640', status: 'conforme' },
    ]);
  });
});
