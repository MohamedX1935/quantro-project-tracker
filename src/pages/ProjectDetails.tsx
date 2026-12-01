import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, MapPin, Users, CheckSquare, Clock, User, Plus, X, ArrowLeft, Save, LogOut } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/contexts/ProjectContext";
import { supabase } from "@/integrations/supabase/client";
import ProjectTaskActions from "@/components/ProjectTaskActions";
import { EmployeeSpecialtyPicker } from "@/components/EmployeeSpecialtyPicker";

const ProjectDetails = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [assignedEmployees, setAssignedEmployees] = useState<any[]>([]);
  const [projectTasks, setProjectTasks] = useState<any[]>([]);
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const tabFromUrl = searchParams.get('tab');
  const activeTab =
    tabFromUrl && ['overview', 'team', 'tasks'].includes(tabFromUrl)
      ? tabFromUrl
      : 'overview';
  const setActiveTab = (tab: string) => {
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
  };
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const { users, user } = useAuth();
  const { projects, isLoading: projectsLoading } = useProjects();

  // Vérifier s'il y a un taskId dans l'URL
  const taskIdFromUrl = searchParams.get('taskId');

  const project = projects.find(p => p.id === projectId);

  // Filtrer les employés disponibles pour assignation
  const availableEmployees = users.filter(user => 
    user.role === 'employee' && 
    !assignedEmployees.find(emp => emp.id === user.id)
  );

  // Charger les données du projet
  useEffect(() => {
    if (projectId) {
      loadProjectData();
    }
  }, [projectId]);

  // Gérer l'ouverture automatique de l'onglet des tâches et la mise en évidence
  useEffect(() => {
    if (taskIdFromUrl && projectTasks.length > 0) {
      const taskExists = projectTasks.find(task => task.id === taskIdFromUrl);
      if (taskExists) {
        setActiveTab("tasks");
        setHighlightedTaskId(taskIdFromUrl);
        // Retirer la mise en évidence après 3 secondes
        setTimeout(() => {
          setHighlightedTaskId(null);
        }, 3000);
      }
    }
  }, [taskIdFromUrl, projectTasks]);

  const loadProjectData = async () => {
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
  };

  const handleAssignEmployee = (employee: any) => {
    setAssignedEmployees(prev => [...prev, employee]);
    setHasUnsavedChanges(true);
    toast({
      title: "Employé assigné temporairement",
      description: `${employee.firstName && employee.lastName 
        ? `${employee.firstName} ${employee.lastName}` 
        : employee.username
      } sera assigné au projet après sauvegarde.`,
    });
  };

  const handleRemoveEmployee = (employeeId: string) => {
    const employee = assignedEmployees.find(emp => emp.id === employeeId);
    setAssignedEmployees(prev => prev.filter(emp => emp.id !== employeeId));
    setHasUnsavedChanges(true);
    toast({
      title: "Employé retiré temporairement",
      description: `${employee?.firstName && employee?.lastName 
        ? `${employee.firstName} ${employee.lastName}` 
        : employee?.username
      } sera retiré du projet après sauvegarde.`,
    });
  };

  const handleCreateTask = (taskData: any) => {
    const newTask = {
      id: `temp_${Date.now()}`,
      title: taskData.title,
      description: taskData.description,
      assignee: taskData.assignee,
      assignee_id: taskData.assignee?.id || null,
      assigned_by: user?.id, // Définir l'assignateur pour les nouvelles tâches
      status: "En cours",
      priority: taskData.priority,
      deadline: taskData.deadline,
      project_id: projectId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    setProjectTasks(prev => [...prev, newTask]);
    setShowCreateTask(false);
    setHasUnsavedChanges(true);
    toast({
      title: "Tâche créée temporairement",
      description: "La nouvelle tâche sera sauvegardée après enregistrement.",
    });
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

  const handleSaveChanges = async () => {
    if (!projectId) return;
    
    setIsSaving(true);
    try {
      // Sauvegarder les assignations d'employés
      // D'abord supprimer les anciennes assignations
      const { error: deleteAssignmentsError } = await supabase
        .from('project_assignments')
        .delete()
        .eq('project_id', projectId);

      if (deleteAssignmentsError) {
        throw deleteAssignmentsError;
      }

      // Ajouter les nouvelles assignations
      if (assignedEmployees.length > 0) {
        const assignmentsToInsert = assignedEmployees.map(emp => ({
          project_id: projectId,
          employee_id: emp.id,
          assigned_at: new Date().toISOString()
        }));

        const { error: insertAssignmentsError } = await supabase
          .from('project_assignments')
          .insert(assignmentsToInsert);

        if (insertAssignmentsError) {
          throw insertAssignmentsError;
        }
      }

      // Sauvegarder les tâches
      // D'abord supprimer les anciennes tâches
      const { error: deleteTasksError } = await supabase
        .from('project_tasks')
        .delete()
        .eq('project_id', projectId);

      if (deleteTasksError) {
        throw deleteTasksError;
      }

      // Ajouter les nouvelles tâches
      if (projectTasks.length > 0) {
        const tasksToInsert = projectTasks.map(task => ({
          project_id: projectId,
          title: task.title,
          description: task.description,
          assignee_id: task.assignee_id,
          // Préserver l'assignateur original ou utiliser l'utilisateur actuel pour les nouvelles tâches
          assigned_by: task.assigned_by || user?.id,
          status: task.status,
          priority: task.priority,
          deadline: task.deadline,
          created_at: task.created_at,
          updated_at: new Date().toISOString()
        }));

        const { error: insertTasksError } = await supabase
          .from('project_tasks')
          .insert(tasksToInsert);

        if (insertTasksError) {
          throw insertTasksError;
        }
      }

      setHasUnsavedChanges(false);
      toast({
        title: "Modifications sauvegardées",
        description: "Toutes les modifications ont été enregistrées avec succès.",
      });
      
      // Recharger les données pour s'assurer de la cohérence
      await loadProjectData();
    } catch (error) {
      console.error('Error saving changes:', error);
      toast({
        title: "Erreur de sauvegarde",
        description: "Impossible de sauvegarder les modifications.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleGoBack = () => {
    if (hasUnsavedChanges) {
      if (confirm("Vous avez des modifications non sauvegardées. Voulez-vous vraiment quitter sans sauvegarder ?")) {
        navigate('/');
      }
    } else {
      navigate('/');
    }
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
          Chargement du projet...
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
                Retour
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
              {hasUnsavedChanges && (
                <span className="hidden rounded-[4px] border border-[#EAD4B0] bg-[#FDF4E7] px-2.5 py-1 text-xs font-medium text-[#9A5B13] md:inline-block">
                  Modifications non enregistrées
                </span>
              )}
              <Button
                onClick={handleSaveChanges}
                disabled={!hasUnsavedChanges || isSaving}
                className="h-9 rounded-[5px] bg-[#181715] px-4 text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31] disabled:opacity-40"
              >
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {isSaving ? "Enregistrement..." : "Enregistrer"}
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1360px] px-4 py-8 sm:px-8">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="inline-flex h-10 rounded-[5px] border border-[#DDD8CE] bg-[#EFECE6] p-1">
            <TabsTrigger value="overview" className="rounded-[4px] text-xs font-medium data-[state=active]:bg-white data-[state=active]:text-[#181715] data-[state=active]:shadow-none">
              Vue d’ensemble
            </TabsTrigger>
            <TabsTrigger value="team" className="rounded-[4px] text-xs font-medium data-[state=active]:bg-white data-[state=active]:text-[#181715] data-[state=active]:shadow-none">
              Équipe ({assignedEmployees.length})
            </TabsTrigger>
            <TabsTrigger value="tasks" className="rounded-[4px] text-xs font-medium data-[state=active]:bg-white data-[state=active]:text-[#181715] data-[state=active]:shadow-none">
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
                <CardHeader className="border-b border-[#EFECE6] pb-3">
                  <CardTitle className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6963]">
                    Informations clés
                  </CardTitle>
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
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRemoveEmployee(employee.id)}
                      className="rounded-[5px] border-[#E8B4A8] text-[#B43622] hover:bg-[#FCECE9]"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}

                {assignedEmployees.length === 0 && (
                  <div className="col-span-2 rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-8 text-center text-sm text-[#6E6963]">
                    Aucun employé assigné à ce projet. Sélectionnez des collaborateurs ci-dessous.
                  </div>
                )}
              </div>
            </div>

            {/* Sélecteur par spécialité + disponibilité au survol */}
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
          </TabsContent>

          <TabsContent value="tasks" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#181715]">Tâches du projet</h3>
              <Button
                onClick={() => setShowCreateTask(true)}
                className="rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Nouvelle tâche
              </Button>
            </div>

            <div className="space-y-3">
              {projectTasks.map((task) => (
                <Card
                  key={task.id}
                  className={`rounded-[6px] border bg-white shadow-none transition-colors ${
                    highlightedTaskId === task.id
                      ? 'border-[#C84B31] ring-1 ring-[#C84B31]'
                      : 'border-[#DDD8CE] hover:border-[#BDB6AA]'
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

                      <ProjectTaskActions
                        task={task}
                        onTaskDeleted={handleTaskDeleted}
                        onTaskClosed={handleTaskClosed}
                      />
                    </div>
                  </CardContent>
                </Card>
              ))}

              {projectTasks.length === 0 && (
                <div className="rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-10 text-center text-sm text-[#6E6963]">
                  Aucune tâche créée pour ce projet.
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>

        {showCreateTask && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/60 p-4">
            <div className="w-full max-w-md rounded-[6px] border border-[#DDD8CE] bg-white p-6">
              <h3 className="mb-4 font-display text-lg font-semibold text-[#181715]">
                Créer une nouvelle tâche
              </h3>
              <form onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.target as HTMLFormElement);
                const assigneeId = formData.get('assignee') as string;
                const assignee = assignedEmployees.find(emp => emp.id === assigneeId) || null;
                handleCreateTask({
                  title: formData.get('title'),
                  description: formData.get('description'),
                  assignee,
                  priority: formData.get('priority'),
                  deadline: formData.get('deadline')
                });
              }}>
                <div className="space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">Titre</label>
                    <input name="title" required className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">Description</label>
                    <textarea name="description" className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]" rows={3} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">Assigné à</label>
                    <select name="assignee" className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]">
                      <option value="">Non assigné</option>
                      {assignedEmployees.map(employee => (
                        <option key={employee.id} value={employee.id}>
                          {employee.firstName && employee.lastName
                            ? `${employee.firstName} ${employee.lastName}`
                            : employee.username}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">Priorité</label>
                    <select name="priority" className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]">
                      <option value="basse">Basse</option>
                      <option value="moyenne">Moyenne</option>
                      <option value="haute">Haute</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#44403B]">Échéance</label>
                    <input name="deadline" type="date" className="w-full rounded-[5px] border border-[#D6D1C7] bg-white px-3 py-2 text-sm text-[#181715]" />
                  </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreateTask(false)} className="rounded-[5px] border-[#D6D1C7]">
                    Annuler
                  </Button>
                  <Button type="submit" className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]">
                    Créer la tâche
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default ProjectDetails;
