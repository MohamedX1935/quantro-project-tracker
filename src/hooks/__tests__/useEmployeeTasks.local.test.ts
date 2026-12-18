import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

import { mapLocalTask } from '../useEmployeeTasks';

describe('tâches lues dans la base locale', () => {
  it('reconstruit la forme attendue par les écrans', () => {
    const task = mapLocalTask({
      id: 't1', title: 'Pose onduleur', description: null, status: 'À faire', priority: 'Haute',
      deadline: '2026-12-20', project_id: 'p1', assignee_id: 'u1', created_at: 'c', updated_at: 'u',
      closed_by_admin: 0, project_name: 'Site Agadir', project_location: 'Agadir', project_sector_pack: 'solar',
      ab_first_name: 'Sara', ab_last_name: 'B.', ab_username: 'sara',
    });
    expect(task.closed_by_admin).toBe(false);
    expect(task.project).toEqual({ name: 'Site Agadir', location: 'Agadir', sector_pack: 'solar' });
    expect(task.assigned_by_user).toEqual({ first_name: 'Sara', last_name: 'B.', username: 'sara' });
  });

  it('gère un projet ou un créateur absents', () => {
    const task = mapLocalTask({
      id: 't1', title: 'x', description: null, status: 'En cours', priority: 'Basse', deadline: null,
      project_id: 'p1', assignee_id: 'u1', created_at: 'c', updated_at: 'u', closed_by_admin: null,
      project_name: null, project_location: null, project_sector_pack: null,
      ab_first_name: null, ab_last_name: null, ab_username: null,
    });
    expect(task.project).toBeUndefined();
    expect(task.assigned_by_user).toBeNull();
    expect(task.closed_by_admin).toBeNull();
  });
});
