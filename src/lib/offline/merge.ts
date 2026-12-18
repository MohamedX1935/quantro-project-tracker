/**
 * Règles pures du mode hors ligne (sans IndexedDB ni réseau) : testables seules.
 */
export type Row = Record<string, unknown>;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Fusion à trois voies d'une modification faite hors ligne.
 *  - base   : valeurs des champs au moment où l'utilisateur les a modifiés ;
 *  - local  : valeurs saisies hors ligne ;
 *  - server : valeurs actuelles dans la base, au retour du réseau.
 * Un champ que personne n'a touché entre-temps reçoit la valeur locale. Un champ
 * changé aussi côté serveur, avec une autre valeur, est un conflit : la version
 * du serveur est gardée et l'utilisateur est prévenu.
 */
export function threeWayMerge(base: Row, local: Row, server: Row): { apply: Row; conflicts: string[] } {
  const apply: Row = {};
  const conflicts: string[] = [];
  for (const [key, value] of Object.entries(local)) {
    if (same(server[key], value)) continue; // déjà à jour
    if (same(server[key], base[key])) apply[key] = value;
    else conflicts.push(key);
  }
  return { apply, conflicts };
}

export interface PendingPatch {
  table: string;
  rowId: string;
  patch: Row;
  createdAt: number;
}

/**
 * Affiche les modifications pas encore envoyées par-dessus une réponse en cache
 * (liste ou ligne seule) : l'utilisateur retrouve ce qu'il a saisi en relançant l'app.
 */
export function applyPendingPatches(table: string | null, body: unknown, patches: PendingPatch[]): unknown {
  if (!table) return body;
  const relevant = patches.filter((p) => p.table === table).sort((a, b) => a.createdAt - b.createdAt);
  if (relevant.length === 0) return body;
  const patchRow = (row: unknown) => {
    if (!row || typeof row !== 'object' || !('id' in row)) return row;
    const id = (row as Row).id;
    return relevant.filter((p) => p.rowId === id).reduce<Row>((acc, p) => ({ ...acc, ...p.patch }), row as Row);
  };
  return Array.isArray(body) ? body.map(patchRow) : patchRow(body);
}

/** Table lue par une requête REST Supabase (`/rest/v1/<table>`), hors appels RPC. */
export function tableFromRestUrl(url: string): string | null {
  try {
    const match = /\/rest\/v1\/([^/?#]+)/.exec(new URL(url).pathname);
    if (!match || match[1] === 'rpc') return null;
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

/** Seules les lectures REST (GET/HEAD sur une table) passent par le cache. */
export function isCacheableRead(method: string, url: string): boolean {
  return (method === 'GET' || method === 'HEAD') && tableFromRestUrl(url) !== null;
}

/** Clé du cache : même requête, même format de réponse demandé. */
export function cacheKey(owner: string, method: string, url: string, headers: Headers): string {
  return [owner, method, url, headers.get('accept') ?? '', headers.get('prefer') ?? '', headers.get('range') ?? ''].join('\n');
}

/** Identifiant de l'utilisateur dans un jeton Supabase (`Authorization: Bearer …`), sans vérification. */
export function jwtSubject(authorization: string | null): string | null {
  const token = authorization?.replace(/^Bearer\s+/i, '');
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

/**
 * Erreurs Postgres / PostgREST définitives (données refusées par la base) : la
 * modification est abandonnée et l'utilisateur prévenu, au lieu de bloquer la
 * file. Les erreurs réseau ou serveur sont réessayées.
 */
export function isFatalDbError(code: string | undefined): boolean {
  if (!code) return false;
  return /^(22|23)/.test(code) || code === '42501' || code === 'P0001' || /^PGRST(1|2)/.test(code);
}
