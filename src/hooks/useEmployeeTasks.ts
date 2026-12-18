
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { updateWithOfflineFallback } from '@/lib/offline/outbox';
import { useRefetchOnResync } from '@/lib/offline/useOfflineSync';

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

export const useEmployeeTasks = () => {
  const [tasks, setTasks] = useState<EmployeeTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();

  const fetchTasks = useCallback(async (silent = false) => {
    if (!user) return;

    if (!silent) setIsLoading(true);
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
  }, [user]);

  /**
   * Changement de statut : envoyé tout de suite si le réseau répond, sinon gardé
   * sur l'appareil et envoyé automatiquement au retour du réseau.
   * Renvoie true si la modification attend le réseau.
   */
  const updateTaskStatus = async (taskId: string, status: string): Promise<boolean> => {
    const task = tasks.find((t) => t.id === taskId);
    const { queued } = await updateWithOfflineFallback({
      table: 'project_tasks',
      rowId: taskId,
      patch: { status },
      base: { status: task?.status ?? null },
      label: task?.title ?? 'Tâche',
    });
    setTasks((prevTasks) =>
      prevTasks.map((t) => (t.id === taskId ? { ...t, status, updated_at: new Date().toISOString() } : t)),
    );
    return queued;
  };

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useRefetchOnResync(() => fetchTasks(true));

  const refreshTasks = useCallback(async () => {
    await fetchTasks();
  }, [fetchTasks]);

  return {
    tasks,
    isLoading,
    error,
    refreshTasks,
    updateTaskStatus
  };
};
