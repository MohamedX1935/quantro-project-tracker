import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { notifyStatsChanged } from '@/hooks/useAdminStats';
import type { Json } from '@/integrations/supabase/types';
import {
  buildExecutiveSummary,
  parseAttachments,
  parseChecklist,
  type DeliveryStatus,
  type ReportAttachment,
  type ReportChecklistItem,
  type ReviewStatus,
} from '@/lib/reportFormatters';

export interface TaskReport {
  id: string;
  reference_code: string | null;
  task_id: string;
  employee_id: string | null;
  summary: string;
  difficulties: string | null;
  solutions: string | null;
  recommendations: string | null;
  time_spent: number | null;
  quality_rating: string | null;
  delivery_status: DeliveryStatus;
  checklist: ReportChecklistItem[];
  location: string | null;
  attachments: ReportAttachment[];
  generated_report: string | null;
  review_status: ReviewStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_comment: string | null;
  created_at: string;
  updated_at: string;
  task?: {
    id: string;
    title: string;
    status: string | null;
    closed_by_admin: boolean;
    deadline: string | null;
    project: {
      id: string;
      name: string;
      location: string | null;
      created_by: string | null;
      client_name?: string | null;
      client_ice?: string | null;
      po_number?: string | null;
    };
  };
  employee?: {
    first_name: string | null;
    last_name: string | null;
    username: string;
    specialty: string | null;
  };
  reviewer?: {
    first_name: string | null;
    last_name: string | null;
    username: string;
  } | null;
}

export interface CreateReportInput {
  task_id: string;
  task_title?: string;
  project_name?: string;
  summary: string;
  difficulties?: string;
  solutions?: string;
  recommendations?: string;
  time_spent?: string | number | null;
  quality_rating?: string;
  delivery_status?: DeliveryStatus;
  checklist?: ReportChecklistItem[];
  location?: string;
  attachments?: ReportAttachment[];
}

export const useTaskReports = () => {
  const [reports, setReports] = useState<TaskReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user, activeOrgId } = useAuth();
  const userId = user?.id;
  const userRole = user?.role;

  const fetchTaskReports = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    setError(null);

    try {
      let query = supabase
        .from('task_reports')
        .select(`
          *,
          project_tasks!task_reports_task_id_fkey (
            id,
            title,
            status,
            closed_by_admin,
            deadline,
            projects!project_tasks_project_id_fkey (
              id,
              name,
              location,
              created_by,
              client_name,
              client_ice,
              po_number
            )
          )
        `);

      if (userRole === 'employee') {
        query = query.eq('employee_id', userId);
      } else if (activeOrgId) {
        query = query.eq('organization_id', activeOrgId);
      }

      const { data, error: fetchError } = await query.order('created_at', { ascending: false });

      if (fetchError) {
        console.error('Error fetching task reports:', fetchError);
        setError('Erreur lors du chargement des rapports');
        return;
      }

      const userIds = Array.from(
        new Set(
          (data ?? [])
            .flatMap((r) => [r.employee_id, r.reviewed_by])
            .filter((id): id is string => Boolean(id))
        )
      );

      let usersMap = new Map<
        string,
        {
          id: string;
          first_name: string | null;
          last_name: string | null;
          username: string;
          specialty: string | null;
        }
      >();

      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('app_users')
          .select('id, first_name, last_name, username, specialty')
          .in('id', userIds);

        usersMap = new Map((profiles ?? []).map((p) => [p.id, p]));
      }

      const transformed: TaskReport[] = (data ?? []).map((row) => {
        const emp = row.employee_id ? usersMap.get(row.employee_id) : undefined;
        const rev = row.reviewed_by ? usersMap.get(row.reviewed_by) : undefined;

        return {
          id: row.id,
          reference_code: row.reference_code,
          task_id: row.task_id,
          employee_id: row.employee_id,
          summary: row.summary,
          difficulties: row.difficulties,
          solutions: row.solutions,
          recommendations: row.recommendations,
          time_spent: row.time_spent,
          quality_rating: row.quality_rating,
          delivery_status: (row.delivery_status as DeliveryStatus) || 'conforme',
          checklist: parseChecklist(row.checklist),
          location: row.location,
          attachments: parseAttachments(row.attachments),
          generated_report: row.generated_report,
          review_status: (row.review_status as ReviewStatus) || 'en_attente',
          reviewed_by: row.reviewed_by,
          reviewed_at: row.reviewed_at,
          reviewer_comment: row.reviewer_comment,
          created_at: row.created_at,
          updated_at: row.updated_at,
          task: {
            id: row.project_tasks?.id || row.task_id,
            title: row.project_tasks?.title || 'Tâche non spécifiée',
            status: row.project_tasks?.status ?? null,
            closed_by_admin: Boolean(row.project_tasks?.closed_by_admin),
            deadline: row.project_tasks?.deadline ?? null,
            project: {
              id: row.project_tasks?.projects?.id || '',
              name: row.project_tasks?.projects?.name || 'Projet non défini',
              location: row.project_tasks?.projects?.location ?? null,
              created_by: row.project_tasks?.projects?.created_by ?? null,
              client_name: row.project_tasks?.projects?.client_name ?? null,
              client_ice: row.project_tasks?.projects?.client_ice ?? null,
              po_number: row.project_tasks?.projects?.po_number ?? null,
            },
          },
          employee: emp
            ? {
                first_name: emp.first_name,
                last_name: emp.last_name,
                username: emp.username,
                specialty: emp.specialty,
              }
            : undefined,
          reviewer: rev
            ? {
                first_name: rev.first_name,
                last_name: rev.last_name,
                username: rev.username,
              }
            : null,
        };
      });

      setReports(transformed);
    } catch (err) {
      console.error('Error fetching task reports:', err);
      setError('Erreur de connexion');
    } finally {
      setIsLoading(false);
    }
  }, [userId, userRole, activeOrgId]);

  const createTaskReport = async (reportData: CreateReportInput) => {
    if (!user) return null;

    const employeeName =
      user.firstName && user.lastName
        ? `${user.firstName} ${user.lastName}`
        : user.username;

    const parsedTime =
      reportData.time_spent !== undefined &&
      reportData.time_spent !== null &&
      String(reportData.time_spent).trim() !== '' &&
      !Number.isNaN(parseFloat(String(reportData.time_spent)))
        ? parseFloat(String(reportData.time_spent))
        : null;

    const deliveryStatus: DeliveryStatus = reportData.delivery_status ?? 'conforme';
    const checklist = reportData.checklist ?? [];

    const executiveSummary = buildExecutiveSummary({
      taskTitle: reportData.task_title,
      projectName: reportData.project_name,
      employeeName,
      deliveryStatus,
      timeSpent: parsedTime,
      qualityRating: reportData.quality_rating,
      difficulties: reportData.difficulties,
      solutions: reportData.solutions,
      checklist,
    });

    const insertData = {
      task_id: reportData.task_id,
      employee_id: user.id,
      summary: reportData.summary.trim(),
      difficulties: reportData.difficulties?.trim() || null,
      solutions: reportData.solutions?.trim() || null,
      recommendations: reportData.recommendations?.trim() || null,
      time_spent: parsedTime,
      quality_rating: reportData.quality_rating?.trim() || null,
      delivery_status: deliveryStatus,
      checklist: checklist as unknown as Json,
      location: reportData.location?.trim() || null,
      attachments: (reportData.attachments ?? []) as unknown as Json,
      generated_report: executiveSummary,
    };

    const { data, error: insertError } = await supabase
      .from('task_reports')
      .insert(insertData)
      .select()
      .single();

    if (insertError) {
      console.error('Error creating task report:', insertError);
      throw insertError;
    }

    await fetchTaskReports();
    notifyStatsChanged();
    return data;
  };

  const updateTaskReport = async (reportId: string, reportData: Partial<CreateReportInput>) => {
    if (!user) return null;

    const parsedTime =
      reportData.time_spent !== undefined &&
      reportData.time_spent !== null &&
      String(reportData.time_spent).trim() !== '' &&
      !Number.isNaN(parseFloat(String(reportData.time_spent)))
        ? parseFloat(String(reportData.time_spent))
        : null;

    const employeeName =
      user.firstName && user.lastName
        ? `${user.firstName} ${user.lastName}`
        : user.username;

    const executiveSummary = buildExecutiveSummary({
      taskTitle: reportData.task_title,
      projectName: reportData.project_name,
      employeeName,
      deliveryStatus: reportData.delivery_status,
      timeSpent: parsedTime,
      qualityRating: reportData.quality_rating,
      difficulties: reportData.difficulties,
      solutions: reportData.solutions,
      checklist: reportData.checklist,
    });

    const { data, error: updateError } = await supabase
      .from('task_reports')
      .update({
        summary: reportData.summary?.trim(),
        difficulties: reportData.difficulties?.trim() || null,
        solutions: reportData.solutions?.trim() || null,
        recommendations: reportData.recommendations?.trim() || null,
        time_spent: parsedTime,
        quality_rating: reportData.quality_rating?.trim() || null,
        delivery_status: reportData.delivery_status ?? 'conforme',
        checklist: (reportData.checklist ?? []) as unknown as Json,
        location: reportData.location?.trim() || null,
        attachments: (reportData.attachments ?? []) as unknown as Json,
        generated_report: executiveSummary,
      })
      .eq('id', reportId)
      .select()
      .single();

    if (updateError) {
      console.error('Error updating task report:', updateError);
      throw updateError;
    }

    await fetchTaskReports();
    notifyStatsChanged();
    return data;
  };

  const reviewTaskReport = async (
    reportId: string,
    status: 'valide' | 'revision_demandee',
    comment?: string,
    options?: { taskId?: string; closeTask?: boolean }
  ): Promise<boolean> => {
    if (!user) return false;

    const now = new Date().toISOString();

    const { error: reviewError } = await supabase
      .from('task_reports')
      .update({
        review_status: status,
        reviewed_by: user.id,
        reviewed_at: now,
        reviewer_comment: status === 'valide' ? null : comment?.trim() || null,
      })
      .eq('id', reportId);

    if (reviewError) {
      console.error('Error reviewing task report:', reviewError);
      return false;
    }

    // Synchroniser la clôture de la tâche associée si demandé ou en cas de demande de complément
    if (options?.taskId) {
      if (status === 'valide' && options.closeTask) {
        const { error: closeError } = await supabase
          .from('project_tasks')
          .update({
            closed_by_admin: true,
            updated_at: now,
          })
          .eq('id', options.taskId);

        if (closeError) {
          console.error('Error closing task alongside report validation:', closeError);
        }
      } else if (status === 'revision_demandee') {
        const { error: reopenError } = await supabase
          .from('project_tasks')
          .update({
            closed_by_admin: false,
            updated_at: now,
          })
          .eq('id', options.taskId);

        if (reopenError) {
          console.error('Error reopening task on revision request:', reopenError);
        }
      }
    }

    await fetchTaskReports();
    notifyStatsChanged();
    return true;
  };

  const closeTaskFromReport = async (taskId: string): Promise<boolean> => {
    if (!user) return false;

    const { error: closeError } = await supabase
      .from('project_tasks')
      .update({
        closed_by_admin: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', taskId);

    if (closeError) {
      console.error('Error closing task:', closeError);
      return false;
    }

    await fetchTaskReports();
    notifyStatsChanged();
    return true;
  };

  useEffect(() => {
    if (userId) {
      fetchTaskReports();
    }
  }, [userId, fetchTaskReports]);

  return {
    reports,
    isLoading,
    error,
    createTaskReport,
    updateTaskReport,
    reviewTaskReport,
    closeTaskFromReport,
    refreshReports: fetchTaskReports,
  };
};
