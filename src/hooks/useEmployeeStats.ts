import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { STATS_CHANGED_EVENT } from '@/hooks/useAdminStats';

export interface EmployeeProject {
  id: string;
  name: string;
  description: string;
  deadline: string;
  priority: string;
  location?: string | null;
}

export interface EmployeeTask {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  deadline: string | null;
  project_name: string;
  project_id: string;
}

export interface EmployeeStats {
  isActive: boolean;
  assignedProjects: EmployeeProject[];
  completedTasks: EmployeeTask[];
  totalHours: number;
  activeTasksCount: number;
}

const EMPTY_STATS: EmployeeStats = {
  isActive: false,
  assignedProjects: [],
  completedTasks: [],
  totalHours: 0,
  activeTasksCount: 0,
};

export const useEmployeeStats = (employeeId?: string) => {
  const [stats, setStats] = useState<EmployeeStats>(EMPTY_STATS);
  const [isLoading, setIsLoading] = useState(Boolean(employeeId));
  const [error, setError] = useState<string | null>(null);

  const fetchEmployeeStats = useCallback(async (empId: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const [tasksRes, assignmentsRes, reportsRes] = await Promise.all([
        supabase
          .from('project_tasks')
          .select('id, project_id, title, description, status, deadline, priority, closed_by_admin')
          .eq('assignee_id', empId),
        supabase
          .from('project_assignments')
          .select('project_id')
          .eq('employee_id', empId),
        supabase
          .from('task_reports')
          .select('time_spent')
          .eq('employee_id', empId),
      ]);

      if (tasksRes.error) throw new Error('Erreur lors de la récupération des tâches');

      const allTasks = tasksRes.data ?? [];
      const assignments = assignmentsRes.data ?? [];
      const reportsData = reportsRes.data ?? [];

      // Fusionner les projets assignés (project_assignments) ET les projets où l'employé a des tâches
      const uniqueProjectIds = Array.from(
        new Set([
          ...assignments.map((a) => a.project_id),
          ...allTasks.map((t) => t.project_id),
        ].filter(Boolean))
      );

      let projects: EmployeeProject[] = [];
      if (uniqueProjectIds.length > 0) {
        const { data: projectsData } = await supabase
          .from('projects')
          .select('id, name, description, deadline, priority, location')
          .in('id', uniqueProjectIds);
        projects = projectsData ?? [];
      }

      const projectsById = new Map(projects.map((p) => [p.id, p]));

      const assignedProjects = uniqueProjectIds
        .map((projectId) => projectsById.get(projectId))
        .filter((p): p is EmployeeProject => Boolean(p));

      const completedTasks: EmployeeTask[] = allTasks
        .filter((task) => task.status === 'Terminé')
        .map((task) => ({
          id: task.id,
          title: task.title,
          description: task.description,
          status: task.status,
          deadline: task.deadline,
          project_name: projectsById.get(task.project_id)?.name || 'Projet supprimé',
          project_id: task.project_id,
        }));

      const activeTasksCount = allTasks.filter(
        (task) => task.status !== 'Terminé' && !task.closed_by_admin
      ).length;

      const totalHours = reportsData.reduce((total, report) => {
        const timeSpent = parseFloat(report.time_spent?.toString() || '0');
        return total + (Number.isNaN(timeSpent) ? 0 : timeSpent);
      }, 0);

      setStats({
        isActive: activeTasksCount > 0,
        assignedProjects,
        completedTasks,
        totalHours,
        activeTasksCount,
      });
    } catch (err) {
      console.error('Error fetching employee stats:', err);
      setError("Erreur lors du chargement des statistiques de l'employé");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (employeeId) {
      fetchEmployeeStats(employeeId);
    } else {
      setStats(EMPTY_STATS);
      setIsLoading(false);
    }
  }, [employeeId, fetchEmployeeStats]);

  return {
    stats,
    isLoading,
    error,
    refreshStats: () => (employeeId ? fetchEmployeeStats(employeeId) : undefined),
  };
};

// Hook pour obtenir les statistiques de tous les employés (pour TeamDashboard)
export const useAllEmployeesStats = () => {
  const { activeOrgId } = useAuth();
  const [employeesStats, setEmployeesStats] = useState<Record<string, EmployeeStats>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAllEmployeesStats = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      let empQ = supabase.from('app_users').select('id, username').eq('role', 'employee');
      let tasksQ = supabase
        .from('project_tasks')
        .select('id, project_id, assignee_id, title, description, status, deadline, priority, closed_by_admin');
      let assignsQ = supabase.from('project_assignments').select('project_id, employee_id');
      let reportsQ = supabase.from('task_reports').select('employee_id, time_spent');

      if (activeOrgId) {
        empQ = empQ.eq('organization_id', activeOrgId);
        tasksQ = tasksQ.eq('organization_id', activeOrgId);
        assignsQ = assignsQ.eq('organization_id', activeOrgId);
        reportsQ = reportsQ.eq('organization_id', activeOrgId);
      }

      const [employeesRes, tasksRes, assignmentsRes, reportsRes] = await Promise.all([
        empQ,
        tasksQ,
        assignsQ,
        reportsQ,
      ]);

      if (employeesRes.error) throw employeesRes.error;
      if (tasksRes.error) throw tasksRes.error;

      const employees = employeesRes.data ?? [];
      const allTasks = tasksRes.data ?? [];
      const allAssignments = assignmentsRes.data ?? [];
      const allReports = reportsRes.data ?? [];

      const allProjectIds = Array.from(
        new Set([
          ...allAssignments.map((a) => a.project_id),
          ...allTasks.map((t) => t.project_id),
        ].filter(Boolean))
      );

      let allProjects: EmployeeProject[] = [];
      if (allProjectIds.length > 0) {
        const { data: projectsData } = await supabase
          .from('projects')
          .select('id, name, description, deadline, priority, location')
          .in('id', allProjectIds);
        allProjects = projectsData ?? [];
      }

      const projectsById = new Map(allProjects.map((project) => [project.id, project]));
      const stats: Record<string, EmployeeStats> = {};

      for (const employee of employees) {
        const employeeTasks = allTasks.filter((task) => task.assignee_id === employee.id);
        const employeeAssigns = allAssignments.filter((a) => a.employee_id === employee.id);

        const activeTasks = employeeTasks.filter(
          (task) => task.status !== 'Terminé' && !task.closed_by_admin
        );

        const uniqueProjectIds = new Set([
          ...employeeAssigns.map((a) => a.project_id),
          ...employeeTasks.map((t) => t.project_id),
        ].filter(Boolean));

        const assignedProjects = Array.from(uniqueProjectIds)
          .map((projectId) => projectsById.get(projectId))
          .filter((p): p is EmployeeProject => Boolean(p));

        const completedTasks: EmployeeTask[] = employeeTasks
          .filter((task) => task.status === 'Terminé')
          .map((task) => ({
            id: task.id,
            title: task.title,
            description: task.description,
            status: task.status,
            deadline: task.deadline,
            project_name: projectsById.get(task.project_id)?.name || 'Projet supprimé',
            project_id: task.project_id,
          }));

        const employeeReports = allReports.filter((r) => r.employee_id === employee.id);
        const totalHours = employeeReports.reduce((total, report) => {
          const timeSpent = parseFloat(report.time_spent?.toString() || '0');
          return total + (Number.isNaN(timeSpent) ? 0 : timeSpent);
        }, 0);

        stats[employee.id] = {
          isActive: activeTasks.length > 0,
          assignedProjects,
          completedTasks,
          totalHours,
          activeTasksCount: activeTasks.length,
        };
      }

      setEmployeesStats(stats);
    } catch (err) {
      console.error('Error fetching all employees stats:', err);
      setError('Erreur lors du chargement des statistiques des employés');
    } finally {
      setIsLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    fetchAllEmployeesStats();
  }, [fetchAllEmployeesStats]);

  useEffect(() => {
    const handler = () => {
      fetchAllEmployeesStats();
    };
    window.addEventListener(STATS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(STATS_CHANGED_EVENT, handler);
  }, [fetchAllEmployeesStats]);

  return {
    employeesStats,
    isLoading,
    error,
    refreshStats: fetchAllEmployeesStats,
  };
};
