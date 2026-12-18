import { describe, expect, it } from 'vitest';
import {
  applyPendingPatches,
  isCacheableRead,
  isFatalDbError,
  jwtSubject,
  tableFromRestUrl,
  threeWayMerge,
} from '../merge';

describe('threeWayMerge', () => {
  it('applique la valeur locale quand personne n’a touché au champ', () => {
    expect(threeWayMerge({ status: 'À faire' }, { status: 'En cours' }, { status: 'À faire' })).toEqual({
      apply: { status: 'En cours' },
      conflicts: [],
    });
  });

  it('garde la version du serveur quand le même champ a changé entre-temps', () => {
    expect(threeWayMerge({ status: 'À faire' }, { status: 'En cours' }, { status: 'Terminé' })).toEqual({
      apply: {},
      conflicts: ['status'],
    });
  });

  it('ne renvoie rien si le serveur a déjà la même valeur', () => {
    expect(threeWayMerge({ status: 'À faire' }, { status: 'En cours' }, { status: 'En cours' })).toEqual({
      apply: {},
      conflicts: [],
    });
  });

  it('fusionne champ par champ', () => {
    const result = threeWayMerge(
      { status: 'À faire', priority: 'Basse' },
      { status: 'En cours', priority: 'Haute' },
      { status: 'À faire', priority: 'Moyenne' },
    );
    expect(result).toEqual({ apply: { status: 'En cours' }, conflicts: ['priority'] });
  });
});

describe('applyPendingPatches', () => {
  const patches = [
    { table: 'project_tasks', rowId: 't1', patch: { status: 'En cours' }, createdAt: 1 },
    { table: 'project_tasks', rowId: 't1', patch: { status: 'À faire' }, createdAt: 2 },
    { table: 'projects', rowId: 't2', patch: { name: 'X' }, createdAt: 3 },
  ];

  it('applique les modifications en attente dans l’ordre, sur la bonne table', () => {
    const body = [
      { id: 't1', status: 'Terminé', title: 'A' },
      { id: 't2', status: 'À faire', title: 'B' },
    ];
    expect(applyPendingPatches('project_tasks', body, patches)).toEqual([
      { id: 't1', status: 'À faire', title: 'A' },
      { id: 't2', status: 'À faire', title: 'B' },
    ]);
  });

  it('gère une ligne seule et laisse les autres tables intactes', () => {
    expect(applyPendingPatches('project_tasks', { id: 't1', status: 'Terminé' }, patches)).toEqual({ id: 't1', status: 'À faire' });
    expect(applyPendingPatches('app_users', [{ id: 't1' }], patches)).toEqual([{ id: 't1' }]);
    expect(applyPendingPatches(null, [{ id: 't1' }], patches)).toEqual([{ id: 't1' }]);
  });
});

describe('requêtes REST', () => {
  it('reconnaît les lectures de tables, pas les RPC ni l’auth', () => {
    expect(tableFromRestUrl('https://x.supabase.co/rest/v1/project_tasks?select=*')).toBe('project_tasks');
    expect(tableFromRestUrl('https://x.supabase.co/rest/v1/rpc/get_my_account_status')).toBeNull();
    expect(isCacheableRead('GET', 'https://x.supabase.co/rest/v1/projects')).toBe(true);
    expect(isCacheableRead('HEAD', 'https://x.supabase.co/rest/v1/projects')).toBe(true);
    expect(isCacheableRead('PATCH', 'https://x.supabase.co/rest/v1/projects')).toBe(false);
    expect(isCacheableRead('GET', 'https://x.supabase.co/auth/v1/user')).toBe(false);
    expect(isCacheableRead('GET', 'https://x.supabase.co/storage/v1/object/a')).toBe(false);
  });

  it('lit l’utilisateur du jeton', () => {
    const payload = btoa(JSON.stringify({ sub: 'user-1', role: 'authenticated' })).replace(/=+$/, '');
    expect(jwtSubject(`Bearer h.${payload}.s`)).toBe('user-1');
    expect(jwtSubject('Bearer pas-un-jeton')).toBeNull();
    expect(jwtSubject(null)).toBeNull();
  });

  it('classe les erreurs définitives', () => {
    expect(isFatalDbError('42501')).toBe(true);
    expect(isFatalDbError('23514')).toBe(true);
    expect(isFatalDbError('PGRST116')).toBe(true);
    expect(isFatalDbError('PGRST301')).toBe(false); // jeton expiré : on réessaie
    expect(isFatalDbError('')).toBe(false);
    expect(isFatalDbError(undefined)).toBe(false);
  });
});
