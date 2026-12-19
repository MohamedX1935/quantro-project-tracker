import { usePageTitle } from "@/hooks/usePageTitle";
import { errorMessage } from "@/lib/dbErrors";
import { ICE_ERROR_MESSAGE, isValidIce, normalizeIce } from "@/lib/validators";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar, MapPin, Users, User, Plus, X, ArrowLeft, Check, Loader2, Pencil, Clock, Eye } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useAuth, type User as AppUser } from "@/contexts/AuthContext";
import type { Tables } from "@/integrations/supabase/types";
import { useProjects } from "@/contexts/ProjectContext";
import { useTaskReports } from "@/hooks/useTaskReports";
import { supabase } from "@/integrations/supabase/client";
import ProjectTaskActions from "@/components/ProjectTaskActions";
import { EmployeeSpecialtyPicker } from "@/components/EmployeeSpecialtyPicker";

type ProjectTaskRow = Tables<"project_tasks"> & {
  assignee?: AppUser | null;
  assigned_by_user?: { first_name: string | null; last_name: string | null; username: string } | null;
};

type NewTaskInput = {
  title: FormDataEntryValue | null;
  description: FormDataEntryValue | null;
  assignee: AppUser | null;
  priority: FormDataEntryValue | null;
  deadline: FormDataEntryValue | null;
};

const ProjectDetails = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [assignedEmployees, setAssignedEmployees] = useState<AppUser[]>([]);
  const [projectTasks, setProjectTasks] = useState<ProjectTaskRow[]>([]);
  const [pendingExtensionsByTask, setPendingExtensionsByTask] = useState<Record<string, { requested_extension: string | null }>>({});
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTaskRow | null>(null);
  const [taskEditForm, setTaskEditForm] = useState({
    title: "",
    description: "",
    assigneeId: "",
    status: "En cours",
    priority: "moyenne",
    deadline: "",
  });
  const [showEditProject, setShowEditProject] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    description: "",
    deadline: "",
    priority: "moyenne",
    location: "",
    client_name: "",
    client_ice: "",
    po_number: "",
    client_contact_name: "",
    client_contact_phone: "",
    client_contact_email: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const tabFromUrl = searchParams.get('tab');
  const activeTab =
    tabFromUrl && ['overview', 'team', 'tasks'].includes(tabFromUrl)
      ? tabFromUrl
      : 'overview';
  const setActiveTab = useCallback((tab: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === 'overview') {
          next.delete('tab');
        } else {
          next.set('tab', tab);
        }
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const lastFocusedTaskRef = useRef<string | null>(null);
  const { users, user } = useAuth();
  const { projects, updateProject, isLoading: projectsLoading } = useProjects();
  // Charger les rapports UNE seule fois pour toutes les tâches (évite le N+1)
  const { reports, reviewTaskReport, recordClientSignature } = useTaskReports();

  const reportsByTaskId = useMemo(
    () => new Map(reports.map((r) => [r.task_id, r])),
    [reports]
  );

  // Protéger la route dossier projet contre un accès direct employé
  useEffect(() => {
    if (user && user.role === 'employee') {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  // Vérifier s'il y a un taskId ou une origine (from=reports|extensions) dans l'URL
  const taskIdFromUrl = searchParams.get('taskId');
  const fromParam = searchParams.get('from');

  const project = projects.find(p => p.id === projectId);
  usePageTitle(project?.name ?? "Projet");
  const canManage = Boolean(
    user && project && (user.role === 'root' || project.created_by === user.id)
  );
  const ownerUser = project ? users.find((u) => u.id === project.created_by) : undefined;
  const ownerDisplayName =
    ownerUser?.firstName && ownerUser?.lastName
      ? `${ownerUser.firstName} ${ownerUser.lastName}`
      : ownerUser?.username || 'Administrateur';

  // Filtrer les employés disponibles pour assignation
  const availableEmployees = users.filter(user => 
    user.role === 'employee' && 
    !assignedEmployees.find(emp => emp.id === user.id)
  );


  // Gérer l'ouverture automatique de l'onglet des tâches, le défilement et la mise en évidence
  useEffect(() => {
    if (
      taskIdFromUrl &&
      projectTasks.length > 0 &&
      lastFocusedTaskRef.current !== taskIdFromUrl
    ) {
      const taskExists = projectTasks.find(task => task.id === taskIdFromUrl);
      if (taskExists) {
        lastFocusedTaskRef.current = taskIdFromUrl;
        setActiveTab("tasks");
        setHighlightedTaskId(taskIdFromUrl);
        setTimeout(() => {
          const el = document.getElementById(`task-card-${taskIdFromUrl}`);
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 120);
        setTimeout(() => {
          setHighlightedTaskId(null);
        }, 3500);
      }
    }
  }, [taskIdFromUrl, projectTasks, setActiveTab]);

  const loadProjectData = useCallback(async () => {
    if (!projectId) return;
    
    setIsLoading(true);
    try {
      // Charger les employés assignés
      const { data: assignments, error: assignmentsError } = await supabase
        .from('project_assignments')
        .select('employee_id')
        .eq('project_id', projectId);

      if (assignmentsError) {
        console.error('Error loading assignments:', assignmentsError);
      } else if (assignments) {
        const assignedEmployeeIds = assignments.map(a => a.employee_id);
        const assignedEmps = users.filter(user => assignedEmployeeIds.includes(user.id));
        setAssignedEmployees(assignedEmps);
      }

      // Charger les tâches avec les informations de l'assignateur
      const { data: tasks, error: tasksError } = await supabase
        .from('project_tasks')
        .select(`
          *,
          assigned_by_user:app_users!assigned_by (
            first_name,
            last_name,
            username
          )
        `)
        .eq('project_id', projectId);

      if (tasksError) {
        console.error('Error loading tasks:', tasksError);
      } else if (tasks) {
        const tasksWithAssignees = tasks.map(task => ({
          ...task,
          assignee: task.assignee_id ? users.find(u => u.id === task.assignee_id) : null
        }));
        setProjectTasks(tasksWithAssignees);

        // Charger les demandes de prolongation en attente pour ces tâches
        const taskIds = tasks.map((t) => t.id);
        if (taskIds.length > 0) {
          const { data: extData } = await supabase
            .from('extension_requests')
            .select('task_id, requested_extension')
            .in('task_id', taskIds)
            .eq('status', 'En attente');

          const extMap: Record<string, { requested_extension: string | null }> = {};
          for (const row of extData ?? []) {
            extMap[row.task_id] = { requested_extension: row.requested_extension };
          }
          setPendingExtensionsByTask(extMap);
        } else {
          setPendingExtensionsByTask({});
        }
      }
    } catch (error) {
      console.error('Error loading project data:', error);
      toast({
        title: "Erreur",
        description: "Impossible de charger les données du projet.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [projectId, users]);

  // Charger les données du projet (et les recharger quand la liste des comptes arrive,
  // sinon l'équipe affectée restait vide au premier affichage)
  useEffect(() => {
    if (projectId) {
      loadProjectData();
    }
  }, [projectId, loadProjectData]);

  const handleAssignEmployee = async (employee: AppUser) => {
    if (!projectId) return;
    const displayName =
      employee.firstName && employee.lastName
        ? `${employee.firstName} ${employee.lastName}`
        : employee.username;

    // Mise à jour optimiste + enregistrement automatique immédiat
    setAssignedEmployees((prev) =>
      prev.some((e) => e.id === employee.id) ? prev : [...prev, employee]
    );
    setIsSaving(true);

    try {
      const { error } = await supabase
        .from('project_assignments')
        .insert({
          project_id: projectId,
          employee_id: employee.id,
        });

      if (error) throw error;

      toast({
        title: "Membre ajouté",
        description: `${displayName} a été assigné au projet.`,
      });
    } catch (error) {
      console.error('Error assigning employee:', error);
      setAssignedEmployees((prev) => prev.filter((e) => e.id !== employee.id));
      toast({
        title: "Erreur",
        description: `Impossible d'assigner ${displayName} au projet.`,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveEmployee = async (employeeId: string) => {
    if (!projectId) return;
    const employee = assignedEmployees.find((emp) => emp.id === employeeId);
    const displayName =
      employee?.firstName && employee?.lastName
        ? `${employee.firstName} ${employee.lastName}`
        : employee?.username || "L'employé";

    // Mise à jour optimiste + suppression immédiate en base
    setAssignedEmployees((prev) => prev.filter((emp) => emp.id !== employeeId));
    setIsSaving(true);

    try {
      const { error } = await supabase
        .from('project_assignments')
        .delete()
        .eq('project_id', projectId)
        .eq('employee_id', employeeId);

      if (error) throw error;

      toast({
        title: "Membre retiré",
        description: `${displayName} a été retiré du projet.`,
      });
    } catch (error) {
      console.error('Error removing employee:', error);
      if (employee) {
        setAssignedEmployees((prev) => [...prev, employee]);
      }
      toast({
        title: "Erreur",
        description: `Impossible de retirer ${displayName} du projet.`,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenEditProject = () => {
    if (!project) return;
    setEditForm({
      name: project.name,
      description: project.description,
      deadline: project.deadline,
      priority: project.priority,
      location: project.location || "",
      client_name: project.client_name || "",
      client_ice: project.client_ice || "",
      po_number: project.po_number || "",
      client_contact_name: project.client_contact_name || "",
      client_contact_phone: project.client_contact_phone || "",
      client_contact_email: project.client_contact_email || "",
    });
    setShowEditProject(true);
  };

  const handleSaveProjectInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !project) return;

    if (!editForm.name.trim() || !editForm.description.trim() || !editForm.deadline) {
      toast({
        title: "Champs obligatoires",
        description: "Le nom, la description et l'échéance sont obligatoires.",
        variant: "destructive",
      });
      return;
    }

    // Vérifier qu'aucune tâche existante n'a une échéance postérieure à la nouvelle échéance du projet
    const latestTaskDeadline = projectTasks
      .map((t) => t.deadline)
      .filter(Boolean)
      .sort()
      .pop();

    if (latestTaskDeadline && editForm.deadline < latestTaskDeadline) {
      toast({
        title: "Échéance incompatible",
        description: `Une tâche de ce projet a une échéance au ${new Date(latestTaskDeadline).toLocaleDateString('fr-FR')}. L'échéance du projet ne peut pas être antérieure.`,
        variant: "destructive",
      });
      return;
    }

    if (!isValidIce(editForm.client_ice)) {
      toast({ title: "ICE client invalide", description: ICE_ERROR_MESSAGE, variant: "destructive" });
      return;
    }

    setIsSaving(true);
    const success = await updateProject(projectId, {
      name: editForm.name.trim(),
      description: editForm.description.trim(),
      deadline: editForm.deadline,
      priority: editForm.priority,
      location: editForm.location.trim(),
      client_name: editForm.client_name.trim() || null,
      client_ice: normalizeIce(editForm.client_ice),
      po_number: editForm.po_number.trim() || null,
      client_contact_name: editForm.client_contact_name.trim() || null,
      client_contact_phone: editForm.client_contact_phone.trim() || null,
      client_contact_email: editForm.client_contact_email.trim() || null,
    });
    setIsSaving(false);

    if (success) {
      setShowEditProject(false);
      toast({
        title: "Projet mis à jour",
        description: "Les informations clés du projet ont été enregistrées.",
      });
    }
  };

  const handleCreateTask = async (taskData: NewTaskInput) => {
    if (!projectId) return;

    const rawDeadline = taskData.deadline ? String(taskData.deadline).trim() : null;
    if (rawDeadline && project?.deadline && rawDeadline > project.deadline) {
      toast({
        title: "Échéance invalide",
        description: `L'échéance de la tâche ne peut pas dépasser celle du projet (${new Date(project.deadline).toLocaleDateString('fr-FR')}).`,
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);

    try {
      const { data: created, error } = await supabase
        .from('project_tasks')
        .insert({
          project_id: projectId,
          title: String(taskData.title || '').trim(),
          description: taskData.description ? String(taskData.description).trim() : null,
          assignee_id: taskData.assignee?.id || null,
          assigned_by: user?.id || null,
          status: "En cours",
          priority: taskData.priority ? String(taskData.priority) : "moyenne",
          deadline: rawDeadline,
        })
        .select()
        .single();

      if (error || !created) throw error ?? new Error('Création échouée');

      setProjectTasks((prev) => [
        ...prev,
        {
          ...created,
          assignee: taskData.assignee || null,
        },
      ]);
      setShowCreateTask(false);

      toast({
        title: "Tâche créée",
        description: `La tâche « ${created.title} » a été enregistrée automatiquement.`,
      });
    } catch (error) {
      console.error('Error creating task:', error);
      toast({
        title: "Erreur",
        description: "Impossible de créer la tâche.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenEditTask = (task: ProjectTaskRow) => {
    setEditingTask(task);
    setTaskEditForm({
      title: task.title || "",
      description: task.description || "",
      assigneeId: task.assignee_id || "",
      status: task.status || "En cours",
      priority: task.priority || "moyenne",
      deadline: task.deadline || "",
    });
  };

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;

    const trimmedTitle = taskEditForm.title.trim();
    if (!trimmedTitle) {
      toast({
        title: "Champ obligatoire",
        description: "Le titre de la tâche est obligatoire.",
        variant: "destructive",
      });
      return;
    }

    const rawDeadline = taskEditForm.deadline ? taskEditForm.deadline.trim() : null;
    if (rawDeadline && project?.deadline && rawDeadline > project.deadline) {
      toast({
        title: "Échéance invalide",
        description: `L'échéance de la tâche ne peut pas dépasser celle du projet (${new Date(project.deadline).toLocaleDateString('fr-FR')}).`,
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const assigneeId = taskEditForm.assigneeId || null;
      const { data: updated, error } = await supabase
        .from('project_tasks')
        .update({
          title: trimmedTitle,
          description: taskEditForm.description.trim() || null,
          assignee_id: assigneeId,
          status: taskEditForm.status,
          priority: taskEditForm.priority,
          deadline: rawDeadline,
        })
        .eq('id', editingTask.id)
        .select()
        .single();

      if (error || !updated) throw error ?? new Error('Mise à jour échouée');

      const updatedAssignee = assigneeId ? users.find((u) => u.id === assigneeId) || null : null;
      setProjectTasks((prev) =>
        prev.map((t) =>
          t.id === editingTask.id
            ? { ...t, ...updated, assignee: updatedAssignee }
            : t
        )
      );

      setEditingTask(null);
      toast({
        title: "Tâche mise à jour",
        description: `La tâche « ${updated.title} » a été enregistrée.`,
      });
    } catch (error) {
      console.error('Error updating task:', error);
      toast({
        title: "Erreur",
        description: errorMessage(error, "Impossible de mettre à jour la tâche."),
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTaskDeleted = (taskId: string) => {
    setProjectTasks(prev => prev.filter(task => task.id !== taskId));
  };

  const handleTaskClosed = (taskId: string) => {
    setProjectTasks(prev => 
      prev.map(task => 
        task.id === taskId 
          ? { ...task, closed_by_admin: true, updated_at: new Date().toISOString() }
          : task
      )
    );
  };

  const handleTaskReopened = (taskId: string) => {
    setProjectTasks(prev =>
      prev.map(task =>
        task.id === taskId
          ? { ...task, closed_by_admin: false, updated_at: new Date().toISOString() }
          : task
      )
    );
  };

  const handleGoBack = () => {
    if (fromParam === 'reports') {
      navigate('/?tab=reports');
      return;
    }
    if (fromParam === 'extensions') {
      navigate('/?tab=extensions');
      return;
    }
    navigate('/?tab=projects');
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Terminé":
        return "border border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      case "En cours":
        return "border border-[#ECC6BC] bg-[#FBF1EE] text-[#B43622]";
      case "Rapport soumis":
        return "border border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      default:
        return "border border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "haute":
        return "border border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      case "moyenne":
        return "border border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      case "basse":
        return "border border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      default:
        return "border border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  if (projectsLoading || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F4EF]">
        <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#6E6963]">
          Chargement du projet…
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F6F4EF]">
        <div className="font-display text-lg font-semibold text-[#181715]">Projet introuvable</div>
        <Button
          variant="outline"
          onClick={() => navigate('/')}
          className="rounded-[5px] border-[#D6D1C7] bg-white text-[#181715]"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Retour aux projets
        </Button>
      </div>
    );
  }

  const completedTasks = projectTasks.filter(task => task.status === "Terminé").length;
  const progress = projectTasks.length > 0 ? (completedTasks / projectTasks.length) * 100 : 0;

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#181715]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#E3DFD7] bg-[#F6F4EF]/95">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="flex h-16 items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={handleGoBack}
                className="h-8 rounded-[5px] border-[#DDD8CE] bg-white px-3 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
              >
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                {fromParam === 'reports'
                  ? 'Retour aux rapports'
                  : fromParam === 'extensions'
                  ? 'Retour aux prolongations'
                  : 'Retour'}
              </Button>
              <div className="min-w-0 border-l border-[#DDD8CE] pl-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8E8982]">
                  Dossier projet
                </p>
                <h1 className="truncate font-display text-lg font-semibold text-[#181715]">
                  {project.name}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-[#181715]">
                  {users.find(u => u.id === project.created_by)?.firstName && users.find(u => u.id === project.created_by)?.lastName
                    ? `${users.find(u => u.id === project.created_by)?.firstName} ${users.find(u => u.id === project.created_by)?.lastName}`
                    : users.find(u => u.id === project.created_by)?.username || 'Administrateur'}
                </p>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#8E8982]">
                  Responsable
                </p>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors ${
                  isSaving
                    ? "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]"
                    : "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]"
                }`}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Enregistrement…</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Synchronisé</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1360px] px-4 py-8 sm:px-8">
        {!canManage && (
          <div className="mb-6 flex items-center gap-3 rounded-[6px] border border-[#DDD8CE] bg-[#EFECE6] px-4 py-3 text-xs text-[#44403B]">
            <Eye className="h-4 w-4 shrink-0 text-[#C84B31]" />
            <span>
              <strong>Mode consultation uniquement</strong> — Ce projet est piloté par{" "}
              <strong>{ownerDisplayName}</strong>. Seul son responsable ou un super-administrateur peut le modifier, gérer l’équipe ou clôturer ses tâches.
            </span>
          </div>
        )}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="inline-flex h-10 rounded-[5px] border border-[#DDD8CE] bg-[#EFECE6] p-1">
            <TabsTrigger value="overview" className="rounded-[4px] text-xs font-medium data-[state=active]:text-[#181715]">
              Vue d’ensemble
            </TabsTrigger>
            <TabsTrigger value="team" className="rounded-[4px] text-xs font-medium data-[state=active]:text-[#181715]">
              Équipe ({assignedEmployees.length})
            </TabsTrigger>
            <TabsTrigger value="tasks" className="rounded-[4px] text-xs font-medium data-[state=active]:text-[#181715]">
              Tâches ({projectTasks.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-5">
            <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
              <CardHeader className="border-b border-[#EFECE6] pb-3">
                <CardTitle className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6963]">
                  Description
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-sm leading-relaxed text-[#44403B]">{project.description}</p>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
                <CardHeader className="border-b border-[#EFECE6] pb-3">
                  <CardTitle className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6963]">
                    Progression
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-5">
                  <div className="space-y-3">
                    <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#EFECE6]">
                      <div
                        className="h-full bg-[#C84B31] transition-all duration-300"
                        style={{ width: `${Math.round(progress)}%` }}
                      />
                    </div>
                    <div className="flex justify-between font-mono-num text-xs text-[#6E6963]">
                      <span>{completedTasks} / {projectTasks.length} tâches terminées</span>
                      <span className="font-semibold text-[#181715]">{Math.round(progress)}%</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
                <CardHeader className="flex flex-row items-center justify-between border-b border-[#EFECE6] pb-3">
                  <CardTitle className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6963]">
                    Informations clés
                  </CardTitle>
                  {canManage && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleOpenEditProject}
                      className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2.5 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
                    >
                      <Pencil className="mr-1.5 h-3 w-3 text-[#C84B31]" />
                      Modifier
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-3 pt-4 text-sm text-[#44403B]">
                  <div className="flex items-center justify-between">
                    <span>Priorité</span>
                    <Badge className={`rounded-[4px] text-xs font-medium hover:bg-transparent ${getPriorityColor(project.priority)}`}>
                      {project.priority}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center text-[#6E6963]">
                      <Calendar className="mr-2 h-4 w-4 text-[#8E8982]" />
                      Échéance
                    </span>
                    <span className="font-mono-num font-medium text-[#181715]">
                      {new Date(project.deadline).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  {project.location && (
                    <div className="flex items-center justify-between">
                      <span className="flex items-center text-[#6E6963]">
                        <MapPin className="mr-2 h-4 w-4 text-[#8E8982]" />
                        Site
                      </span>
                      <span className="font-medium text-[#181715]">{project.location}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="flex items-center text-[#6E6963]">
                      <Users className="mr-2 h-4 w-4 text-[#8E8982]" />
                      Équipe
                    </span>
                    <span className="font-mono-num font-medium text-[#181715]">
                      {assignedEmployees.length} membre(s)
                    </span>
                  </div>
                  {(project.client_name || project.po_number || project.client_ice) && (
                    <div className="space-y-2 border-t border-[#EFECE6] pt-3">
                      {project.client_name && (
                        <div className="flex items-center justify-between">
                          <span className="text-[#6E6963]">Client</span>
                          <span className="font-medium text-[#181715]">{project.client_name}</span>
                        </div>
                      )}
                      {project.po_number && (
                        <div className="flex items-center justify-between">
                          <span className="text-[#6E6963]">N° BC / Marché</span>
                          <span className="rounded-[4px] border border-[#DDD8CE] bg-[#FAF9F6] px-2 py-0.5 font-mono text-xs font-medium text-[#181715]">
                            {project.po_number}
                          </span>
                        </div>
                      )}
                      {project.client_ice && (
                        <div className="flex items-center justify-between">
                          <span className="text-[#6E6963]">ICE Client</span>
                          <span className="font-mono text-xs text-[#181715]">{project.client_ice}</span>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="team" className="space-y-6">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-[#181715]">
                  Équipe assignée ({assignedEmployees.length})
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {assignedEmployees.map((employee) => (
                  <div key={employee.id} className="flex items-center justify-between rounded-[6px] border border-[#DDD8CE] bg-white p-3.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-[5px] bg-[#181715] font-mono text-xs font-semibold text-[#F6F4EF]">
                        {employee.firstName && employee.lastName
                          ? `${employee.firstName[0]}${employee.lastName[0]}`
                          : employee.username.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-sm font-medium text-[#181715]">
                          {employee.firstName && employee.lastName
                            ? `${employee.firstName} ${employee.lastName}`
                            : employee.username}
                        </div>
                        <div className="font-mono text-[11px] text-[#C84B31]">
                          {employee.specialty || 'Collaborateur'}
                        </div>
                      </div>
                    </div>
                    {canManage && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRemoveEmployee(employee.id)}
                        className="rounded-[5px] border-[#E8B4A8] text-[#B43622] hover:bg-[#FCECE9]"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}

                {assignedEmployees.length === 0 && (
                  <div className="col-span-2 rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-8 text-center text-sm text-[#6E6963]">
                    Aucun employé assigné à ce projet.
                  </div>
                )}
              </div>
            </div>

            {/* Sélecteur par spécialité + disponibilité au survol (uniquement pour le responsable ou root) */}
            {canManage && (
              <div className="rounded-[6px] border border-[#DDD8CE] bg-white p-5">
                <div className="mb-4 border-b border-[#EFECE6] pb-3">
                  <h4 className="font-display text-base font-semibold text-[#181715]">
                    Ajouter ou retirer des membres par spécialité
                  </h4>
                  <p className="mt-0.5 text-xs text-[#6E6963]">
                    Survolez un collaborateur pour consulter ses projets en cours, ses tâches actives et sa disponibilité.
                  </p>
                </div>
                <EmployeeSpecialtyPicker
                  employees={users.filter((u) => u.role === 'employee')}
                  selectedIds={assignedEmployees.map((e) => e.id)}
                  excludeProjectId={projectId}
                  onToggleEmployee={(employee) => {
                    const alreadyAssigned = assignedEmployees.some((e) => e.id === employee.id);
                    if (alreadyAssigned) {
                      handleRemoveEmployee(employee.id);
                    } else {
                      handleAssignEmployee(employee);
                    }
                  }}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="tasks" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#181715]">Tâches du projet</h3>
              {canManage && (
                <Button
                  onClick={() => setShowCreateTask(true)}
                  className="rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  Nouvelle tâche
                </Button>
              )}
            </div>

            <div className="space-y-3">
              {projectTasks.map((task) => {
                const pendingExt = pendingExtensionsByTask[task.id];
                return (
                <Card
                  key={task.id}
                  id={`task-card-${task.id}`}
                  className={`rounded-[6px] border shadow-none transition-colors ${
                    highlightedTaskId === task.id
                      ? 'border-[#C84B31] bg-white ring-1 ring-[#C84B31]'
                      : pendingExt
                      ? 'border-[#EAD4B0] border-l-4 border-l-[#B87314] bg-[#FFFCF7]'
                      : 'border-[#DDD8CE] bg-white hover:border-[#BDB6AA]'
                  }`}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-sm font-semibold text-[#181715]">{task.title}</h4>
                          <Badge className={`rounded-[4px] text-[11px] hover:bg-transparent ${getStatusColor(task.status)}`}>
                            {task.status}
                          </Badge>
                          <Badge className={`rounded-[4px] text-[11px] hover:bg-transparent ${getPriorityColor(task.priority)}`}>
                            {task.priority}
                          </Badge>
                          {pendingExt && (
                            <button
                              type="button"
                              onClick={() => navigate('/?tab=extensions')}
                              className="inline-flex items-center gap-1 rounded-[4px] border border-[#EAD4B0] bg-[#FDF4E7] px-2 py-0.5 text-[11px] font-medium text-[#9A5B13] transition-colors hover:bg-[#F7E5C4]"
                              title="Voir la demande de prolongation"
                            >
                              <Clock className="h-3 w-3" />
                              Prolongation en attente
                              {pendingExt.requested_extension ? ` (+${pendingExt.requested_extension})` : ''}
                            </button>
                          )}
                          {task.closed_by_admin && (
                            <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#EFECE6] text-[11px] text-[#57534E] hover:bg-[#EFECE6]">
                              Clôturée
                            </Badge>
                          )}
                        </div>
                        {task.description && (
                          <p className="mb-2.5 text-sm text-[#6E6963]">{task.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-4 text-xs text-[#6E6963]">
                          <span className="flex items-center">
                            <User className="mr-1 h-3.5 w-3.5 text-[#8E8982]" />
                            {task.assignee?.firstName && task.assignee?.lastName
                              ? `${task.assignee.firstName} ${task.assignee.lastName}`
                              : task.assignee?.username || 'Non assigné'}
                          </span>
                          <span className="flex items-center font-mono-num">
                            <Calendar className="mr-1 h-3.5 w-3.5 text-[#8E8982]" />
                            {task.deadline ? new Date(task.deadline).toLocaleDateString('fr-FR') : 'Sans échéance'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {canManage && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEditTask(task)}
                            className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
                            title="Modifier la tâche"
                          >
                            <Pencil className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                            Modifier
                          </Button>
                        )}
                        <ProjectTaskActions
                          task={task}
                          taskReport={reportsByTaskId.get(task.id)}
                          canManage={canManage}
                          onReviewReport={reviewTaskReport}
                          onRecordSignature={recordClientSignature}
                          onTaskDeleted={handleTaskDeleted}
                          onTaskClosed={handleTaskClosed}
                          onTaskReopened={handleTaskReopened}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
                );
              })}

              {projectTasks.length === 0 && (
                <div className="rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-10 text-center text-sm text-[#6E6963]">
                  Aucune tâche créée pour ce projet.
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>

        <Dialog open={showCreateTask} onOpenChange={setShowCreateTask}>
          <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
            <DialogHeader className="border-b border-[#EFECE6] pb-3">
              <DialogTitle className="font-display text-lg text-[#181715]">
                Créer une nouvelle tâche
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6E6963]">
                Définissez les consignes, l’assignataire et l’échéance de la mission.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.target as HTMLFormElement);
                const assigneeId = formData.get('assignee') as string;
                const assignee = assignedEmployees.find((emp) => emp.id === assigneeId) || null;
                handleCreateTask({
                  title: formData.get('title'),
                  description: formData.get('description'),
                  assignee,
                  priority: formData.get('priority'),
                  deadline: formData.get('deadline'),
                });
              }}
              className="space-y-4 pt-1"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Titre *
                </label>
                <input
                  name="title"
                  required
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Description
                </label>
                <textarea
                  name="description"
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  rows={3}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Assigné à
                </label>
                <select
                  name="assignee"
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                >
                  <option value="">Non assigné</option>
                  {assignedEmployees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.firstName && employee.lastName
                        ? `${employee.firstName} ${employee.lastName}`
                        : employee.username}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Priorité
                  </label>
                  <select
                    name="priority"
                    defaultValue="moyenne"
                    className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  >
                    <option value="basse">Basse</option>
                    <option value="moyenne">Moyenne</option>
                    <option value="haute">Haute</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Échéance
                  </label>
                  <input
                    name="deadline"
                    type="date"
                    max={project.deadline}
                    className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  />
                </div>
              </div>
              <p className="font-mono text-[11px] text-[#6E6963]">
                Échéance max : {new Date(project.deadline).toLocaleDateString('fr-FR')} (échéance du projet)
              </p>
              <div className="flex justify-end gap-2 border-t border-[#EFECE6] pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateTask(false)}
                  className="rounded-[5px] border-[#D6D1C7]"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  {isSaving ? "Création…" : "Créer la tâche"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={!!editingTask} onOpenChange={(o) => !o && setEditingTask(null)}>
          <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
            <DialogHeader className="border-b border-[#EFECE6] pb-3">
              <DialogTitle className="font-display text-lg text-[#181715]">
                Modifier la tâche
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6E6963]">
                Ajustez le statut, la priorité, l’assignation ou l’échéance.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleUpdateTask} className="space-y-4 pt-1">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Titre *
                </label>
                <input
                  value={taskEditForm.title}
                  onChange={(e) => setTaskEditForm((prev) => ({ ...prev, title: e.target.value }))}
                  required
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Description
                </label>
                <textarea
                  value={taskEditForm.description}
                  onChange={(e) => setTaskEditForm((prev) => ({ ...prev, description: e.target.value }))}
                  rows={3}
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Assigné à
                </label>
                <select
                  value={taskEditForm.assigneeId}
                  onChange={(e) => setTaskEditForm((prev) => ({ ...prev, assigneeId: e.target.value }))}
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                >
                  <option value="">Non assigné</option>
                  {assignedEmployees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.firstName && employee.lastName
                        ? `${employee.firstName} ${employee.lastName}`
                        : employee.username}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Statut
                  </label>
                  <select
                    value={taskEditForm.status}
                    onChange={(e) => setTaskEditForm((prev) => ({ ...prev, status: e.target.value }))}
                    className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  >
                    <option value="À faire">À faire</option>
                    <option value="En cours">En cours</option>
                    <option value="Terminé">Terminé</option>
                    <option value="En retard">En retard</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Priorité
                  </label>
                  <select
                    value={taskEditForm.priority}
                    onChange={(e) => setTaskEditForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  >
                    <option value="basse">Basse</option>
                    <option value="moyenne">Moyenne</option>
                    <option value="haute">Haute</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Échéance
                </label>
                <input
                  type="date"
                  max={project.deadline}
                  value={taskEditForm.deadline}
                  onChange={(e) => setTaskEditForm((prev) => ({ ...prev, deadline: e.target.value }))}
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
                <p className="mt-1 font-mono text-[11px] text-[#6E6963]">
                  Max : {new Date(project.deadline).toLocaleDateString('fr-FR')} (échéance du projet)
                </p>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#EFECE6] pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingTask(null)}
                  className="rounded-[5px] border-[#D6D1C7]"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  {isSaving ? "Mise à jour…" : "Enregistrer"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={showEditProject} onOpenChange={setShowEditProject}>
          <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-lg">
            <DialogHeader className="border-b border-[#EFECE6] pb-3">
              <DialogTitle className="font-display text-lg text-[#181715]">
                Modifier les informations du projet
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6E6963]">
                Mettez à jour le nom, la description, l’échéance ou la localisation.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSaveProjectInfo} className="space-y-4 pt-1">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Nom du projet *
                </label>
                <input
                  value={editForm.name}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Description *
                </label>
                <textarea
                  value={editForm.description}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))}
                  required
                  rows={3}
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Échéance *
                  </label>
                  <input
                    type="date"
                    value={editForm.deadline}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, deadline: e.target.value }))}
                    required
                    className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Priorité
                  </label>
                  <select
                    value={editForm.priority}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                  >
                    <option value="basse">Basse</option>
                    <option value="moyenne">Moyenne</option>
                    <option value="haute">Haute</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Site / Localisation
                </label>
                <input
                  value={editForm.location}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="Ex. Casablanca — Technopark"
                  className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#44403B]">
                    Client
                  </label>
                  <input
                    value={editForm.client_name}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, client_name: e.target.value }))}
                    placeholder="Groupe Atlas SA"
                    className="w-full rounded-[4px] border border-[#D6D1C7] bg-white px-2.5 py-1.5 text-xs text-[#181715]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#44403B]">
                    N° BC / Marché
                  </label>
                  <input
                    value={editForm.po_number}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, po_number: e.target.value }))}
                    placeholder="BC-2026-1048"
                    className="w-full rounded-[4px] border border-[#D6D1C7] bg-white px-2.5 py-1.5 font-mono text-xs text-[#181715]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#44403B]">
                    ICE Client
                  </label>
                  <input
                    value={editForm.client_ice}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, client_ice: e.target.value }))}
                    placeholder="0015…"
                    className="w-full rounded-[4px] border border-[#D6D1C7] bg-white px-2.5 py-1.5 font-mono text-xs text-[#181715]"
                  />
                </div>
                <div className="sm:col-span-3 border-t border-[#E8E4DC] pt-2.5">
                  <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Contact officiel de réception client (WhatsApp &amp; Email)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#44403B]">
                        Référent client
                      </label>
                      <input
                        value={editForm.client_contact_name}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, client_contact_name: e.target.value }))}
                        placeholder="Rachid El Fassi"
                        className="w-full rounded-[4px] border border-[#D6D1C7] bg-white px-2.5 py-1.5 text-xs text-[#181715]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#44403B]">
                        WhatsApp officiel
                      </label>
                      <input
                        value={editForm.client_contact_phone}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, client_contact_phone: e.target.value }))}
                        placeholder="+212 6 00 00 00 00"
                        className="w-full rounded-[4px] border border-[#D6D1C7] bg-white px-2.5 py-1.5 font-mono text-xs text-[#181715]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#44403B]">
                        Email officiel
                      </label>
                      <input
                        type="email"
                        value={editForm.client_contact_email}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, client_contact_email: e.target.value }))}
                        placeholder="reception@client.ma"
                        className="w-full rounded-[4px] border border-[#D6D1C7] bg-white px-2.5 py-1.5 text-xs text-[#181715]"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#EFECE6] pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowEditProject(false)}
                  className="rounded-[5px] border-[#D6D1C7]"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  {isSaving ? "Mise à jour…" : "Enregistrer les modifications"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

export default ProjectDetails;
