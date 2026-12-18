
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineSync } from '@/lib/offline/useOfflineSync';

export interface EmployeeTask {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  deadline: string | null;
  project_id: string;
  assignee_id: string | null;
  created_at: string;
  updated_at: string;
  closed_by_admin: boolean | null;
  project?: {
    name: string;
    location?: string | null;
    sector_pack?: string | null;
  };
  assigned_by_user?: {
    first_name: string | null;
    last_name: string | null;
    username: string;
  } | null;
}

/** Ligne lue dans la base locale hors ligne (SQLite). */
interface LocalTaskRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  deadline: string | null;
  project_id: string;
  assignee_id: string | null;
  created_at: string;
  updated_at: string;
  closed_by_admin: number | null;
  project_name: string | null;
  project_location: string | null;
  project_sector_pack: string | null;
  ab_first_name: string | null;
  ab_last_name: string | null;
  ab_username: string | null;
}

const LOCAL_TASKS_SQL = `
  SELECT t.id, t.title, t.description, t.status, t.priority, t.deadline, t.project_id,
         t.assignee_id, t.created_at, t.updated_at, t.closed_by_admin,
         p.name AS project_name, p.location AS project_location, p.sector_pack AS project_sector_pack,
         u.first_name AS ab_first_name, u.last_name AS ab_last_name, u.username AS ab_username
  FROM project_tasks t
  LEFT JOIN projects p ON p.id = t.project_id
  LEFT JOIN app_users u ON u.id = t.assigned_by
  WHERE t.assignee_id = ?
  ORDER BY t.created_at DESC`;

export function mapLocalTask(row: LocalTaskRow): EmployeeTask {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    deadline: row.deadline,
    project_id: row.project_id,
    assignee_id: row.assignee_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    closed_by_admin: row.closed_by_admin === null ? null : Boolean(row.closed_by_admin),
    project: row.project_name
      ? { name: row.project_name, location: row.project_location, sector_pack: row.project_sector_pack }
      : undefined,
    assigned_by_user: row.ab_username
      ? { first_name: row.ab_first_name, last_name: row.ab_last_name, username: row.ab_username }
      : null,
  };
}

export const useEmployeeTasks = () => {
  const [tasks, setTasks] = useState<EmployeeTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const offline = useOfflineSync();
  const localDb = offline.useLocal ? offline.db : null;

  // Hors ligne complet : lecture en direct dans la base locale synchronisée.
  useEffect(() => {
    if (!localDb || !user) return;
    const controller = new AbortController();
    localDb.watch(
      LOCAL_TASKS_SQL,
      [user.id],
      {
        onResult: (result) => {
          setTasks((result.rows?._array ?? []).map((r) => mapLocalTask(r as LocalTaskRow)));
          setError(null);
          setIsLoading(false);
        },
        onError: (err) => {
          console.error('Error reading local tasks:', err);
          setError('Erreur lors du chargement des tâches');
          setIsLoading(false);
        },
      },
      { signal: controller.signal },
    );
    return () => controller.abort();
  }, [localDb, user]);

  const fetchTasks = useCallback(async () => {
    if (!user || localDb) return;

    setIsLoading(true);
    setError(null);

    try {
      const { data, error } = await supabase
        .from('project_tasks')
        .select(`
          *,
          projects (
            name,
            location,
            sector_pack
          ),
          assigned_by_user:app_users!assigned_by (
            first_name,
            last_name,
            username
          )
        `)
        .eq('assignee_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching employee tasks:', error);
        setError('Erreur lors du chargement des tâches');
        return;
      }

      const tasksWithProject = data?.map(task => ({
        ...task,
        project: task.projects
      })) || [];

      setTasks(tasksWithProject);
    } catch (error) {
      console.error('Error fetching employee tasks:', error);
      setError('Erreur de connexion');
    } finally {
      setIsLoading(false);
    }
  }, [user, localDb]);

  const updateTaskStatus = async (taskId: string, status: string) => {
    if (localDb) {
      // Enregistré tout de suite sur l'appareil, envoyé à Supabase dès que le réseau revient.
      await localDb.execute('UPDATE project_tasks SET status = ?, updated_at = ? WHERE id = ?', [
        status,
        new Date().toISOString(),
        taskId,
      ]);
      return;
    }
    try {
      const { error } = await supabase
        .from('project_tasks')
        .update({ 
          status,
          updated_at: new Date().toISOString()
        })
        .eq('id', taskId);

      if (error) {
        console.error('Error updating task status:', error);
        throw error;
      }

      // Mettre à jour l'état local
      setTasks(prevTasks => 
        prevTasks.map(task => 
          task.id === taskId 
            ? { ...task, status, updated_at: new Date().toISOString() }
            : task
        )
      );
    } catch (error) {
      console.error('Error updating task status:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const refreshTasks = useCallback(async () => {
    if (localDb) return; // la base locale se met à jour toute seule
    await fetchTasks();
  }, [localDb, fetchTasks]);

  return {
    tasks,
    isLoading,
    error,
    refreshTasks,
    updateTaskStatus
  };
};
