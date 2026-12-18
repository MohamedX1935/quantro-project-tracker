import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, Search, Clock, FileText, CheckCircle, Play, HardDriveDownload } from "lucide-react";
import { useEmployeeTasks, type EmployeeTask } from "@/hooks/useEmployeeTasks";
import { useExtensionRequests } from "@/hooks/useExtensionRequests";
import { useTaskReports, type CreateReportInput } from "@/hooks/useTaskReports";
import { listOfflineDraftTaskIds } from "@/lib/offlineDraftStore";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { describeDbError } from "@/lib/dbErrors";
import TaskDetailsDialog from "./TaskDetailsDialog";
import TaskReportDialog from "./TaskReportDialog";
import ExtensionRequestDialog, { type ExtensionRequestFormData } from "./ExtensionRequestDialog";
import ExtensionRequestStatus from "./ExtensionRequestStatus";
import TaskReportsViewer from "./TaskReportsViewer";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

interface EmployeeTasksProps {
  controlledTab?: "tasks" | "extensions" | "reports";
  onTabChange?: (tab: "tasks" | "extensions" | "reports") => void;
}

const EmployeeTasks = ({ controlledTab, onTabChange }: EmployeeTasksProps = {}) => {
  const [internalTab, setInternalTab] = useState<"tasks" | "extensions" | "reports">("tasks");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedTask, setSelectedTask] = useState<EmployeeTask | null>(null);
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [isExtensionDialogOpen, setIsExtensionDialogOpen] = useState(false);
  const [offlineDraftTaskIds, setOfflineDraftTaskIds] = useState<Set<string>>(new Set());
  const { user } = useAuth();
  const userId = user?.id ?? "";

  const refreshOfflineDrafts = useCallback(async () => {
    const ids = await listOfflineDraftTaskIds(userId);
    setOfflineDraftTaskIds(new Set(ids));
  }, [userId]);

  useEffect(() => {
    refreshOfflineDrafts();
  }, [refreshOfflineDrafts]);

  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (val: string) => {
    const typed = val as "tasks" | "extensions" | "reports";
    setInternalTab(typed);
    onTabChange?.(typed);
  };

  const { tasks, isLoading, updateTaskStatus, refreshTasks } = useEmployeeTasks();
  const { requests: extensionRequests, createExtensionRequest } = useExtensionRequests();
  const { createTaskReport } = useTaskReports();

  const getLatestExtension = (taskId: string) =>
    extensionRequests.find((r) => r.task_id === taskId) ?? null;

  const filteredTasks = tasks.filter((task) => {
    const matchesSearch =
      task.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      task.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      task.project?.name.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;
    if (statusFilter === "ALL") return true;
    return task.status === statusFilter;
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Terminé":
        return "border border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      case "En cours":
        return "border border-[#ECC6BC] bg-[#FBF1EE] text-[#B43622]";
      case "À faire":
        return "border border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      case "En retard":
        return "border border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      default:
        return "border border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  const getPriorityDot = (priority: string) => {
    switch (priority) {
      case "haute":
        return "bg-[#C84B31]";
      case "moyenne":
        return "bg-[#B87314]";
      case "basse":
        return "bg-[#1E5641]";
      default:
        return "bg-[#8E8982]";
    }
  };

  const handleViewDetails = (task: EmployeeTask) => {
    setSelectedTask(task);
    setIsDetailsDialogOpen(true);
  };

  const handleStatusChange = async (taskId: string, newStatus: string) => {
    try {
      if (newStatus === "Terminé") {
        const task = tasks.find((t) => t.id === taskId);
        setSelectedTask(task ?? null);
        setIsReportDialogOpen(true);
      } else {
        const queued = await updateTaskStatus(taskId, newStatus);
        toast({
          title: queued ? "Statut enregistré sur l’appareil" : "Statut mis à jour",
          description: queued
            ? `La tâche est marquée « ${newStatus} ». Pas de réseau : l’envoi se fera automatiquement au retour de la connexion.`
            : `La tâche a été marquée comme "${newStatus}".`,
        });
      }
    } catch (err) {
      toast({
        title: "Statut non mis à jour",
        description: describeDbError(err, "Impossible de mettre à jour le statut de la tâche."),
        variant: "destructive",
      });
    }
  };

  // Les erreurs remontent au formulaire : il garde le brouillon hors ligne et affiche le motif précis.
  // (Avant, l'erreur était avalée ici et le brouillon était effacé alors que rien n'était enregistré.)
  const handleCompleteTask = async (reportData: CreateReportInput) => {
    if (!selectedTask) throw new Error("Aucune tâche sélectionnée.");
    const report = await createTaskReport({
      ...reportData,
      task_id: selectedTask.id,
      task_title: selectedTask.title,
      project_name: selectedTask.project?.name,
    });
    if (!report) throw new Error("Session expirée : reconnectez-vous puis renvoyez le rapport.");

    // Le passage à « Terminé » est fait par la base dans la même transaction que le dépôt du PV
    toast({
      title: "Tâche terminée & rapport enregistré",
      description: `Rapport ${report.reference_code || ""} enregistré avec succès.`,
    });
    refreshTasks();
  };

  const handleExtensionRequest = (task: EmployeeTask) => {
    setSelectedTask(task);
    setIsExtensionDialogOpen(true);
  };

  const handleSubmitExtensionRequest = async (requestData: ExtensionRequestFormData) => {
    if (!selectedTask) return;
    try {
      const result = await createExtensionRequest({
        task_id: selectedTask.id,
        reason: requestData.reason,
        requested_extension: requestData.extension,
        task_title: selectedTask.title,
      });

      if (result === "sent") {
        toast({
          title: "Demande envoyée",
          description: "Votre demande de prolongation a été envoyée à l'administrateur.",
        });
      } else if (result === "queued") {
        toast({
          title: "Demande enregistrée sur l’appareil",
          description: "Pas de réseau : elle sera envoyée à l'administrateur automatiquement au retour de la connexion.",
        });
      }
    } catch {
      // Le message précis est affiché par useExtensionRequests
    }
  };

  if (isLoading) {
    return (
      <LoadingSkeleton label="Chargement des tâches…" />
    );
  }

  return (
    <div className="space-y-6">
      {activeTab === "tasks" && (
        <div className="space-y-3">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
              <Input
                placeholder="Filtrer par titre, description ou projet…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-10 rounded-[5px] border-[#D6D1C7] bg-white pl-10 text-sm text-[#181715] placeholder:text-[#9A948C]"
              />
            </div>
            <span className="font-mono-num text-xs text-[#6E6963]">
              {filteredTasks.length} tâche(s) affichée(s)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL", label: `Toutes (${tasks.length})` },
              { id: "À faire", label: `À faire (${tasks.filter((t) => t.status === "À faire").length})` },
              { id: "En cours", label: `En cours (${tasks.filter((t) => t.status === "En cours").length})` },
              { id: "En retard", label: `En retard (${tasks.filter((t) => t.status === "En retard").length})` },
              { id: "Terminé", label: `Terminées (${tasks.filter((t) => t.status === "Terminé").length})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`rounded-[4px] border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  statusFilter === pill.id
                    ? "border-[#181715] bg-[#181715] text-[#F6F4EF]"
                    : "border-[#DDD8CE] bg-white text-[#57534E] hover:border-[#181715] hover:text-[#181715]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        {!controlledTab && (
          <TabsList className="grid w-full grid-cols-3 rounded-[5px] border border-[#DDD8CE] bg-[#EFECE6] p-1">
            <TabsTrigger value="tasks">Mes Tâches ({filteredTasks.length})</TabsTrigger>
            <TabsTrigger value="extensions">Demandes de Prolongation</TabsTrigger>
            <TabsTrigger value="reports">Mes Rapports</TabsTrigger>
          </TabsList>
        )}

        <TabsContent value="tasks" className="mt-0 space-y-3">
          {filteredTasks.map((task) => {
            const latestExt = getLatestExtension(task.id);
            const hasPendingExt = latestExt?.status === "En attente";
            const hasApprovedExt = latestExt?.status === "Approuvée";
            const hasRejectedExt = latestExt?.status === "Rejetée";

            return (
              <Card
                key={task.id}
                className={`rounded-[6px] border shadow-none transition-colors ${
                  hasPendingExt
                    ? "border-[#EAD4B0] border-l-4 border-l-[#B87314] bg-[#FFFCF7]"
                    : "border-[#DDD8CE] bg-white hover:border-[#BDB6AA]"
                }`}
              >
                <CardContent className="p-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${getPriorityDot(task.priority)}`}
                          title={`Priorité ${task.priority}`}
                        />
                        <h3 className="font-display text-base font-semibold text-[#181715]">
                          {task.title}
                        </h3>
                        <Badge className={`rounded-[4px] text-[11px] font-medium hover:bg-transparent ${getStatusColor(task.status)}`}>
                          {task.status}
                        </Badge>
                        {hasPendingExt && (
                          <Badge className="inline-flex items-center gap-1 rounded-[4px] border border-[#EAD4B0] bg-[#FDF4E7] text-[11px] font-medium text-[#9A5B13] hover:bg-[#FDF4E7]">
                            <Clock className="h-3 w-3" />
                            Prolongation en attente
                            {latestExt?.requested_extension ? ` (+${latestExt.requested_extension})` : ""}
                          </Badge>
                        )}
                        {hasApprovedExt && task.status !== "Terminé" && (
                          <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[11px] font-medium text-[#1E5641] hover:bg-[#EAF3EE]">
                            Prolongation approuvée
                          </Badge>
                        )}
                        {hasRejectedExt && task.status !== "Terminé" && (
                          <Badge className="rounded-[4px] border border-[#E8B4A8] bg-[#FCECE9] text-[11px] font-medium text-[#8F2816] hover:bg-[#FCECE9]">
                            Prolongation refusée
                          </Badge>
                        )}
                        {task.closed_by_admin && (
                          <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#EFECE6] text-[11px] text-[#57534E] hover:bg-[#EFECE6]">
                            Clôturée par admin
                          </Badge>
                        )}
                        {offlineDraftTaskIds.has(task.id) && task.status !== "Terminé" && (
                          <Badge className="inline-flex items-center gap-1 rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[11px] font-medium text-[#1E5641] hover:bg-[#EAF3EE]">
                            <HardDriveDownload className="h-3 w-3" />
                            Brouillon hors-ligne prêt
                          </Badge>
                        )}
                      </div>
                      {task.description && (
                        <p className="mb-3 line-clamp-2 text-sm text-[#6E6963]">{task.description}</p>
                      )}
                      {hasPendingExt && latestExt && (
                        <div className="mb-3 flex items-center justify-between gap-3 rounded-[5px] border border-[#EAD4B0] bg-[#FDF4E7]/70 px-3 py-2 text-xs text-[#9A5B13]">
                          <span className="truncate">
                            <strong>Demande envoyée :</strong>{" "}
                            {latestExt.requested_extension || "Délai supplémentaire"} — en attente de validation par la direction.
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveTab("extensions")}
                            className="shrink-0 font-mono text-[11px] font-semibold underline hover:text-[#181715]"
                          >
                            Suivre
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E6963]">
                        <span className="rounded-[4px] border border-[#E3DFD7] bg-[#F6F4EF] px-2 py-0.5 font-medium text-[#181715]">
                          {task.project?.name}
                        </span>
                        {task.deadline && (
                          <span className="flex items-center font-mono-num">
                            <Calendar className="mr-1.5 h-3.5 w-3.5 text-[#8E8982]" />
                            {new Date(task.deadline).toLocaleDateString("fr-FR")}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-row flex-wrap gap-2 sm:flex-col">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleViewDetails(task)}
                        className="rounded-[5px] border-[#D6D1C7] bg-white text-[#181715] hover:bg-[#EFECE6]"
                      >
                        <FileText className="mr-1.5 h-3.5 w-3.5" />
                        Détails
                      </Button>

                      {task.status !== "Terminé" && !task.closed_by_admin && (
                        <>
                          {task.status === "À faire" && (
                            <Button
                              size="sm"
                              onClick={() => handleStatusChange(task.id, "En cours")}
                              className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                            >
                              <Play className="mr-1.5 h-3.5 w-3.5" />
                              Commencer
                            </Button>
                          )}

                          {(task.status === "En cours" || task.status === "En retard") && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => handleStatusChange(task.id, "Terminé")}
                                className="rounded-[5px] bg-[#1E5641] text-[#F6F4EF] hover:bg-[#174332]"
                              >
                                <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
                                {offlineDraftTaskIds.has(task.id) ? "Synchroniser PV" : "Terminer"}
                              </Button>
                              {hasPendingExt ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setActiveTab("extensions")}
                                  className="rounded-[5px] border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13] hover:bg-[#FDF4E7]"
                                >
                                  <Clock className="mr-1.5 h-3.5 w-3.5" />
                                  En attente
                                </Button>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleExtensionRequest(task)}
                                  className="rounded-[5px] border-[#D6D1C7] bg-white text-[#181715] hover:bg-[#EFECE6]"
                                >
                                  <Clock className="mr-1.5 h-3.5 w-3.5" />
                                  Prolongation
                                </Button>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {filteredTasks.length === 0 && (
            <div className="rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-14 text-center">
              <FileText className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
              <h3 className="font-display text-base font-semibold text-[#181715]">
                Aucune tâche trouvée
              </h3>
              <p className="mt-1 text-sm text-[#6E6963]">
                Aucune mission ne correspond à vos critères actuels.
              </p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="extensions" className="mt-0">
          <ExtensionRequestStatus />
        </TabsContent>

        <TabsContent value="reports" className="mt-0">
          <TaskReportsViewer />
        </TabsContent>
      </Tabs>

      <TaskDetailsDialog
        task={selectedTask}
        open={isDetailsDialogOpen}
        onOpenChange={setIsDetailsDialogOpen}
      />

      <TaskReportDialog
        task={selectedTask}
        open={isReportDialogOpen}
        onOpenChange={setIsReportDialogOpen}
        onComplete={handleCompleteTask}
        onOfflineSaved={refreshOfflineDrafts}
      />

      <ExtensionRequestDialog
        task={selectedTask}
        open={isExtensionDialogOpen}
        onOpenChange={setIsExtensionDialogOpen}
        onSubmit={handleSubmitExtensionRequest}
      />
    </div>
  );
};

export default EmployeeTasks;
