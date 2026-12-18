import { toast } from '@/hooks/use-toast';

type ErrorLike = { code?: string; message?: string; details?: string } | Error | null | undefined;

/**
 * Traduit une erreur Supabase/Postgres en message compréhensible par l'utilisateur.
 * Les codes viennent des contraintes et déclencheurs de la base (RLS, scellement, CHECK, quotas).
 */
export function describeDbError(err: unknown, fallback = 'L’opération a échoué.'): string {
  const e = (err ?? {}) as { code?: string; message?: string };
  const message = e.message ?? '';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Vous êtes hors ligne. Réessayez une fois la connexion rétablie.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return 'Le serveur est injoignable. Vérifiez votre connexion puis réessayez.';
  }
  switch (e.code) {
    case '42501':
      return 'Action refusée : vos droits ne le permettent pas ou le document est scellé.';
    case '22007':
    case '22008':
      return 'Date ou heure invalide.';
    case '23505':
      return 'Cet élément existe déjà.';
    case '23503':
      return 'Un élément lié est introuvable ou a été supprimé.';
    case '23514':
      return 'Une valeur saisie ne respecte pas le format attendu.';
    case '22001':
      return 'Un texte saisi est trop long.';
    case '54000':
      return 'Trop d’enregistrements en peu de temps. Réessayez dans quelques minutes.';
    case 'PGRST116':
      return 'Élément introuvable ou accès refusé.';
    default:
      return fallback;
  }
}

/** Journalise l'erreur et l'affiche à l'utilisateur (toast). */
export function reportDbError(title: string, err: ErrorLike, fallback?: string): void {
  console.error(`${title}:`, err);
  toast({ title, description: describeDbError(err, fallback), variant: 'destructive' });
}

/** Message d'une erreur quelconque (exception JS, erreur Supabase), avec repli. */
export function errorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

/** Code Postgres/PostgREST d'une erreur, s'il existe. */
export function errorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return undefined;
}
