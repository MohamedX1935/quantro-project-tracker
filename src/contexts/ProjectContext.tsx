import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface Project {
  id: string;
  name: string;
  description: string;
  deadline: string;
  priority: string;
  location: string | null;
  created_at: string;
  created_by: string | null;
}

interface ProjectContextType {
  projects: Project[];
  createProject: (projectData: {
    name: string;
    description: string;
    deadline: string;
    priority?: string;
    location?: string;
    employeeIds?: string[];
  }) => Promise<boolean>;
  updateProject: (
    projectId: string,
    updates: {
      name?: string;
      description?: string;
      deadline?: string;
      priority?: string;
      location?: string;
    }
  ) => Promise<boolean>;
  deleteProject: (projectId: string) => Promise<boolean>;
  refreshProjects: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
}

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

export const ProjectProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshProjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: fetchError } = await supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) {
        console.error('Error fetching projects:', fetchError);
        setError('Erreur lors du chargement des projets: ' + fetchError.message);
        return;
      }

      setProjects(data || []);
    } catch (err) {
      console.error('Error refreshing projects:', err);
      setError('Erreur de connexion à la base de données.');
      setProjects([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const createProject = async (projectData: {
    name: string;
    description: string;
    deadline: string;
    priority?: string;
    location?: string;
    employeeIds?: string[];
  }): Promise<boolean> => {
    if (!user) return false;

    try {
      const newProject = {
        name: projectData.name,
        description: projectData.description,
        deadline: projectData.deadline,
        priority: projectData.priority || 'moyenne',
        location: projectData.location || '',
        created_by: user.id,
      };

      const { data: created, error: insertError } = await supabase
        .from('projects')
        .insert([newProject])
        .select()
        .single();

      if (insertError || !created) {
        console.error('Error creating project:', insertError);
        setError('Erreur lors de la création du projet: ' + (insertError?.message ?? ''));
        return false;
      }

      if (projectData.employeeIds && projectData.employeeIds.length > 0) {
        const assignments = projectData.employeeIds.map((employeeId) => ({
          project_id: created.id,
          employee_id: employeeId,
        }));
        const { error: assignError } = await supabase
          .from('project_assignments')
          .insert(assignments);

        if (assignError) {
          console.error('Error assigning employees to new project:', assignError);
        }
      }

      await refreshProjects();
      return true;
    } catch (err) {
      console.error('Error creating project:', err);
      setError('Erreur lors de la création du projet.');
      return false;
    }
  };

  const updateProject = async (
    projectId: string,
    updates: {
      name?: string;
      description?: string;
      deadline?: string;
      priority?: string;
      location?: string;
    }
  ): Promise<boolean> => {
    try {
      const { data, error: updateError } = await supabase
        .from('projects')
        .update(updates)
        .eq('id', projectId)
        .select()
        .single();

      if (updateError || !data) {
        console.error('Error updating project:', updateError);
        setError('Erreur lors de la mise à jour du projet: ' + (updateError?.message ?? ''));
        return false;
      }

      setProjects((prev) => prev.map((p) => (p.id === projectId ? data : p)));
      return true;
    } catch (err) {
      console.error('Error updating project:', err);
      setError('Erreur lors de la mise à jour du projet.');
      return false;
    }
  };

  const deleteProject = async (projectId: string): Promise<boolean> => {
    try {
      const { error: deleteError } = await supabase
        .from('projects')
        .delete()
        .eq('id', projectId);

      if (deleteError) {
        console.error('Error deleting project:', deleteError);
        setError('Erreur lors de la suppression du projet: ' + deleteError.message);
        return false;
      }

      await refreshProjects();
      return true;
    } catch (err) {
      console.error('Error deleting project:', err);
      setError('Erreur lors de la suppression du projet.');
      return false;
    }
  };

  const userId = user?.id;

  useEffect(() => {
    if (userId) {
      refreshProjects();
    }
  }, [userId, refreshProjects]);

  return (
    <ProjectContext.Provider
      value={{
        projects,
        createProject,
        updateProject,
        deleteProject,
        refreshProjects,
        isLoading,
        error,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

export const useProjects = () => {
  const context = useContext(ProjectContext);
  if (context === undefined) {
    throw new Error('useProjects must be used within a ProjectProvider');
  }
  return context;
};
