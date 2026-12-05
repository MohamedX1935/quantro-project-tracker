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
import { computeReportSha256 } from '@/lib/probativeUtils';
import {
  parseTechnicalReadings,
  type TechnicalReadingItem,
} from '@/lib/sectorPacks';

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
  arrival_time: string | null;
  departure_time: string | null;
  technical_readings: TechnicalReadingItem[];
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
  // Sprint 2 — Signature tactile client, GPS ponctuel, Scellement SHA-256 & Cachet humide
  client_signer_name: string | null;
  client_signer_role: string | null;
  client_signer_email: string | null;
  client_signature_path: string | null;
  client_signed_at: string | null;
  client_consent_accepted: boolean;
  signed_latitude: number | null;
  signed_longitude: number | null;
  signed_accuracy_m: number | null;
  integrity_sha256: string | null;
  sealed_at: string | null;
  stamped_pv_path: string | null;
  stamped_pv_name: string | null;
  stamped_pv_uploaded_at: string | null;
  // Sprint 3 — Levée de réserves contradictoire
  reserve_lifted_at: string | null;
  reserve_lifted_by: string | null;
  reserve_lift_note: string | null;
  reserve_lift_attachment_path: string | null;
  reserve_lift_attachment_name: string | null;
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
      sector_pack?: string | null;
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
  reserve_lifter?: {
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
  arrival_time?: string | null;
  departure_time?: string | null;
  technical_readings?: TechnicalReadingItem[];
  quality_rating?: string;
  delivery_status?: DeliveryStatus;
  checklist?: ReportChecklistItem[];
  location?: string;
  attachments?: ReportAttachment[];
  // Signature client optionnelle recueillie sur place lors de la soumission
  client_signer_name?: string;
  client_signer_role?: string;
  client_signer_email?: string;
  client_signature_path?: string;
  client_signed_at?: string;
  client_consent_accepted?: boolean;
  signed_latitude?: number | null;
  signed_longitude?: number | null;
  signed_accuracy_m?: number | null;
}

export interface LiftReservesInput {
  taskId: string;
  note: string;
  file?: File | null;
}

export interface RecordClientSignatureInput {
  taskId: string;
  signerName: string;
  signerRole: string;
  signerEmail?: string;
  signatureBlob: Blob;
  consentAccepted: boolean;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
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
              po_number,
              sector_pack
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
            .flatMap((r) => [r.employee_id, r.reviewed_by, r.reserve_lifted_by])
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
        const lifter = row.reserve_lifted_by ? usersMap.get(row.reserve_lifted_by) : undefined;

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
          arrival_time: row.arrival_time,
          departure_time: row.departure_time,
          technical_readings: parseTechnicalReadings(row.technical_readings),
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
          client_signer_name: row.client_signer_name,
          client_signer_role: row.client_signer_role,
          client_signer_email: row.client_signer_email,
          client_signature_path: row.client_signature_path,
          client_signed_at: row.client_signed_at,
          client_consent_accepted: Boolean(row.client_consent_accepted),
          signed_latitude: row.signed_latitude !== null ? Number(row.signed_latitude) : null,
          signed_longitude: row.signed_longitude !== null ? Number(row.signed_longitude) : null,
          signed_accuracy_m: row.signed_accuracy_m !== null ? Number(row.signed_accuracy_m) : null,
          integrity_sha256: row.integrity_sha256,
          sealed_at: row.sealed_at,
          stamped_pv_path: row.stamped_pv_path,
          stamped_pv_name: row.stamped_pv_name,
          stamped_pv_uploaded_at: row.stamped_pv_uploaded_at,
          reserve_lifted_at: row.reserve_lifted_at,
          reserve_lifted_by: row.reserve_lifted_by,
          reserve_lift_note: row.reserve_lift_note,
          reserve_lift_attachment_path: row.reserve_lift_attachment_path,
          reserve_lift_attachment_name: row.reserve_lift_attachment_name,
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
              sector_pack: row.project_tasks?.projects?.sector_pack ?? null,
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
          reserve_lifter: lifter
            ? {
                first_name: lifter.first_name,
                last_name: lifter.last_name,
                username: lifter.username,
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
    const attachments = reportData.attachments ?? [];
    const technicalReadings = (reportData.technical_readings ?? []).filter(
      (r) => r.label.trim() || r.value.trim() || r.reference_sn.trim()
    );
    const arrivalTime = reportData.arrival_time?.trim() || null;
    const departureTime = reportData.departure_time?.trim() || null;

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

    const hasClientSig = Boolean(reportData.client_signature_path);
    const signedAt = hasClientSig
      ? reportData.client_signed_at || new Date().toISOString()
      : null;

    const sha256 = await computeReportSha256({
      task_id: reportData.task_id,
      employee_id: user.id,
      summary: reportData.summary,
      difficulties: reportData.difficulties,
      solutions: reportData.solutions,
      recommendations: reportData.recommendations,
      time_spent: parsedTime,
      arrival_time: arrivalTime,
      departure_time: departureTime,
      technical_readings: technicalReadings,
      quality_rating: reportData.quality_rating,
      delivery_status: deliveryStatus,
      location: reportData.location,
      checklist,
      attachments,
      review_status: 'en_attente',
      client_signer_name: reportData.client_signer_name,
      client_signer_role: reportData.client_signer_role,
      client_signer_email: reportData.client_signer_email,
      client_signature_path: reportData.client_signature_path,
      client_signed_at: signedAt,
      client_consent_accepted: Boolean(reportData.client_consent_accepted),
      signed_latitude: reportData.signed_latitude,
      signed_longitude: reportData.signed_longitude,
    });

    const insertData = {
      task_id: reportData.task_id,
      employee_id: user.id,
      summary: reportData.summary.trim(),
      difficulties: reportData.difficulties?.trim() || null,
      solutions: reportData.solutions?.trim() || null,
      recommendations: reportData.recommendations?.trim() || null,
      time_spent: parsedTime,
      arrival_time: arrivalTime,
      departure_time: departureTime,
      technical_readings: technicalReadings as unknown as Json,
      quality_rating: reportData.quality_rating?.trim() || null,
      delivery_status: deliveryStatus,
      checklist: checklist as unknown as Json,
      location: reportData.location?.trim() || null,
      attachments: attachments as unknown as Json,
      generated_report: executiveSummary,
      client_signer_name: reportData.client_signer_name?.trim() || null,
      client_signer_role: reportData.client_signer_role?.trim() || null,
      client_signer_email: reportData.client_signer_email?.trim().toLowerCase() || null,
      client_signature_path: reportData.client_signature_path || null,
      client_signed_at: signedAt,
      client_consent_accepted: Boolean(reportData.client_consent_accepted),
      signed_latitude: reportData.signed_latitude ?? null,
      signed_longitude: reportData.signed_longitude ?? null,
      signed_accuracy_m: reportData.signed_accuracy_m ?? null,
      integrity_sha256: sha256,
      sealed_at: hasClientSig ? signedAt : null,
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

    const existing = reports.find((r) => r.id === reportId);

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

    const hasNewSig = Boolean(reportData.client_signature_path);
    const sigPath = reportData.client_signature_path || existing?.client_signature_path || null;
    const signedAt = hasNewSig
      ? reportData.client_signed_at || new Date().toISOString()
      : existing?.client_signed_at || null;
    const signerName =
      reportData.client_signer_name?.trim() || existing?.client_signer_name || null;
    const signerRole =
      reportData.client_signer_role?.trim() || existing?.client_signer_role || null;
    const signerEmail =
      reportData.client_signer_email?.trim().toLowerCase() || existing?.client_signer_email || null;
    const consent =
      reportData.client_consent_accepted !== undefined
        ? Boolean(reportData.client_consent_accepted)
        : Boolean(existing?.client_consent_accepted);
    const lat =
      reportData.signed_latitude !== undefined
        ? reportData.signed_latitude
        : existing?.signed_latitude ?? null;
    const lng =
      reportData.signed_longitude !== undefined
        ? reportData.signed_longitude
        : existing?.signed_longitude ?? null;
    const acc =
      reportData.signed_accuracy_m !== undefined
        ? reportData.signed_accuracy_m
        : existing?.signed_accuracy_m ?? null;

    const arrivalTime =
      reportData.arrival_time !== undefined
        ? reportData.arrival_time?.trim() || null
        : existing?.arrival_time ?? null;
    const departureTime =
      reportData.departure_time !== undefined
        ? reportData.departure_time?.trim() || null
        : existing?.departure_time ?? null;
    const technicalReadings = (
      reportData.technical_readings ?? existing?.technical_readings ?? []
    ).filter((r) => r.label.trim() || r.value.trim() || r.reference_sn.trim());

    const sha256 = await computeReportSha256({
      task_id: reportData.task_id || existing?.task_id || '',
      employee_id: existing?.employee_id || user.id,
      summary: reportData.summary || existing?.summary || '',
      difficulties: reportData.difficulties ?? existing?.difficulties,
      solutions: reportData.solutions ?? existing?.solutions,
      recommendations: reportData.recommendations ?? existing?.recommendations,
      time_spent: parsedTime,
      arrival_time: arrivalTime,
      departure_time: departureTime,
      technical_readings: technicalReadings,
      quality_rating: reportData.quality_rating ?? existing?.quality_rating,
      delivery_status: reportData.delivery_status ?? existing?.delivery_status ?? 'conforme',
      location: reportData.location ?? existing?.location,
      checklist: reportData.checklist ?? existing?.checklist ?? [],
      attachments: reportData.attachments ?? existing?.attachments ?? [],
      review_status: 'en_attente',
      client_signer_name: signerName,
      client_signer_role: signerRole,
      client_signer_email: signerEmail,
      client_signature_path: sigPath,
      client_signed_at: signedAt,
      client_consent_accepted: consent,
      signed_latitude: lat,
      signed_longitude: lng,
    });

    const { data, error: updateError } = await supabase
      .from('task_reports')
      .update({
        summary: reportData.summary?.trim(),
        difficulties: reportData.difficulties?.trim() || null,
        solutions: reportData.solutions?.trim() || null,
        recommendations: reportData.recommendations?.trim() || null,
        time_spent: parsedTime,
        arrival_time: arrivalTime,
        departure_time: departureTime,
        technical_readings: technicalReadings as unknown as Json,
        quality_rating: reportData.quality_rating?.trim() || null,
        delivery_status: reportData.delivery_status ?? 'conforme',
        checklist: (reportData.checklist ?? []) as unknown as Json,
        location: reportData.location?.trim() || null,
        attachments: (reportData.attachments ?? []) as unknown as Json,
        generated_report: executiveSummary,
        client_signer_name: signerName,
        client_signer_role: signerRole,
        client_signer_email: signerEmail,
        client_signature_path: sigPath,
        client_signed_at: signedAt,
        client_consent_accepted: consent,
        signed_latitude: lat,
        signed_longitude: lng,
        signed_accuracy_m: acc,
        integrity_sha256: sha256,
        sealed_at: sigPath ? existing?.sealed_at || signedAt : existing?.sealed_at || null,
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

    // Récupérer la ligne courante pour recalculer l'empreinte SHA-256 de scellement
    const { data: currentRow } = await supabase
      .from('task_reports')
      .select('*')
      .eq('id', reportId)
      .maybeSingle();

    let sha256 = currentRow?.integrity_sha256 ?? null;
    let sealedAt = currentRow?.sealed_at ?? null;

    if (currentRow) {
      sha256 = await computeReportSha256({
        task_id: currentRow.task_id,
        employee_id: currentRow.employee_id,
        summary: currentRow.summary,
        difficulties: currentRow.difficulties,
        solutions: currentRow.solutions,
        recommendations: currentRow.recommendations,
        time_spent: currentRow.time_spent,
        arrival_time: currentRow.arrival_time,
        departure_time: currentRow.departure_time,
        technical_readings: parseTechnicalReadings(currentRow.technical_readings),
        quality_rating: currentRow.quality_rating,
        delivery_status: currentRow.delivery_status,
        location: currentRow.location,
        checklist: parseChecklist(currentRow.checklist),
        attachments: parseAttachments(currentRow.attachments),
        review_status: status,
        reviewed_by: user.id,
        reviewed_at: now,
        client_signer_name: currentRow.client_signer_name,
        client_signer_role: currentRow.client_signer_role,
        client_signer_email: currentRow.client_signer_email,
        client_signature_path: currentRow.client_signature_path,
        client_signed_at: currentRow.client_signed_at,
        client_consent_accepted: Boolean(currentRow.client_consent_accepted),
        signed_latitude: currentRow.signed_latitude,
        signed_longitude: currentRow.signed_longitude,
      });

      if (status === 'valide') {
        sealedAt = currentRow.sealed_at || now;
      } else if (!currentRow.client_signature_path) {
        sealedAt = null;
      }
    }

    const { error: reviewError } = await supabase
      .from('task_reports')
      .update({
        review_status: status,
        reviewed_by: user.id,
        reviewed_at: now,
        reviewer_comment: status === 'valide' ? null : comment?.trim() || null,
        integrity_sha256: sha256,
        sealed_at: sealedAt,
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

  const recordClientSignature = async (
    reportId: string,
    input: RecordClientSignatureInput
  ): Promise<{
    client_signature_path: string;
    client_signed_at: string;
    integrity_sha256: string;
    sealed_at: string;
  } | null> => {
    if (!user) return null;

    const sigPath = `${user.id}/${input.taskId}/sig_${Date.now()}.png`;
    const { error: uploadError } = await supabase.storage
      .from('task-reports')
      .upload(sigPath, input.signatureBlob, {
        contentType: 'image/png',
        upsert: false,
      });

    if (uploadError) {
      console.error('Error uploading client signature:', uploadError);
      throw new Error('Impossible d’enregistrer l’image de signature client.');
    }

    const signedAt = new Date().toISOString();

    const { data: currentRow, error: fetchErr } = await supabase
      .from('task_reports')
      .select('*')
      .eq('id', reportId)
      .single();

    if (fetchErr || !currentRow) {
      throw new Error('Rapport introuvable pour le scellement.');
    }

    const sha256 = await computeReportSha256({
      task_id: currentRow.task_id,
      employee_id: currentRow.employee_id,
      summary: currentRow.summary,
      difficulties: currentRow.difficulties,
      solutions: currentRow.solutions,
      recommendations: currentRow.recommendations,
      time_spent: currentRow.time_spent,
      arrival_time: currentRow.arrival_time,
      departure_time: currentRow.departure_time,
      technical_readings: parseTechnicalReadings(currentRow.technical_readings),
      quality_rating: currentRow.quality_rating,
      delivery_status: currentRow.delivery_status,
      location: currentRow.location,
      checklist: parseChecklist(currentRow.checklist),
      attachments: parseAttachments(currentRow.attachments),
      review_status: currentRow.review_status,
      reviewed_by: currentRow.reviewed_by,
      reviewed_at: currentRow.reviewed_at,
      client_signer_name: input.signerName.trim(),
      client_signer_role: input.signerRole.trim(),
      client_signer_email: input.signerEmail?.trim().toLowerCase() || null,
      client_signature_path: sigPath,
      client_signed_at: signedAt,
      client_consent_accepted: Boolean(input.consentAccepted),
      signed_latitude: input.latitude ?? null,
      signed_longitude: input.longitude ?? null,
    });

    const sealedAt = currentRow.sealed_at || signedAt;

    const { error: updateErr } = await supabase
      .from('task_reports')
      .update({
        client_signer_name: input.signerName.trim(),
        client_signer_role: input.signerRole.trim(),
        client_signer_email: input.signerEmail?.trim().toLowerCase() || null,
        client_signature_path: sigPath,
        client_signed_at: signedAt,
        client_consent_accepted: Boolean(input.consentAccepted),
        signed_latitude: input.latitude ?? null,
        signed_longitude: input.longitude ?? null,
        signed_accuracy_m: input.accuracy ?? null,
        integrity_sha256: sha256,
        sealed_at: sealedAt,
      })
      .eq('id', reportId);

    if (updateErr) {
      console.error('Error recording client signature:', updateErr);
      throw new Error(updateErr.message || 'Impossible de sceller la signature sur ce rapport.');
    }

    await fetchTaskReports();
    notifyStatsChanged();

    return {
      client_signature_path: sigPath,
      client_signed_at: signedAt,
      integrity_sha256: sha256,
      sealed_at: sealedAt,
    };
  };

  const uploadStampedPv = async (
    reportId: string,
    taskId: string,
    file: File
  ): Promise<{
    stamped_pv_path: string;
    stamped_pv_name: string;
    stamped_pv_uploaded_at: string;
  } | null> => {
    if (!user) return null;

    const cleanName = file.name
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .replace(/_{2,}/g, '_');
    const filePath = `${user.id}/${taskId}/stamped_${Date.now()}_${cleanName}`;

    const { error: uploadError } = await supabase.storage
      .from('task-reports')
      .upload(filePath, file);

    if (uploadError) {
      console.error('Error uploading stamped PV:', uploadError);
      throw new Error('Impossible de téléverser le PV cacheté.');
    }

    const uploadedAt = new Date().toISOString();

    const { error: updateError } = await supabase
      .from('task_reports')
      .update({
        stamped_pv_path: filePath,
        stamped_pv_name: file.name,
        stamped_pv_uploaded_at: uploadedAt,
      })
      .eq('id', reportId);

    if (updateError) {
      console.error('Error linking stamped PV:', updateError);
      throw new Error('Impossible d’associer le PV cacheté au rapport.');
    }

    await fetchTaskReports();
    return {
      stamped_pv_path: filePath,
      stamped_pv_name: file.name,
      stamped_pv_uploaded_at: uploadedAt,
    };
  };

  const liftReportReserves = async (
    reportId: string,
    input: LiftReservesInput
  ): Promise<boolean> => {
    if (!user) return false;

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;

    if (input.file) {
      const cleanName = input.file.name
        .replace(/[^a-zA-Z0-9.-]/g, '_')
        .replace(/_{2,}/g, '_');
      attachmentPath = `${user.id}/${input.taskId}/reserve_lift_${Date.now()}_${cleanName}`;

      const { error: uploadErr } = await supabase.storage
        .from('task-reports')
        .upload(attachmentPath, input.file);

      if (uploadErr) {
        console.error('Error uploading reserve lift proof:', uploadErr);
        throw new Error('Impossible de téléverser la preuve de levée de réserves.');
      }
      attachmentName = input.file.name;
    }

    const liftedAt = new Date().toISOString();

    const { error: updateErr } = await supabase
      .from('task_reports')
      .update({
        reserve_lifted_at: liftedAt,
        reserve_lifted_by: user.id,
        reserve_lift_note: input.note.trim(),
        ...(attachmentPath
          ? {
              reserve_lift_attachment_path: attachmentPath,
              reserve_lift_attachment_name: attachmentName,
            }
          : {}),
      })
      .eq('id', reportId);

    if (updateErr) {
      console.error('Error lifting reserves:', updateErr);
      throw new Error(updateErr.message || 'Impossible d’enregistrer la levée de réserves.');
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
    recordClientSignature,
    uploadStampedPv,
    liftReportReserves,
    closeTaskFromReport,
    refreshReports: fetchTaskReports,
  };
};
