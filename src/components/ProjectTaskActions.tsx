import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Eye, Trash2, Lock, Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useTaskReports, type TaskReport } from "@/hooks/useTaskReports";
import {
  DELIVERY_META,
  formatQualityLabel,
  formatTimeSpent,
  REVIEW_META,
} from "@/lib/reportFormatters";
import { exportReportToDocx, exportReportToPdf } from "@/lib/reportExporters";

interface ProjectTaskActionsProps {
  task: any;
  onTaskDeleted: (taskId: string) => void;
  onTaskClosed: (taskId: string) => void;
}

const ProjectTaskActions = ({
  task,
  onTaskDeleted,
  onTaskClosed,
}: ProjectTaskActionsProps) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<TaskReport | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const { reports } = useTaskReports();

  const taskReport = reports.find((report) => report.task_id === task.id);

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
    if (!window.confirm("Êtes-vous sûr de vouloir clôturer cette tâche ?")) {
      return;
    }

    setIsClosing(true);
    try {
      const { error } = await supabase
        .from("project_tasks")
        .update({
          closed_by_admin: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", task.id);

      if (error) throw error;

      onTaskClosed(task.id);
      toast({
        title: "Tâche clôturée",
        description: "La tâche a été clôturée par l'administrateur.",
      });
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

  const handleViewReport = () => {
    if (!taskReport) return;
    setSelectedReport(taskReport);
    setIsReportDialogOpen(true);
  };

  const handleDownload = async (format: "pdf" | "docx") => {
    if (!selectedReport) return;
    setExporting(format);
    try {
      const fileName =
        format === "pdf"
          ? await exportReportToPdf(selectedReport)
          : await exportReportToDocx(selectedReport);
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
          </Button>
        )}

        {task.status === "Terminé" && !task.closed_by_admin && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleCloseTask}
            disabled={isClosing}
            className="h-8 rounded-[5px] border-[#EAD4B0] bg-[#FDF4E7] px-2.5 text-xs font-medium text-[#9A5B13] hover:bg-[#F7E5C4]"
          >
            <Lock className="mr-1.5 h-3.5 w-3.5" />
            {isClosing ? "Clôture..." : "Clôturer"}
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
              {selectedReport?.reference_code && (
                <span className="rounded-[4px] bg-[#181715] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F6F4EF]">
                  {selectedReport.reference_code}
                </span>
              )}
              <DialogTitle className="font-display text-lg text-[#181715]">
                {selectedReport?.task?.title || task.title}
              </DialogTitle>
            </div>
            <DialogDescription className="flex flex-wrap items-center gap-2 text-xs text-[#6E6963]">
              <span>
                Émis le{" "}
                {selectedReport &&
                  new Date(selectedReport.created_at).toLocaleDateString("fr-FR")}
              </span>
              {selectedReport && (
                <>
                  <Badge
                    className={`rounded-[4px] border text-[10.5px] ${
                      DELIVERY_META[selectedReport.delivery_status]?.badgeClass || ""
                    }`}
                  >
                    {DELIVERY_META[selectedReport.delivery_status]?.shortLabel}
                  </Badge>
                  <Badge
                    className={`rounded-[4px] border text-[10.5px] ${
                      REVIEW_META[selectedReport.review_status]?.badgeClass || ""
                    }`}
                  >
                    {REVIEW_META[selectedReport.review_status]?.label}
                  </Badge>
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {selectedReport && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Temps</p>
                  <p className="mt-0.5 font-mono-num font-semibold text-[#181715]">
                    {formatTimeSpent(selectedReport.time_spent)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Qualité</p>
                  <p className="mt-0.5 font-semibold text-[#181715]">
                    {formatQualityLabel(selectedReport.quality_rating)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Lieu</p>
                  <p className="mt-0.5 truncate font-medium text-[#181715]">
                    {selectedReport.location || "Non spécifié"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6E6963]">Pièces</p>
                  <p className="mt-0.5 font-mono-num font-semibold text-[#181715]">
                    {selectedReport.attachments.length} fichier(s)
                  </p>
                </div>
              </div>

              <div className="rounded-[5px] border border-[#EFECE6] bg-white p-4">
                <h4 className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                  Résumé des travaux
                </h4>
                <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                  {selectedReport.summary}
                </p>
              </div>

              {(selectedReport.difficulties || selectedReport.solutions) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[5px] border border-[#EAD4B0] bg-[#FDF4E7]/50 p-3.5">
                    <h4 className="mb-1 font-mono text-[10.5px] font-semibold uppercase text-[#9A5B13]">
                      Difficultés
                    </h4>
                    <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                      {selectedReport.difficulties || "Aucune"}
                    </p>
                  </div>
                  <div className="rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE]/50 p-3.5">
                    <h4 className="mb-1 font-mono text-[10.5px] font-semibold uppercase text-[#1E5641]">
                      Solutions
                    </h4>
                    <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                      {selectedReport.solutions || "Aucune"}
                    </p>
                  </div>
                </div>
              )}

              {selectedReport.recommendations && (
                <div className="rounded-[5px] border border-[#EFECE6] bg-[#FAF9F6] p-3.5">
                  <h4 className="mb-1 font-mono text-[10.5px] font-semibold uppercase text-[#6E6963]">
                    Recommandations
                  </h4>
                  <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                    {selectedReport.recommendations}
                  </p>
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
