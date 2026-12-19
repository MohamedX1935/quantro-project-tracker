import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { reportDbError } from '@/lib/dbErrors';
import { useAuth } from '@/contexts/AuthContext';
import { notifyStatsChanged } from '@/hooks/useAdminStats';
import { normalizeSectorPackId, SECTOR_PACKS } from '@/lib/sectorPacks';
import { useRefetchOnResync } from '@/lib/offline/useOfflineSync';

export interface Project {
  id: string;
  name: string;
  description: string;
  deadline: string;
  priority: string;
  location: string | null;
  client_name: string | null;
  client_ice: string | null;
  po_number: string | null;
  client_contact_name?: string | null;
  client_contact_phone?: string | null;
  client_contact_email?: string | null;
  sector_pack?: string | null;
  organization_id?: string;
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
    client_name?: string;
    client_ice?: string;
    po_number?: string;
    client_contact_name?: string;
    client_contact_phone?: string;
    client_contact_email?: string;
    sector_pack?: string | null;
    generatePackTasks?: boolean;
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
      client_name?: string | null;
      client_ice?: string | null;
      po_number?: string | null;
      client_contact_name?: string | null;
      client_contact_phone?: string | null;
      client_contact_email?: string | null;
      sector_pack?: string | null;
    }
  ) => Promise<boolean>;
  deleteProject: (projectId: string) => Promise<boolean>;
  refreshProjects: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
}

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

export const ProjectProvider = ({ children }: { children: ReactNode }) => {
  const { user, activeOrgId } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshProjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      let query = supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false });

      if (activeOrgId) {
        query = query.eq('organization_id', activeOrgId);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) {
        console.error('Error fetching projects:', fetchError);
        setError('Erreur lors du chargement des projets: ' + fetchError.message);
        return;
      }

      setProjects((data || []) as Project[]);
    } catch (err) {
      console.error('Error refreshing projects:', err);
      setError('Erreur de connexion à la base de données.');
      setProjects([]);
    } finally {
      setIsLoading(false);
    }
  }, [activeOrgId]);

  const createProject = async (projectData: {
    name: string;
    description: string;
    deadline: string;
    priority?: string;
    location?: string;
    client_name?: string;
    client_ice?: string;
    po_number?: string;
    client_contact_name?: string;
    client_contact_phone?: string;
    client_contact_email?: string;
    sector_pack?: string | null;
    generatePackTasks?: boolean;
    employeeIds?: string[];
  }): Promise<boolean> => {
    if (!user) return false;

    try {
      const packId = normalizeSectorPackId(projectData.sector_pack);
      const newProject: TablesInsert<'projects'> = {
        name: projectData.name.trim(),
        description: projectData.description.trim(),
        deadline: projectData.deadline,
        priority: projectData.priority || 'moyenne',
        location: projectData.location?.trim() || '',
        client_name: projectData.client_name?.trim() || null,
        client_ice: projectData.client_ice?.trim() || null,
        po_number: projectData.po_number?.trim() || null,
        client_contact_name: projectData.client_contact_name?.trim() || null,
        client_contact_phone: projectData.client_contact_phone?.trim() || null,
        client_contact_email: projectData.client_contact_email?.trim() || null,
        sector_pack: packId === 'standard' ? null : packId,
        created_by: user.id,
      };
      if (activeOrgId) {
        newProject.organization_id = activeOrgId;
      }

      const { data: created, error: insertError } = await supabase
        .from('projects')
        .insert([newProject])
        .select()
        .single();

      if (insertError || !created) {
        reportDbError('Création du projet impossible', insertError);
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
          reportDbError(
            'Projet créé, mais équipe non affectée',
            assignError,
            'Ajoutez les collaborateurs depuis la fiche du projet.'
          );
        }
      }

      // Générer automatiquement les jalons types du Pack Métier Maroc sélectionné
      const packDef = SECTOR_PACKS[packId];
      if (projectData.generatePackTasks && packDef.milestoneTasks.length > 0) {
        const startMs = Date.now();
        const endDate = new Date(`${projectData.deadline.slice(0, 10)}T12:00:00`);
        const endMs = Number.isNaN(endDate.getTime())
          ? startMs + 14 * 86400 * 1000
          : Math.max(startMs + 86400 * 1000, endDate.getTime());

        const defaultAssignee =
          projectData.employeeIds && projectData.employeeIds.length === 1
            ? projectData.employeeIds[0]
            : null;

        const tasksPayload = packDef.milestoneTasks.map((m) => {
          const targetMs = startMs + (endMs - startMs) * m.progressRatio;
          const dueStr = new Date(targetMs).toISOString().slice(0, 10);
          return {
            project_id: created.id,
            title: m.title,
            description: m.description,
            priority: m.priority,
            status: 'À faire',
            deadline: dueStr,
            assignee_id: defaultAssignee,
            assigned_by: user.id,
          };
        });

        const { error: tasksErr } = await supabase
          .from('project_tasks')
          .insert(tasksPayload);

        if (tasksErr) {
          reportDbError(
            'Projet créé, mais jalons non générés',
            tasksErr,
            'Créez les tâches manuellement depuis la fiche du projet.'
          );
        }
      }

      await refreshProjects();
      notifyStatsChanged();
      return true;
    } catch (err) {
      reportDbError('Création du projet impossible', err as Error);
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
      client_name?: string | null;
      client_ice?: string | null;
      po_number?: string | null;
      client_contact_name?: string | null;
      client_contact_phone?: string | null;
      client_contact_email?: string | null;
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
        reportDbError('Mise à jour du projet impossible', updateError);
        return false;
      }

      setProjects((prev) => prev.map((p) => (p.id === projectId ? (data as Project) : p)));
      return true;
    } catch (err) {
      reportDbError('Mise à jour du projet impossible', err as Error);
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
        reportDbError('Suppression du projet impossible', deleteError);
        return false;
      }

      await refreshProjects();
      return true;
    } catch (err) {
      reportDbError('Suppression du projet impossible', err as Error);
      return false;
    }
  };

  const userId = user?.id;

  useEffect(() => {
    if (userId) {
      refreshProjects();
    }
  }, [userId, refreshProjects]);

  useRefetchOnResync(() => (userId ? refreshProjects() : undefined));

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
