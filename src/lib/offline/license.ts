/**
 * Licence hors ligne : un appareil peut travailler sans réseau pendant
 * OFFLINE_LICENSE_DAYS jours après la dernière synchronisation réussie avec un
 * abonnement actif (organisation active + option hors ligne). Passé ce délai,
 * les données locales sont effacées et il faut se reconnecter.
 *
 * C'est un garde-fou côté appareil, pas une protection cryptographique : la
 * vraie barrière est côté serveur (public.sync_grants), qui coupe la
 * synchronisation et retire les données dès que l'abonnement s'arrête.
 */
export const OFFLINE_LICENSE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEY_PREFIX = 'quantro.offline-license.';

export interface OfflineLicense {
  userId: string;
  validatedAt: number;
  validUntil: number;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function renewOfflineLicense(userId: string, now = Date.now(), storage = defaultStorage()): OfflineLicense {
  const license = { userId, validatedAt: now, validUntil: now + OFFLINE_LICENSE_DAYS * DAY_MS };
  storage?.setItem(KEY_PREFIX + userId, JSON.stringify(license));
  return license;
}

export function readOfflineLicense(userId: string, storage = defaultStorage()): OfflineLicense | null {
  const raw = storage?.getItem(KEY_PREFIX + userId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OfflineLicense>;
    if (parsed.userId !== userId || typeof parsed.validUntil !== 'number' || typeof parsed.validatedAt !== 'number') {
      return null;
    }
    // Horloge reculée volontairement : la licence ne peut pas dépasser sa durée.
    if (parsed.validUntil - parsed.validatedAt > OFFLINE_LICENSE_DAYS * DAY_MS) return null;
    return parsed as OfflineLicense;
  } catch {
    return null;
  }
}

export function revokeOfflineLicense(userId: string, storage = defaultStorage()) {
  storage?.removeItem(KEY_PREFIX + userId);
}

export function isOfflineLicenseValid(license: OfflineLicense | null, now = Date.now()): boolean {
  if (!license) return false;
  // Une date système antérieure à la dernière validation est suspecte.
  if (now < license.validatedAt - DAY_MS) return false;
  return now <= license.validUntil;
}

export function offlineDaysLeft(license: OfflineLicense | null, now = Date.now()): number {
  if (!isOfflineLicenseValid(license, now) || !license) return 0;
  return Math.max(0, Math.ceil((license.validUntil - now) / DAY_MS));
}
