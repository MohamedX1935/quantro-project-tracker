import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface ActiveProjectSummary {
  id: string;
  name: string;
  deadline: string;
  priority: string;
  activeTasksCount: number;
}

export type AvailabilityLevel = 'available' | 'moderate' | 'busy';

export interface EmployeeAvailability {
  employeeId: string;
  availability: AvailabilityLevel;
  activeProjects: ActiveProjectSummary[];
  activeTasksCount: number;
  completedTasksCount: number;
  nextDeadline: string | null;
}

export const useEmployeeAvailability = (enabled = true) => {
  const [availabilityMap, setAvailabilityMap] = useState<Record<string, EmployeeAvailability>>({});
  const [isLoading, setIsLoading] = useState(false);

  const fetchAvailability = useCallback(async () => {
    if (!enabled) return;
    setIsLoading(true);

    try {
      const [assignmentsRes, projectsRes, tasksRes] = await Promise.all([
        supabase.from('project_assignments').select('employee_id, project_id'),
        supabase.from('projects').select('id, name, deadline, priority'),
        supabase
          .from('project_tasks')
          .select('assignee_id, project_id, status, deadline, closed_by_admin'),
      ]);

      const projectsById = new Map(
        (projectsRes.data ?? []).map((p) => [p.id, p])
      );

      const employeeProjects = new Map<string, Set<string>>();
      const activeTasksByEmp = new Map<string, number>();
      const completedTasksByEmp = new Map<string, number>();
      const activeTasksByEmpProject = new Map<string, number>();
      const deadlinesByEmp = new Map<string, string[]>();

      const addEmpProject = (empId: string, projectId: string) => {
        if (!employeeProjects.has(empId)) {
          employeeProjects.set(empId, new Set());
        }
        employeeProjects.get(empId)!.add(projectId);
      };

      for (const a of assignmentsRes.data ?? []) {
        if (a.employee_id && a.project_id) {
          addEmpProject(a.employee_id, a.project_id);
        }
      }

      for (const t of tasksRes.data ?? []) {
        if (!t.assignee_id) continue;
        const isDone = t.status === 'Terminé' || Boolean(t.closed_by_admin);
        if (isDone) {
          completedTasksByEmp.set(t.assignee_id, (completedTasksByEmp.get(t.assignee_id) ?? 0) + 1);
        } else {
          activeTasksByEmp.set(t.assignee_id, (activeTasksByEmp.get(t.assignee_id) ?? 0) + 1);
          if (t.project_id) {
            addEmpProject(t.assignee_id, t.project_id);
            const key = `${t.assignee_id}:${t.project_id}`;
            activeTasksByEmpProject.set(key, (activeTasksByEmpProject.get(key) ?? 0) + 1);
          }
          if (t.deadline) {
            if (!deadlinesByEmp.has(t.assignee_id)) {
              deadlinesByEmp.set(t.assignee_id, []);
            }
            deadlinesByEmp.get(t.assignee_id)!.push(t.deadline);
          }
        }
      }

      const allEmpIds = new Set<string>([
        ...employeeProjects.keys(),
        ...activeTasksByEmp.keys(),
        ...completedTasksByEmp.keys(),
      ]);

      const nextMap: Record<string, EmployeeAvailability> = {};

      for (const empId of allEmpIds) {
        const projIds = Array.from(employeeProjects.get(empId) ?? []);
        const activeProjects: ActiveProjectSummary[] = projIds
          .map((pid) => {
            const p = projectsById.get(pid);
            if (!p) return null;
            return {
              id: p.id,
              name: p.name,
              deadline: p.deadline,
              priority: p.priority,
              activeTasksCount: activeTasksByEmpProject.get(`${empId}:${pid}`) ?? 0,
            };
          })
          .filter((p): p is ActiveProjectSummary => p !== null);

        const activeTasksCount = activeTasksByEmp.get(empId) ?? 0;
        const completedTasksCount = completedTasksByEmp.get(empId) ?? 0;

        const allDeadlines = [
          ...(deadlinesByEmp.get(empId) ?? []),
          ...activeProjects.map((p) => p.deadline).filter(Boolean),
        ].sort();

        let availability: AvailabilityLevel = 'available';
        if (activeProjects.length >= 2 || activeTasksCount >= 3) {
          availability = 'busy';
        } else if (activeProjects.length === 1 || activeTasksCount >= 1) {
          availability = 'moderate';
        }

        nextMap[empId] = {
          employeeId: empId,
          availability,
          activeProjects,
          activeTasksCount,
          completedTasksCount,
          nextDeadline: allDeadlines[0] ?? null,
        };
      }

      setAvailabilityMap(nextMap);
    } catch (err) {
      console.error('Error fetching employee availability:', err);
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    fetchAvailability();
  }, [fetchAvailability]);

  return {
    availabilityMap,
    isLoading,
    refreshAvailability: fetchAvailability,
  };
};
