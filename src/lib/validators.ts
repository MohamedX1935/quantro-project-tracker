/**
 * Règles de validation partagées entre l'interface et la base de données.
 * Les mêmes contraintes sont appliquées côté serveur (contraintes CHECK) :
 * l'interface ne fait qu'afficher un message clair avant l'envoi.
 */

/** Retire espaces, points et tirets saisis pour la lisibilité (ex. « 001 584 920 000 064 »). */
export function normalizeIce(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? '').replace(/[\s.-]/g, '');
  return cleaned.length > 0 ? cleaned : null;
}

/** ICE marocain : exactement 15 chiffres (vide autorisé). */
export function isValidIce(raw: string | null | undefined): boolean {
  const ice = normalizeIce(raw);
  return ice === null || /^[0-9]{15}$/.test(ice);
}

export const ICE_ERROR_MESSAGE =
  "L'ICE doit comporter exactement 15 chiffres (les espaces sont acceptés).";

export const PASSWORD_MIN_LENGTH = 10;

/** Mot de passe : 10 caractères minimum, au moins une lettre et un chiffre. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  }
  return null;
}

export const ALLOWED_REPORT_FILE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
];
export const MAX_REPORT_FILE_BYTES = 20 * 1024 * 1024;

/** Contrôle d'un fichier joint à un PV avant envoi (mêmes règles que le bucket). */
export function reportFileProblem(file: { name: string; type: string; size: number }): string | null {
  if (file.size > MAX_REPORT_FILE_BYTES) {
    return `${file.name} dépasse 20 Mo.`;
  }
  if (file.type && !ALLOWED_REPORT_FILE_TYPES.includes(file.type)) {
    return `${file.name} : seuls les photos (JPEG, PNG, WebP, HEIC) et les PDF sont acceptés.`;
  }
  return null;
}
