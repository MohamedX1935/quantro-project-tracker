import { describe, expect, it } from 'vitest';
import {
  buildClientReceptionWhatsAppUrl,
  buildContactLinks,
  buildReceptionUrl,
  decisionNeedsComment,
  isReserveSettled,
  RECEPTION_CHANNEL_LABELS,
  reserveStatus,
} from '@/lib/reception';

const lifted = { delivery_status: 'avec_reserves', reserve_lifted_at: '2026-12-10T10:00:00Z' };

describe('reserveStatus', () => {
  it('ne change rien en mode souple (comportement historique)', () => {
    expect(reserveStatus({ delivery_status: 'conforme', reserve_lifted_at: null }, [])).toBe('aucune');
    expect(reserveStatus({ delivery_status: 'avec_reserves', reserve_lifted_at: null }, [])).toBe('en_cours');
    expect(reserveStatus(lifted, [])).toBe('levees');
    expect(isReserveSettled(reserveStatus(lifted, []))).toBe(true);
  });

  it('exige le visa du client en mode strict', () => {
    expect(reserveStatus(lifted, [], 'strict')).toBe('correction_soumise');
    expect(isReserveSettled('correction_soumise')).toBe(false);
    const ok = [{ purpose: 'levee_reserves' as const, decision: 'reserves_levees' as const, received_at: '2026-12-11T09:00:00Z' }];
    expect(reserveStatus(lifted, ok, 'strict')).toBe('levees_par_client');
  });

  it('retient la dernière réponse postérieure à la levée', () => {
    const answers = [
      { purpose: 'levee_reserves' as const, decision: 'reserves_maintenues' as const, received_at: '2026-12-11T09:00:00Z' },
      { purpose: 'levee_reserves' as const, decision: 'reserves_levees' as const, received_at: '2026-12-12T09:00:00Z' },
      // réponse antérieure à la levée actuelle : ignorée
      { purpose: 'levee_reserves' as const, decision: 'reserves_levees' as const, received_at: '2026-12-01T09:00:00Z' },
    ];
    expect(reserveStatus(lifted, answers, 'strict')).toBe('levees_par_client');
    expect(reserveStatus(lifted, answers.slice(0, 1), 'souple')).toBe('maintenues_par_client');
  });

  it('demande un motif pour toute réponse négative', () => {
    expect(decisionNeedsComment('accepte')).toBe(false);
    expect(decisionNeedsComment('refuse')).toBe(true);
    expect(decisionNeedsComment('reserves_maintenues')).toBe(true);
  });

  it('construit l’URL publique du lien', () => {
    expect(buildReceptionUrl('ab'.repeat(32), 'https://app.quantro.ma')).toBe(
      `https://app.quantro.ma/reception/${'ab'.repeat(32)}`
    );
  });
});

describe('buildContactLinks', () => {
  it('normalise un numéro marocain local', () => {
    const links = buildContactLinks('06 12 34 56 78', 'PV-2026-0001');
    expect(links?.tel).toBe('tel:+212612345678');
    expect(links?.whatsapp).toBe(
      'https://wa.me/212612345678?text=' +
        encodeURIComponent('Bonjour, je vous contacte au sujet du document PV-2026-0001.')
    );
  });

  it('accepte les formats internationaux', () => {
    expect(buildContactLinks('+212 5 22 00 00 00')?.tel).toBe('tel:+212522000000');
    expect(buildContactLinks('00212612345678')?.tel).toBe('tel:+212612345678');
  });

  it('ignore un numéro absent ou incomplet', () => {
    expect(buildContactLinks(null)).toBeNull();
    expect(buildContactLinks('')).toBeNull();
    expect(buildContactLinks('1234')).toBeNull();
  });
});

describe('buildClientReceptionWhatsAppUrl', () => {
  it('pré-adresse le lien WhatsApp vers le numéro officiel marocain du client', () => {
    const url = buildClientReceptionWhatsAppUrl({
      phone: '06 11 22 33 44',
      url: 'https://quantro.ma/reception/abc123',
      purpose: 'pv',
      referenceCode: 'QTR-2026-0042',
      projectName: 'Centrale Solaire 100 kWc',
      organizationName: 'Atlas Energie',
      recipientName: 'M. El Fassi',
    });
    expect(url.startsWith('https://wa.me/212611223344?text=')).toBe(true);
    const decoded = decodeURIComponent(url.split('?text=')[1]);
    expect(decoded).toContain('Bonjour M. El Fassi');
    expect(decoded).toContain('QTR-2026-0042');
    expect(decoded).toContain('https://quantro.ma/reception/abc123');
    expect(decoded).toContain('Atlas Energie');
  });

  it('ouvre wa.me générique sans numéro si aucun WhatsApp officiel n’est configuré', () => {
    const url = buildClientReceptionWhatsAppUrl({
      phone: null,
      url: 'https://quantro.ma/reception/xyz',
      purpose: 'levee_reserves',
    });
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('levée des réserves');
  });

  it('expose les libellés des canaux d’authentification', () => {
    expect(RECEPTION_CHANNEL_LABELS.client_remote_link).toContain('Terminal personnel');
    expect(RECEPTION_CHANNEL_LABELS.wet_stamp_upload).toContain('cachet humide');
  });
});
