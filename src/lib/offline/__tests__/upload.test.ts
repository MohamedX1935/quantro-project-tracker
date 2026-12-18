import { describe, expect, it } from 'vitest';
import { isFatalUploadError, planUpload } from '../upload';

describe('envoi des modifications hors ligne', () => {
  it('autorise seulement le changement de statut de tâche', () => {
    expect(
      planUpload({ op: 'PATCH', table: 'project_tasks', id: 't1', opData: { status: 'En cours', updated_at: 'x' } }),
    ).toEqual({ table: 'project_tasks', id: 't1', patch: { status: 'En cours', updated_at: 'x' } });
  });

  it('refuse tout le reste', () => {
    const cases = [
      { op: 'PUT' as const, table: 'project_tasks', id: 't1', opData: { status: 'En cours' } },
      { op: 'DELETE' as const, table: 'project_tasks', id: 't1' },
      { op: 'PATCH' as const, table: 'task_reports', id: 'r1', opData: { review_status: 'valide' } },
      { op: 'PATCH' as const, table: 'project_tasks', id: 't1', opData: { assignee_id: 'u2' } },
      { op: 'PATCH' as const, table: 'project_tasks', id: 't1', opData: { status: 'Terminé' } },
      { op: 'PATCH' as const, table: 'project_tasks', id: 't1', opData: {} },
    ];
    for (const c of cases) expect(planUpload(c)).toHaveProperty('rejected');
  });

  it('distingue les refus définitifs des erreurs à réessayer', () => {
    expect(isFatalUploadError('42501')).toBe(true);
    expect(isFatalUploadError('23505')).toBe(true);
    expect(isFatalUploadError('22P02')).toBe(true);
    expect(isFatalUploadError(undefined)).toBe(false);
    expect(isFatalUploadError('08006')).toBe(false);
    expect(isFatalUploadError('57014')).toBe(false);
  });
});
