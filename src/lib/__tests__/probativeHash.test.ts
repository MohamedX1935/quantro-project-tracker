import { describe, expect, it } from 'vitest';
import { computeReportSha256, type CanonicalReportHashInput } from '@/lib/probativeUtils';

// Jeu de données figé : si l'algorithme de scellement change, les PV déjà scellés
// ne seraient plus vérifiables. Ces empreintes de référence doivent rester identiques.
const BASE: CanonicalReportHashInput = {
  task_id: '11111111-1111-1111-1111-111111111111',
  employee_id: '22222222-2222-2222-2222-222222222222',
  summary: '  Installation de 4 caméras IP et du NVR  ',
  difficulties: 'Accès toiture limité',
  solutions: 'Nacelle louée',
  recommendations: null,
  time_spent: 4.5,
  quality_rating: 'excellente',
  delivery_status: 'conforme',
  location: 'Casablanca',
  checklist: [
    { label: 'Tests de fonctionnement', checked: true },
    { label: 'Nettoyage du site', checked: false },
  ],
  attachments: [{ name: 'photo.jpg', path: 'u/t/photo.jpg', size: 1024 }],
  review_status: 'valide',
  reviewed_by: '33333333-3333-3333-3333-333333333333',
  reviewed_at: '2026-12-01T10:00:00.000Z',
  client_signer_name: 'Amina Benali',
  client_signer_role: 'Responsable site',
  client_signer_email: 'Amina@Example.ma',
  client_signature_path: 'u/t/sig.png',
  client_signed_at: '2026-12-01T09:30:00.000Z',
  client_consent_accepted: true,
  signed_latitude: 33.5731104,
  signed_longitude: -7.5898434,
} as CanonicalReportHashInput;

describe('computeReportSha256 (scellement quantro-pv-v2)', () => {
  it('produit une empreinte hexadécimale de 64 caractères', async () => {
    const hash = await computeReportSha256(BASE);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reste identique pour un PV sans relevés techniques (empreinte de référence)', async () => {
    expect(await computeReportSha256(BASE)).toMatchSnapshot();
  });

  it('reste identique pour un PV avec horaires et relevés S/N (empreinte de référence)', async () => {
    const hash = await computeReportSha256({
      ...BASE,
      arrival_time: '08:30',
      departure_time: '13:00',
      technical_readings: [
        { label: 'Caméra 1', reference_sn: ' SN-001 ', value: 'OK', status: 'conforme' },
      ],
    } as CanonicalReportHashInput);
    expect(hash).toMatchSnapshot();
  });

  it('est déterministe et insensible aux espaces de bord et à la casse de l’e-mail', async () => {
    const a = await computeReportSha256(BASE);
    const b = await computeReportSha256({
      ...BASE,
      summary: 'Installation de 4 caméras IP et du NVR',
      client_signer_email: 'amina@example.ma',
    });
    expect(a).toBe(b);
  });

  it('change dès qu’un champ probant est modifié', async () => {
    const a = await computeReportSha256(BASE);
    const fields: Partial<CanonicalReportHashInput>[] = [
      { summary: 'Autre résumé' },
      { time_spent: 5 },
      { delivery_status: 'avec_reserves' },
      { client_signer_name: 'Autre' },
      { client_signed_at: '2026-12-02T09:30:00.000Z' },
      { attachments: [] },
      { signed_latitude: 33.5731 },
    ];
    for (const f of fields) {
      expect(await computeReportSha256({ ...BASE, ...f } as CanonicalReportHashInput)).not.toBe(a);
    }
  });
});

describe('sha256OfBlob (empreinte du contenu des fichiers)', () => {
  it('calcule l’empreinte SHA-256 standard du contenu binaire', async () => {
    const { sha256OfBlob } = await import('@/lib/probativeUtils');
    const blob = { arrayBuffer: async () => new TextEncoder().encode('abc').buffer } as unknown as Blob;
    expect(await sha256OfBlob(blob)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });
});
