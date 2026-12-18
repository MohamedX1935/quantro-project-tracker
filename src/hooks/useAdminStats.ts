import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefetchOnResync } from '@/lib/offline/useOfflineSync';

export const STATS_CHANGED_EVENT = 'quantro:stats-changed';

export const notifyStatsChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STATS_CHANGED_EVENT));
  }
};

export interface AdminStats {
  totalProjects: number;
  activeProjects: number;
  completedTasks: number;
  totalTasks: number;
  activeEmployees: number;
  totalEmployees: number;
  successRate: number;
  pendingExtensionRequests: number;
  pendingReports: number;
  employeeRevisionReports: number;
  reportsGenerated: number;
}

export const useAdminStats = () => {
  const { user, activeOrgId } = useAuth();
  const userId = user?.id;
  const userRole = user?.role;

  const [stats, setStats] = useState<AdminStats>({
    totalProjects: 0,
    activeProjects: 0,
    completedTasks: 0,
    totalTasks: 0,
    activeEmployees: 0,
    totalEmployees: 0,
    successRate: 0,
    pendingExtensionRequests: 0,
    pendingReports: 0,
    employeeRevisionReports: 0,
    reportsGenerated: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    setError(null);

    try {
      // Côté employé : uniquement le compteur des rapports demandant un complément
      if (userRole === 'employee') {
        const { data: myReports, error: myReportsError } = await supabase
          .from('task_reports')
          .select('id, review_status')
          .eq('employee_id', userId);

        if (myReportsError) throw myReportsError;

        const employeeRevisionReports = (myReports ?? []).filter(
          (r) => r.review_status === 'revision_demandee'
        ).length;

        setStats((prev) => ({
          ...prev,
          employeeRevisionReports,
        }));
        return;
      }

      let projectsQuery = supabase.from('projects').select('id, created_by');
      let tasksQuery = supabase
        .from('project_tasks')
        .select('id, project_id, assignee_id, status, closed_by_admin');
      let employeesQuery = supabase
        .from('app_users')
        .select('id')
        .eq('role', 'employee');
      let extensionsQuery = supabase
        .from('extension_requests')
        .select('id')
        .eq('status', 'En attente');
      let reportsQuery = supabase
        .from('task_reports')
        .select(
          'id, review_status, project_tasks!task_reports_task_id_fkey(project_id, projects!project_tasks_project_id_fkey(created_by))'
        );

      if (activeOrgId) {
        projectsQuery = projectsQuery.eq('organization_id', activeOrgId);
        tasksQuery = tasksQuery.eq('organization_id', activeOrgId);
        employeesQuery = employeesQuery.eq('organization_id', activeOrgId);
        extensionsQuery = extensionsQuery.eq('organization_id', activeOrgId);
        reportsQuery = reportsQuery.eq('organization_id', activeOrgId);
      }

      const [projectsRes, tasksRes, employeesRes, extensionsRes, reportsRes] =
        await Promise.all([
          projectsQuery,
          tasksQuery,
          employeesQuery,
          extensionsQuery,
          reportsQuery,
        ]);

      if (projectsRes.error) throw projectsRes.error;
      if (tasksRes.error) throw tasksRes.error;
      if (employeesRes.error) throw employeesRes.error;
      if (extensionsRes.error) throw extensionsRes.error;
      if (reportsRes.error) throw reportsRes.error;

      const projects = projectsRes.data ?? [];
      const tasks = tasksRes.data ?? [];
      const employees = employeesRes.data ?? [];
      const extensionRequests = extensionsRes.data ?? [];
      const reports = reportsRes.data ?? [];

      const totalProjects = projects.length;
      const activeProjects = projects.filter((p) => {
        const projectTasks = tasks.filter((t) => t.project_id === p.id);
        return projectTasks.some((t) => t.status !== 'Terminé' && !t.closed_by_admin);
      }).length;

      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((t) => t.status === 'Terminé').length;
      const totalEmployees = employees.length;

      const activeEmployees = new Set(
        tasks
          .filter((t) => t.assignee_id && t.status !== 'Terminé' && !t.closed_by_admin)
          .map((t) => t.assignee_id)
      ).size;

      const successRate =
        totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      // Badge Rapports (Combo A + B) : un chef n'est notifié que pour les rapports de SES projets ; root voit tout
      const pendingReports = reports.filter((r) => {
        if (r.review_status !== 'en_attente') return false;
        if (userRole === 'root') return true;
        return r.project_tasks?.projects?.created_by === userId;
      }).length;

      setStats({
        totalProjects,
        activeProjects,
        completedTasks,
        totalTasks,
        activeEmployees,
        totalEmployees,
        successRate,
        pendingExtensionRequests: extensionRequests.length,
        pendingReports,
        employeeRevisionReports: 0,
        reportsGenerated: reports.length,
      });
    } catch (err) {
      console.error('Error fetching admin stats:', err);
      setError('Erreur lors du chargement des statistiques');
    } finally {
      setIsLoading(false);
    }
  }, [userId, userRole, activeOrgId]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useRefetchOnResync(fetchStats);

  useEffect(() => {
    const handleChanged = () => {
      fetchStats();
    };
    window.addEventListener(STATS_CHANGED_EVENT, handleChanged);
    return () => window.removeEventListener(STATS_CHANGED_EVENT, handleChanged);
  }, [fetchStats]);

  return {
    stats,
    isLoading,
    error,
    refreshStats: fetchStats,
  };
};
