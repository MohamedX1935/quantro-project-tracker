import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Eye,
  Trash2,
  Lock,
  Download,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  MessageSquareWarning,
  Check,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useTaskReports, type TaskReport } from "@/hooks/useTaskReports";
import { notifyStatsChanged } from "@/hooks/useAdminStats";
import {
  DELIVERY_META,
  formatQualityLabel,
  formatTimeSpent,
  REVIEW_META,
} from "@/lib/reportFormatters";
import { exportReportToDocx, exportReportToPdf } from "@/lib/reportExporters";
import { cn } from "@/lib/utils";

interface ProjectTaskActionsProps {
  task: any;
  onTaskDeleted: (taskId: string) => void;
  onTaskClosed: (taskId: string) => void;
  onTaskReopened?: (taskId: string) => void;
}

const ProjectTaskActions = ({
  task,
  onTaskDeleted,
  onTaskClosed,
  onTaskReopened,
}: ProjectTaskActionsProps) => {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "root";

  const [isDeleting, setIsDeleting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);

  // Validation dans la modale rapport
  const [isReviewing, setIsReviewing] = useState(false);
  const [showRevisionInput, setShowRevisionInput] = useState(false);
  const [revisionComment, setRevisionComment] = useState("");

  const { reports, reviewTaskReport } = useTaskReports();

  // Toujours lire la version la plus récente du rapport depuis le hook
  const taskReport: TaskReport | undefined = reports.find(
    (report) => report.task_id === task.id
  );

  const handleDeleteTask = async () => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer cette tâche ?")) {
      return;
    }

    setIsDeleting(true);
    try {
      const { error } = await supabase
        .from("project_tasks")
        .delete()
        .eq("id", task.id);

      if (error) throw error;

      onTaskDeleted(task.id);
      notifyStatsChanged();
      toast({
        title: "Tâche supprimée",
        description: "La tâche a été supprimée avec succès.",
      });
    } catch (error) {
      console.error("Error deleting task:", error);
      toast({
        title: "Erreur",
        description: "Impossible de supprimer la tâche.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCloseTask = async () => {
    const hasUnvalidatedReport =
      taskReport && taskReport.review_status !== "valide";

    const confirmMessage = hasUnvalidatedReport
      ? "Clôturer cette tâche et valider automatiquement son rapport associé ?"
      : "Êtes-vous sûr de vouloir clôturer cette tâche ?";

    if (!window.confirm(confirmMessage)) {
      return;
    }

    setIsClosing(true);
    try {
      if (hasUnvalidatedReport && taskReport) {
        const ok = await reviewTaskReport(taskReport.id, "valide", undefined, {
          taskId: task.id,
          closeTask: true,
        });
        if (!ok) throw new Error("Validation impossible");
        onTaskClosed(task.id);
        toast({
          title: "Tâche clôturée et rapport validé",
          description: `La tâche est clôturée et le rapport ${taskReport.reference_code || ""} porte le visa direction.`,
        });
      } else {
        const { error } = await supabase
          .from("project_tasks")
          .update({
            closed_by_admin: true,
            updated_at: new Date().toISOString(),
          })
          .eq("id", task.id);

        if (error) throw error;

        onTaskClosed(task.id);
        notifyStatsChanged();
        toast({
          title: "Tâche clôturée",
          description: "La tâche a été clôturée par l'administrateur.",
        });
      }
    } catch (error) {
      console.error("Error closing task:", error);
      toast({
        title: "Erreur",
        description: "Impossible de clôturer la tâche.",
        variant: "destructive",
      });
    } finally {
      setIsClosing(false);
    }
  };

  const handleApproveFromModal = async (closeTaskToo: boolean) => {
    if (!taskReport) return;
    setIsReviewing(true);
    const ok = await reviewTaskReport(taskReport.id, "valide", undefined, {
      taskId: task.id,
      closeTask: closeTaskToo,
    });
    setIsReviewing(false);

    if (ok) {
      if (closeTaskToo && !task.closed_by_admin) {
        onTaskClosed(task.id);
      }
      toast({
        title: closeTaskToo ? "Rapport validé & tâche clôturée" : "Rapport validé",
        description: `Le rapport ${taskReport.reference_code || ""} porte désormais le visa de la direction.`,
      });
    } else {
      toast({
        title: "Erreur",
        description: "Impossible de valider ce rapport.",
        variant: "destructive",
      });
    }
  };

  const handleRequestRevisionFromModal = async () => {
    if (!taskReport) return;
    if (!revisionComment.trim()) {
      toast({
        title: "Commentaire requis",
        description: "Précisez les éléments à compléter par le collaborateur.",
        variant: "destructive",
      });
      return;
    }

    setIsReviewing(true);
    const ok = await reviewTaskReport(
      taskReport.id,
      "revision_demandee",
      revisionComment,
      { taskId: task.id }
    );
    setIsReviewing(false);

    if (ok) {
      if (task.closed_by_admin) {
        onTaskReopened?.(task.id);
      }
      setShowRevisionInput(false);
      setRevisionComment("");
      toast({
        title: "Complément demandé",
        description: "Le collaborateur a été invité à compléter et resoumettre son rapport.",
      });
    } else {
      toast({
        title: "Erreur",
        description: "Impossible d'enregistrer la demande de complément.",
        variant: "destructive",
      });
    }
  };

  const handleViewReport = () => {
    if (!taskReport) return;
    setShowRevisionInput(false);
    setRevisionComment("");
    setIsReportDialogOpen(true);
  };

  const handleDownload = async (format: "pdf" | "docx") => {
    if (!taskReport) return;
    setExporting(format);
    try {
      const fileName =
        format === "pdf"
          ? await exportReportToPdf(taskReport)
          : await exportReportToDocx(taskReport);
      toast({
        title: "Export réussi",
        description: `Fichier ${fileName} téléchargé.`,
      });
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible d'exporter le rapport.",
        variant: "destructive",
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        {task.status === "Terminé" && taskReport && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
            onClick={handleViewReport}
          >
            <Eye className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
            Rapport
            {taskReport.review_status === "en_attente" && (
              <span
                className="ml-1.5 h-2 w-2 rounded-full bg-[#C84B31]"
                title="En attente de validation"
              />
            )}
            {taskReport.review_status === "valide" && (
              <CheckCircle2
                className="ml-1.5 h-3.5 w-3.5 text-[#1E5641]"
                aria-label="Validé"
              />
            )}
          </Button>
        )}

        {task.status === "Terminé" && !task.closed_by_admin && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleCloseTask}
            disabled={isClosing}
            className="h-8 rounded-[5px] border-[#CBE1D5] bg-[#EAF3EE] px-2.5 text-xs font-medium text-[#1E5641] hover:bg-[#D7EBE0]"
          >
            <Lock className="mr-1.5 h-3.5 w-3.5" />
            {isClosing
              ? "Validation..."
              : taskReport && taskReport.review_status !== "valide"
              ? "Valider & clôturer"
              : "Clôturer"}
          </Button>
        )}

        {!task.closed_by_admin && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleDeleteTask}
            disabled={isDeleting}
            className="h-8 rounded-[5px] border-[#E8B4A8] bg-white px-2.5 text-xs font-medium text-[#8F2816] hover:bg-[#FCECE9]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <Dialog open={isReportDialogOpen} onOpenChange={setIsReportDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-3xl">
          <DialogHeader className="border-b border-[#EFECE6] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              {taskReport?.reference_code && (
                <span className="rounded-[4px] bg-[#181715] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F6F4EF]">
                  {taskReport.reference_code}
                </span>
              )}
              <DialogTitle className="font-display text-lg text-[#181715]">
                {taskReport?.task?.title || task.title}
              </DialogTitle>
            </div>
            <DialogDescription className="flex flex-wrap items-center gap-2 text-xs text-[#6E6963]">
              <span>
                Émis le{" "}
                {taskReport &&
                  new Date(taskReport.created_at).toLocaleDateString("fr-FR")}
              </span>
              {taskReport && (
                <>
                  <Badge
                    className={`rounded-[4px] border text-[10.5px] ${
                      DELIVERY_META[taskReport.delivery_status]?.badgeClass || ""
                    }`}
                  >
                    {DELIVERY_META[taskReport.delivery_status]?.shortLabel}
                  </Badge>
                  <Badge
                    className={`rounded-[4px] border text-[10.5px] ${
                      REVIEW_META[taskReport.review_status]?.badgeClass || ""
                    }`}
                  >
                    {REVIEW_META[taskReport.review_status]?.label}
                  </Badge>
                  {task.closed_by_admin && (
                    <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#EFECE6] text-[10.5px] text-[#57534E]">
                      Tâche clôturée
                    </Badge>
                  )}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {taskReport && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Temps</p>
                  <p className="mt-0.5 font-mono-num font-semibold text-[#181715]">
                    {formatTimeSpent(taskReport.time_spent)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Qualité</p>
                  <p className="mt-0.5 font-semibold text-[#181715]">
                    {formatQualityLabel(taskReport.quality_rating)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Lieu</p>
                  <p className="mt-0.5 truncate font-medium text-[#181715]">
                    {taskReport.location || "Non spécifié"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Pièces</p>
                  <p className="mt-0.5 font-mono-num font-semibold text-[#181715]">
                    {taskReport.attachments.length} fichier(s)
                  </p>
                </div>
              </div>

              <div className="rounded-[5px] border border-[#EFECE6] bg-white p-4">
                <h4 className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                  Résumé des travaux
                </h4>
                <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                  {taskReport.summary}
                </p>
              </div>

              {taskReport.checklist.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Points de contrôle qualité
                  </h4>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {taskReport.checklist.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-2 rounded-[4px] border border-[#EFECE6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs"
                      >
                        <span
                          className={cn(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px]",
                            item.checked
                              ? "bg-[#1E5641] text-white"
                              : "border border-[#BDB6AA] bg-white"
                          )}
                        >
                          {item.checked && <Check className="h-3 w-3" />}
                        </span>
                        <span className={item.checked ? "text-[#181715]" : "text-[#8E8982]"}>
                          {item.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(taskReport.difficulties || taskReport.solutions) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[5px] border border-[#EAD4B0] bg-[#FDF4E7]/50 p-3.5">
                    <h4 className="mb-1 font-mono text-[10.5px] font-semibold uppercase text-[#9A5B13]">
                      Difficultés
                    </h4>
                    <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                      {taskReport.difficulties || "Aucune"}
                    </p>
                  </div>
                  <div className="rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE]/50 p-3.5">
                    <h4 className="mb-1 font-mono text-[10.5px] font-semibold uppercase text-[#1E5641]">
                      Solutions
                    </h4>
                    <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                      {taskReport.solutions || "Aucune"}
                    </p>
                  </div>
                </div>
              )}

              {taskReport.recommendations && (
                <div className="rounded-[5px] border border-[#EFECE6] bg-[#FAF9F6] p-3.5">
                  <h4 className="mb-1 font-mono text-[10.5px] font-semibold uppercase text-[#6E6963]">
                    Recommandations
                  </h4>
                  <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                    {taskReport.recommendations}
                  </p>
                </div>
              )}

              {/* Zone Visa & Validation Direction directement depuis le projet */}
              {isAdmin && (
                <div className="rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#181715]">
                        Visa & Clôture direction
                      </p>
                      <p className="text-xs text-[#6E6963]">
                        {taskReport.review_status === "valide"
                          ? `Rapport validé${taskReport.reviewed_at ? ` le ${new Date(taskReport.reviewed_at).toLocaleDateString("fr-FR")}` : ""}${task.closed_by_admin ? " · Tâche clôturée." : " · Tâche non encore clôturée."}`
                          : "Validez ce rapport (avec clôture de la tâche) ou demandez un complément."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {taskReport.review_status !== "valide" && (
                        <>
                          {!task.closed_by_admin ? (
                            <Button
                              size="sm"
                              disabled={isReviewing}
                              onClick={() => handleApproveFromModal(true)}
                              className="h-8 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
                            >
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                              Valider & clôturer
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              disabled={isReviewing}
                              onClick={() => handleApproveFromModal(false)}
                              className="h-8 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
                            >
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                              Valider le rapport
                            </Button>
                          )}
                        </>
                      )}

                      {taskReport.review_status === "valide" && !task.closed_by_admin && (
                        <Button
                          size="sm"
                          disabled={isClosing}
                          onClick={handleCloseTask}
                          className="h-8 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
                        >
                          <Lock className="mr-1.5 h-3.5 w-3.5" />
                          Clôturer la tâche
                        </Button>
                      )}

                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isReviewing}
                        onClick={() => setShowRevisionInput((v) => !v)}
                        className="h-8 rounded-[5px] border-[#E8B4A8] bg-white text-xs text-[#8F2816] hover:bg-[#FCECE9]"
                      >
                        <MessageSquareWarning className="mr-1.5 h-3.5 w-3.5" />
                        Demander un complément
                      </Button>
                    </div>
                  </div>

                  {showRevisionInput && (
                    <div className="mt-3 space-y-2 border-t border-[#E3DFD7] pt-3">
                      <Textarea
                        value={revisionComment}
                        onChange={(e) => setRevisionComment(e.target.value)}
                        placeholder="Précisez les éléments ou preuves manquantes à compléter..."
                        rows={2}
                        className="rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowRevisionInput(false)}
                          className="h-7 rounded-[4px] text-xs"
                        >
                          Annuler
                        </Button>
                        <Button
                          size="sm"
                          disabled={isReviewing}
                          onClick={handleRequestRevisionFromModal}
                          className="h-7 rounded-[4px] bg-[#C84B31] text-xs text-white hover:bg-[#A93A23]"
                        >
                          Envoyer la demande
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#EFECE6] pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownload("docx")}
                  disabled={exporting !== null}
                  className="rounded-[5px] border-[#D6D1C7] text-xs"
                >
                  {exporting === "docx" ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Word (.docx)
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleDownload("pdf")}
                  disabled={exporting !== null}
                  className="rounded-[5px] bg-[#181715] text-xs text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  {exporting === "pdf" ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Exporter PDF
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ProjectTaskActions;
