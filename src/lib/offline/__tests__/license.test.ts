import { describe, expect, it } from 'vitest';
import {
  OFFLINE_LICENSE_DAYS,
  isOfflineLicenseValid,
  offlineDaysLeft,
  readOfflineLicense,
  renewOfflineLicense,
  revokeOfflineLicense,
} from '../license';

const DAY = 24 * 60 * 60 * 1000;

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('licence hors ligne', () => {
  const t0 = Date.UTC(2026, 11, 18);

  it('reste valide 14 jours après la dernière synchronisation', () => {
    const storage = memoryStorage();
    renewOfflineLicense('u1', t0, storage);
    const license = readOfflineLicense('u1', storage);
    expect(OFFLINE_LICENSE_DAYS).toBe(14);
    expect(isOfflineLicenseValid(license, t0 + 13 * DAY)).toBe(true);
    expect(isOfflineLicenseValid(license, t0 + 14 * DAY)).toBe(true);
    expect(isOfflineLicenseValid(license, t0 + 14 * DAY + 1)).toBe(false);
    expect(offlineDaysLeft(license, t0 + 10 * DAY)).toBe(4);
    expect(offlineDaysLeft(license, t0 + 15 * DAY)).toBe(0);
  });

  it("n'est pas partagée entre utilisateurs et peut être révoquée", () => {
    const storage = memoryStorage();
    renewOfflineLicense('u1', t0, storage);
    expect(readOfflineLicense('u2', storage)).toBeNull();
    revokeOfflineLicense('u1', storage);
    expect(readOfflineLicense('u1', storage)).toBeNull();
  });

  it('refuse une licence trafiquée ou une horloge reculée', () => {
    const storage = memoryStorage();
    storage.setItem(
      'quantro.offline-license.u1',
      JSON.stringify({ userId: 'u1', validatedAt: t0, validUntil: t0 + 365 * DAY }),
    );
    expect(readOfflineLicense('u1', storage)).toBeNull();
    storage.setItem('quantro.offline-license.u1', 'pas du json');
    expect(readOfflineLicense('u1', storage)).toBeNull();
    const license = renewOfflineLicense('u1', t0, storage);
    expect(isOfflineLicenseValid(license, t0 - 3 * DAY)).toBe(false);
    expect(isOfflineLicenseValid(null, t0)).toBe(false);
  });
});
