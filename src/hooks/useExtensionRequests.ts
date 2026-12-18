
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { reportDbError } from '@/lib/dbErrors';
import { useAuth } from '@/contexts/AuthContext';
import { notifyStatsChanged } from '@/hooks/useAdminStats';
import { insertWithOfflineFallback, listPendingInserts, type InsertOp } from '@/lib/offline/outbox';
import { useRefetchOnResync } from '@/lib/offline/useOfflineSync';

export interface ExtensionRequest {
  id: string;
  task_id: string;
  employee_id: string | null; // null si le compte du collaborateur a été supprimé
  reason: string;
  requested_extension: string | null;
  status: string;
  admin_response: string | null;
  created_at: string;
  updated_at: string;
  task?: {
    id?: string;
    title: string;
    project: {
      id?: string;
      name: string;
    };
  };
  employee?: {
    first_name: string;
    last_name: string;
    username: string;
  };
  /** Demande faite sans réseau, gardée sur l'appareil en attendant l'envoi. */
  pending_sync?: boolean;
}

/** Demande créée hors ligne, affichée comme les autres en attendant l'envoi. */
function pendingToRequest(op: InsertOp): ExtensionRequest {
  const row = op.row as { id: string; task_id: string; employee_id: string; reason: string; requested_extension: string | null };
  const created = new Date(op.createdAt).toISOString();
  return {
    id: row.id,
    task_id: row.task_id,
    employee_id: row.employee_id,
    reason: row.reason,
    requested_extension: row.requested_extension,
    status: 'En attente',
    admin_response: null,
    created_at: created,
    updated_at: created,
    task: { id: row.task_id, title: op.label, project: { name: '' } },
    pending_sync: true,
  };
}

export const useExtensionRequests = () => {
  const [requests, setRequests] = useState<ExtensionRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user, activeOrgId } = useAuth();

  const fetchExtensionRequests = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);

    try {
      let query = supabase
        .from('extension_requests')
        .select(`
          *,
          project_tasks!extension_requests_task_id_fkey (
            id,
            title,
            projects!project_tasks_project_id_fkey (
              id,
              name,
              created_by
            )
          )
        `);

      // Si c'est un employé, ne récupérer que ses demandes
      if (user?.role === 'employee') {
        query = query.eq('employee_id', user.id);
      } else if (activeOrgId) {
        query = query.eq('organization_id', activeOrgId);
      }

      const { data: requestsData, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching extension requests:', error);
        setError('Erreur lors du chargement des demandes');
        return;
      }

      // Défense en profondeur côté client : un admin ne voit que les demandes des projets qu'il a créés
      const scopedRequestsData =
        user?.role === 'admin'
          ? (requestsData || []).filter(
              (req) => req.project_tasks?.projects?.created_by === user.id
            )
          : requestsData || [];

      // Récupérer les informations des employés pour les demandes (côté admin)
      const employeeIds = [...new Set(scopedRequestsData.map(req => req.employee_id))];
      let employeesData: {
        id: string;
        first_name: string | null;
        last_name: string | null;
        username: string;
      }[] = [];

      if (employeeIds.length > 0 && (user?.role === 'admin' || user?.role === 'root')) {
        const { data: employees, error: employeesError } = await supabase
          .from('app_users')
          .select('id, first_name, last_name, username')
          .in('id', employeeIds.filter((id): id is string => Boolean(id)));

        if (!employeesError && employees) {
          employeesData = employees;
        } else {
          console.error('Error fetching employees:', employeesError);
        }
      }

      // Transformer les données pour correspondre à l'interface
      const transformedRequests = scopedRequestsData.map(request => {
        const employee = employeesData.find(emp => emp.id === request.employee_id);
        
        return {
          ...request,
          task: {
            id: request.project_tasks?.id || request.task_id,
            title: request.project_tasks?.title || 'Tâche non trouvée',
            project: {
              id: request.project_tasks?.projects?.id || '',
              name: request.project_tasks?.projects?.name || 'Projet non défini'
            }
          },
          employee: employee ? {
            first_name: employee.first_name || '',
            last_name: employee.last_name || '',
            username: employee.username || ''
          } : undefined
        };
      }) || [];

      // Collaborateur : ses demandes faites hors ligne, pas encore envoyées.
      const pending =
        user?.role === 'employee'
          ? (await listPendingInserts('extension_requests'))
              .filter((op) => !transformedRequests.some((r) => r.id === op.row.id))
              .map(pendingToRequest)
          : [];

      setRequests([...pending.reverse(), ...transformedRequests]);
    } catch (error) {
      console.error('Error fetching extension requests:', error);
      setError('Erreur de connexion');
    } finally {
      setIsLoading(false);
    }
  }, [user, activeOrgId]);

  /**
   * Demande de prolongation : envoyée tout de suite si le réseau répond, sinon
   * gardée sur l'appareil ('queued') et envoyée automatiquement au retour du réseau.
   */
  const createExtensionRequest = async (requestData: {
    task_id: string;
    reason: string;
    requested_extension: string;
    task_title?: string;
  }): Promise<'sent' | 'queued' | false> => {
    if (!user) return false;

    try {
      const { queued } = await insertWithOfflineFallback({
        table: 'extension_requests',
        row: {
          task_id: requestData.task_id,
          employee_id: user.id,
          reason: requestData.reason,
          requested_extension: requestData.requested_extension,
        },
        label: requestData.task_title ? `Demande de délai — ${requestData.task_title}` : 'Demande de délai',
      });

      await fetchExtensionRequests(true);
      if (!queued) notifyStatsChanged();
      return queued ? 'queued' : 'sent';
    } catch (error) {
      reportDbError('Demande de délai non envoyée', error as Error);
      return false;
    }
  };

  const updateExtensionRequest = async (
    requestId: string,
    status: string,
    adminResponse?: string
  ): Promise<boolean> => {
    // Décision et report de l'échéance dans une seule transaction côté base
    const { error } = await supabase.rpc('decide_extension_request', {
      p_request_id: requestId,
      p_status: status,
      p_admin_response: adminResponse ?? null,
    });
    if (error) {
      reportDbError('Décision impossible', error);
      return false;
    }
    await fetchExtensionRequests();
    notifyStatsChanged();
    return true;
  };

  useEffect(() => {
    if (user) {
      fetchExtensionRequests();
    }
  }, [user, fetchExtensionRequests]);

  useRefetchOnResync(() => (user ? fetchExtensionRequests(true) : undefined));

  return {
    requests,
    isLoading,
    error,
    createExtensionRequest,
    updateExtensionRequest,
    refreshRequests: () => fetchExtensionRequests()
  };
};
