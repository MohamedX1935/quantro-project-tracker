import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Calendar, MapPin, User, Clock, FolderOpen, Flag } from "lucide-react";
import type { EmployeeTask } from "@/hooks/useEmployeeTasks";

interface TaskDetailsDialogProps {
  task: EmployeeTask | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TaskDetailsDialog = ({ task, open, onOpenChange }: TaskDetailsDialogProps) => {
  if (!task) return null;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Terminé":
        return "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      case "En cours":
        return "border-[#ECC6BC] bg-[#FBF1EE] text-[#B43622]";
      case "À faire":
        return "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      case "En retard":
        return "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      default:
        return "border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  const getPriorityBadge = (priority?: string) => {
    switch ((priority || "").toLowerCase()) {
      case "haute":
        return { label: "Priorité haute", cls: "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]" };
      case "moyenne":
        return { label: "Priorité moyenne", cls: "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]" };
      case "basse":
        return { label: "Priorité basse", cls: "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]" };
      default:
        return {
          label: priority ? `Priorité ${priority}` : "Priorité standard",
          cls: "border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]",
        };
    }
  };

  const priorityMeta = getPriorityBadge(task.priority);

  const deadlineDate = task.deadline ? new Date(task.deadline) : null;
  const daysDelta = deadlineDate
    ? Math.ceil((deadlineDate.getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000)
    : null;

  const projectName = task.project?.name || "Projet non défini";
  const projectLocation = task.project?.location ?? null;
  // Avant, les champs lus (assignedBy, createdAt) n'existaient pas : le nom du responsable
  // et la date de création ne s'affichaient jamais.
  const assignedBy = task.assigned_by_user
    ? [task.assigned_by_user.first_name, task.assigned_by_user.last_name].filter(Boolean).join(" ") ||
      task.assigned_by_user.username
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-2xl">
        <DialogHeader className="border-b border-[#EFECE6] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={`rounded-[4px] border text-[11px] hover:bg-transparent ${getStatusBadge(task.status)}`}>
              {task.status}
            </Badge>
            <Badge className={`rounded-[4px] border text-[11px] hover:bg-transparent ${priorityMeta.cls}`}>
              <Flag className="mr-1 h-3 w-3" />
              {priorityMeta.label}
            </Badge>
            {task.closed_by_admin && (
              <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#EFECE6] text-[11px] text-[#57534E] hover:bg-[#EFECE6]">
                Clôturée par la direction
              </Badge>
            )}
          </div>
          <DialogTitle className="pt-1 font-display text-xl text-[#181715]">
            {task.title}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6963]">
            Fiche opérationnelle de la mission
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Métadonnées réelles */}
          <div className="grid grid-cols-1 gap-3 rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-4 sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <FolderOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#C84B31]" />
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                  Projet
                </p>
                <p className="text-sm font-medium text-[#181715]">{projectName}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-[#8E8982]" />
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                  Assignée par
                </p>
                <p className="text-sm font-medium text-[#181715]">
                  {assignedBy || "Responsable projet"}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#8E8982]" />
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                  Échéance
                </p>
                <p className="font-mono-num text-sm font-medium text-[#181715]">
                  {deadlineDate
                    ? deadlineDate.toLocaleDateString("fr-FR")
                    : "Non définie"}
                  {daysDelta !== null && task.status !== "Terminé" && (
                    <span
                      className={`ml-2 text-xs font-normal ${
                        daysDelta < 0
                          ? "text-[#B43622]"
                          : daysDelta <= 2
                          ? "text-[#9A5B13]"
                          : "text-[#1E5641]"
                      }`}
                    >
                      {daysDelta < 0
                        ? `(${Math.abs(daysDelta)} j de retard)`
                        : daysDelta === 0
                        ? "(aujourd'hui)"
                        : `(dans ${daysDelta} j)`}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              {projectLocation ? (
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C84B31]" />
              ) : (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#8E8982]" />
              )}
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                  {projectLocation ? "Site / Localisation" : "Créée le"}
                </p>
                <p className="text-sm font-medium text-[#181715]">
                  {projectLocation ||
                    (task.created_at
                      ? new Date(task.created_at).toLocaleDateString("fr-FR")
                      : "—")}
                </p>
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="rounded-[6px] border border-[#DDD8CE] bg-white p-4">
            <h4 className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
              Consignes & périmètre
            </h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#2D2A26]">
              {task.description?.trim()
                ? task.description
                : "Aucune description détaillée renseignée pour cette tâche."}
            </p>
          </div>

          {/* Rappel workflow */}
          {task.status !== "Terminé" && !task.closed_by_admin && (
            <div className="rounded-[5px] border border-[#E3DFD7] bg-[#F6F4EF] px-4 py-3 text-xs text-[#44403B]">
              Une fois l’intervention achevée, cliquez sur <strong>Terminer</strong> pour compléter le rapport de fin de tâche (temps passé, synthèse, points de contrôle et justificatifs photo).
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TaskDetailsDialog;
