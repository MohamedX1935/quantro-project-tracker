import type { User } from '@/contexts/AuthContext';
import { isOfflineLicenseValid, readOfflineLicense } from './license';

/**
 * Démarrage de l'application sans réseau : le profil (nom, rôle, entreprise)
 * est gardé sur l'appareil et réutilisé uniquement si la licence hors ligne de
 * cet utilisateur est valide. Effacé à la déconnexion.
 */
const KEY_PREFIX = 'quantro.offline-profile.';

export function saveOfflineProfile(user: User) {
  try {
    localStorage.setItem(KEY_PREFIX + user.id, JSON.stringify(user));
  } catch {
    /* stockage indisponible : pas de démarrage hors ligne */
  }
}

export function clearOfflineProfile(userId: string) {
  try {
    localStorage.removeItem(KEY_PREFIX + userId);
  } catch {
    /* rien à effacer */
  }
}

export function loadOfflineProfile(userId: string, now = Date.now()): User | null {
  if (!isOfflineLicenseValid(readOfflineLicense(userId), now)) return null;
  try {
    const raw = localStorage.getItem(KEY_PREFIX + userId);
    const parsed = raw ? (JSON.parse(raw) as User) : null;
    return parsed && parsed.id === userId && parsed.role !== 'root' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Hors ligne avec un jeton expiré, supabase-js ne rend plus la session (il ne
 * peut pas la rafraîchir) mais la garde en stockage : on en relit l'identifiant.
 */
export function readStoredSessionUserId(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !/^sb-.+-auth-token$/.test(key)) continue;
      const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as { user?: { id?: string } } | null;
      if (parsed?.user?.id) return parsed.user.id;
    }
  } catch {
    /* session illisible */
  }
  return null;
}

export function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const message = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error ?? '');
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message);
}
