import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  addDays,
  addWeeks,
  addMonths,
  isSameDay,
  isSameMonth,
  eachDayOfInterval,
} from 'date-fns';

export type PlanningViewMode = 'day' | 'week' | 'month';

export interface PlanningTask {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  deadline: string;
  assignee_id: string | null;
  project_id: string;
  assignee?: {
    username: string;
    first_name?: string | null;
    last_name?: string | null;
  };
  project?: {
    name: string;
  };
}

export interface TasksByDay {
  [key: string]: PlanningTask[];
}

interface Employee {
  id: string;
  username: string;
  first_name?: string | null;
  last_name?: string | null;
}

interface Project {
  id: string;
  name: string;
}

export const useWeeklyPlanning = () => {
  const { activeOrgId } = useAuth();
  const [viewMode, setViewMode] = useState<PlanningViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [tasksByDay, setTasksByDay] = useState<TasksByDay>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<string>('ALL');
  const [selectedProject, setSelectedProject] = useState<string>('ALL');
  const [selectedPriority, setSelectedPriority] = useState<string>('ALL');

  const abortControllerRef = useRef<AbortController | null>(null);

  // Calculer la plage de dates selon la vue active (Jour / Semaine / Mois)
  const { rangeStart, rangeEnd, daysInRange } = useMemo(() => {
    let start: Date;
    let end: Date;

    if (viewMode === 'day') {
      start = anchorDate;
      end = anchorDate;
    } else if (viewMode === 'week') {
      start = startOfWeek(anchorDate, { weekStartsOn: 1 });
      end = endOfWeek(anchorDate, { weekStartsOn: 1 });
    } else {
      start = startOfWeek(startOfMonth(anchorDate), { weekStartsOn: 1 });
      end = endOfWeek(endOfMonth(anchorDate), { weekStartsOn: 1 });
    }

    return {
      rangeStart: start,
      rangeEnd: end,
      daysInRange: eachDayOfInterval({ start, end }),
    };
  }, [viewMode, anchorDate]);

  const dateRange = useMemo(
    () => ({
      start: format(rangeStart, 'yyyy-MM-dd'),
      end: format(rangeEnd, 'yyyy-MM-dd'),
    }),
    [rangeStart, rangeEnd]
  );

  // Charger les employés et projets selon l'entreprise active
  useEffect(() => {
    const loadStaticData = async () => {
      try {
        let empQ = supabase
          .from('app_users')
          .select('id, username, first_name, last_name')
          .eq('role', 'employee')
          .order('first_name', { ascending: true });
        let projQ = supabase.from('projects').select('id, name').order('name', { ascending: true });

        if (activeOrgId) {
          empQ = empQ.eq('organization_id', activeOrgId);
          projQ = projQ.eq('organization_id', activeOrgId);
        }

        const [employeesResult, projectsResult] = await Promise.all([empQ, projQ]);

        if (employeesResult.error) throw employeesResult.error;
        if (projectsResult.error) throw projectsResult.error;

        setEmployees(employeesResult.data || []);
        setProjects(projectsResult.data || []);
      } catch (err) {
        console.error('Erreur lors du chargement des données statiques:', err);
      }
    };

    loadStaticData();
  }, [activeOrgId]);

  const fetchTasks = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    setIsLoading(true);
    setError(null);

    try {
      let tasksQuery = supabase
        .from('project_tasks')
        .select('id, title, description, status, priority, deadline, assignee_id, project_id')
        .gte('deadline', dateRange.start)
        .lte('deadline', dateRange.end)
        .not('deadline', 'is', null)
        .order('deadline', { ascending: true });

      if (activeOrgId) {
        tasksQuery = tasksQuery.eq('organization_id', activeOrgId);
      }
      if (selectedEmployee && selectedEmployee !== 'ALL') {
        tasksQuery = tasksQuery.eq('assignee_id', selectedEmployee);
      }
      if (selectedProject && selectedProject !== 'ALL') {
        tasksQuery = tasksQuery.eq('project_id', selectedProject);
      }
      if (selectedPriority && selectedPriority !== 'ALL') {
        tasksQuery = tasksQuery.eq('priority', selectedPriority);
      }

      const { data: tasks, error: tasksError } = await tasksQuery;
      if (signal.aborted) return;
      if (tasksError) throw tasksError;

      const grid: TasksByDay = {};
      for (const d of daysInRange) {
        grid[format(d, 'yyyy-MM-dd')] = [];
      }

      if (tasks && tasks.length > 0) {
        const projectIds = [...new Set(tasks.map((t) => t.project_id))];
        const assigneeIds = [...new Set(tasks.map((t) => t.assignee_id).filter(Boolean))] as string[];

        const [projectsRes, assigneesRes] = await Promise.all([
          projectIds.length > 0
            ? supabase.from('projects').select('id, name').in('id', projectIds)
            : Promise.resolve({ data: [], error: null }),
          assigneeIds.length > 0
            ? supabase
                .from('app_users')
                .select('id, username, first_name, last_name')
                .in('id', assigneeIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

        if (signal.aborted) return;

        const projectsMap = new Map((projectsRes.data ?? []).map((p) => [p.id, p]));
        const assigneesMap = new Map((assigneesRes.data ?? []).map((a) => [a.id, a]));

        for (const task of tasks) {
          if (!task.deadline) continue;
          const dayKey = task.deadline.slice(0, 10);
          if (!grid[dayKey]) grid[dayKey] = [];
          grid[dayKey].push({
            ...task,
            deadline: dayKey,
            assignee: task.assignee_id ? assigneesMap.get(task.assignee_id) : undefined,
            project: projectsMap.get(task.project_id),
          });
        }
      }

      if (!signal.aborted) {
        setTasksByDay(grid);
      }
    } catch (err) {
      if (signal.aborted) return;
      console.error('Erreur lors du chargement du planning:', err);
      setError('Impossible de charger les tâches du planning.');
    } finally {
      if (!signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [dateRange.start, dateRange.end, selectedEmployee, selectedProject, selectedPriority, daysInRange, activeOrgId]);

  useEffect(() => {
    fetchTasks();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchTasks]);

  const goToPrevious = useCallback(() => {
    setAnchorDate((prev) => {
      if (viewMode === 'day') return addDays(prev, -1);
      if (viewMode === 'week') return addWeeks(prev, -1);
      return addMonths(prev, -1);
    });
  }, [viewMode]);

  const goToNext = useCallback(() => {
    setAnchorDate((prev) => {
      if (viewMode === 'day') return addDays(prev, 1);
      if (viewMode === 'week') return addWeeks(prev, 1);
      return addMonths(prev, 1);
    });
  }, [viewMode]);

  const goToToday = useCallback(() => {
    setAnchorDate(new Date());
  }, []);

  const openDayView = useCallback((date: Date) => {
    setAnchorDate(date);
    setViewMode('day');
  }, []);

  const isToday = useCallback((date: Date) => isSameDay(date, new Date()), []);
  const isInActiveMonth = useCallback(
    (date: Date) => isSameMonth(date, anchorDate),
    [anchorDate]
  );

  const isCurrentPeriod = useCallback(() => {
    const today = new Date();
    if (viewMode === 'day') return isSameDay(anchorDate, today);
    if (viewMode === 'week') {
      return isSameDay(
        startOfWeek(anchorDate, { weekStartsOn: 1 }),
        startOfWeek(today, { weekStartsOn: 1 })
      );
    }
    return isSameMonth(anchorDate, today);
  }, [viewMode, anchorDate]);

  return {
    viewMode,
    setViewMode,
    anchorDate,
    rangeStart,
    rangeEnd,
    daysInRange,
    tasksByDay,
    isLoading,
    error,
    employees,
    projects,
    selectedEmployee,
    selectedProject,
    selectedPriority,
    setSelectedEmployee,
    setSelectedProject,
    setSelectedPriority,
    goToPrevious,
    goToNext,
    goToToday,
    openDayView,
    isCurrentPeriod,
    isToday,
    isInActiveMonth,
    refreshPlanning: fetchTasks,
  };
};
