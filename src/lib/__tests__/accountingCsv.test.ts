import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAccountingCsv } from '@/lib/probativeUtils';
import type { TaskReport } from '@/hooks/useTaskReports';

let captured: Blob | null = null;

// Le Blob de jsdom n'implémente ni text() ni arrayBuffer() : lecture via FileReader.
const readBlob = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

beforeEach(() => {
  captured = null;
  // jsdom ne fournit pas createObjectURL : on le déclare avant de l'espionner
  if (!URL.createObjectURL) URL.createObjectURL = () => '';
  if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b: Blob | MediaSource) => {
    captured = b as Blob;
    return 'blob:test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

const report = {
  id: 'abcdef12-0000-0000-0000-000000000000',
  reference_code: 'QTR-2026-0042',
  created_at: '2026-12-01T08:00:00.000Z',
  client_signed_at: '2026-12-01T12:00:00.000Z',
  review_status: 'valide',
  reviewed_at: '2026-12-02T12:00:00.000Z',
  delivery_status: 'avec_reserves',
  reserve_lifted_at: null,
  client_signature_path: 'u/t/sig.png',
  client_signer_name: 'Amina "AB" Benali',
  client_signer_role: 'Responsable',
  stamped_pv_path: null,
  time_spent: 4.5,
  arrival_time: '08:30',
  departure_time: '13:00',
  technical_readings: [{ label: 'a', reference_sn: 'b', value: 'c', status: 'conforme' }],
  signed_latitude: 33.57,
  signed_longitude: -7.58,
  integrity_sha256: 'f'.repeat(64),
  employee: { first_name: 'Youssef', last_name: 'Alaoui', username: 'yalaoui' },
  task: {
    title: 'Pose NVR',
    project: { name: 'Siège', client_name: 'ACME', client_ice: '001234567000089', po_number: 'BC-77' },
  },
} as unknown as TaskReport;

describe('exportAccountingCsv (journal Loi 69-21)', () => {
  it('produit un CSV UTF-8 avec BOM, séparateur ; et la limite J+30', async () => {
    const name = exportAccountingCsv([report], { organizationName: 'Électro Sûr' } as never);
    expect(name).toMatch(/^journal_pv_facturation_electro_sur_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(captured).not.toBeNull();
    const buffer = await readBlob(captured as Blob);
    const bytes = new Uint8Array(buffer);
    const content = new TextDecoder().decode(bytes.slice(3));
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const [header, row] = content.split('\r\n');
    expect(header.split(';')).toHaveLength(23);
    expect(header).toContain('Limite_Emission_Facture_J30_Loi_69_21');
    const cells = row.split(';');
    expect(cells[0]).toBe('"QTR-2026-0042"');
    expect(cells[1]).toBe('"01/12/2026"');
    expect(cells[2]).toBe('"31/12/2026"');
    expect(cells[10]).toBe('="001234567000089"');
    expect(row).toContain('"Amina ""AB"" Benali"');
    expect(row).toContain('"Reserves actives"');
    expect(row).toContain('"4,5"');
  });
});
