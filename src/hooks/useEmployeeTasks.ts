
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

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

  const fetchTasks = useCallback(async () => {
    if (!user) return;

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
  }, [user]);

  const updateTaskStatus = async (taskId: string, status: string) => {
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

  return {
    tasks,
    isLoading,
    error,
    refreshTasks: fetchTasks,
    updateTaskStatus
  };
};
