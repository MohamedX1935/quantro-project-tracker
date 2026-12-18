import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mail, Calendar, CheckSquare, User, FolderOpen, Timer } from "lucide-react";
import { useEmployeeStats } from "@/hooks/useEmployeeStats";
import ProjectListDialog from "./ProjectListDialog";
import type { User as AppUserType } from "@/contexts/AuthContext";
import TaskListDialog from "./TaskListDialog";

interface EmployeeDetailsDialogProps {
  employee: AppUserType | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EmployeeDetailsDialog = ({ employee, open, onOpenChange }: EmployeeDetailsDialogProps) => {
  const [showProjectsList, setShowProjectsList] = useState(false);
  const [showTasksList, setShowTasksList] = useState(false);

  // Hook toujours appelé avant tout return conditionnel (Rules of Hooks)
  const { stats, isLoading } = useEmployeeStats(open ? employee?.id : undefined);

  if (!employee) return null;

  const employeeDisplayName =
    employee.firstName && employee.lastName
      ? `${employee.firstName} ${employee.lastName}`
      : employee.username;

  const employeeInitials =
    employee.firstName && employee.lastName
      ? `${employee.firstName[0]}${employee.lastName[0]}`
      : employee.username.slice(0, 2).toUpperCase();

  const workloadLabel =
    stats.activeTasksCount === 0
      ? "Disponible"
      : stats.activeTasksCount <= 2
      ? "Faible"
      : stats.activeTasksCount <= 5
      ? "Modérée"
      : "Élevée";

  const workloadClass =
    stats.activeTasksCount === 0
      ? "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]"
      : stats.activeTasksCount <= 2
      ? "border-[#DDD8CE] bg-[#F6F4EF] text-[#181715]"
      : stats.activeTasksCount <= 5
      ? "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]"
      : "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-2xl">
        <DialogHeader className="border-b border-[#EFECE6] pb-4">
          <div className="flex items-center gap-4">
            <Avatar className="h-14 w-14 rounded-[6px]">
              <AvatarFallback className="rounded-[6px] bg-[#181715] font-mono text-base font-semibold text-[#F6F4EF]">
                {employeeInitials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <DialogTitle className="font-display text-xl text-[#181715]">
                {employeeDisplayName}
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6E6963]">
                @{employee.username}
                {employee.email ? ` · ${employee.email}` : ""}
              </DialogDescription>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {employee.specialty && (
                  <Badge className="rounded-[4px] border border-[#ECC6BC] bg-[#FBF1EE] font-mono text-[10.5px] font-medium text-[#C84B31] hover:bg-[#FBF1EE]">
                    {employee.specialty}
                  </Badge>
                )}
                <Badge
                  className={`rounded-[4px] border text-[10.5px] font-medium hover:bg-transparent ${
                    stats.isActive
                      ? "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]"
                      : "border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]"
                  }`}
                >
                  {stats.isActive ? "En mission" : "Disponible"}
                </Badge>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Statistiques */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card
              className="cursor-pointer rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] shadow-none transition-colors hover:border-[#181715]"
              onClick={() => stats.assignedProjects.length > 0 && setShowProjectsList(true)}
            >
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 pt-4">
                <CardTitle className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                  Projets assignés
                </CardTitle>
                <FolderOpen className="h-4 w-4 text-[#C84B31]" />
              </CardHeader>
              <CardContent className="pb-4">
                <div className="font-mono-num text-2xl font-semibold text-[#181715]">
                  {isLoading ? "…" : stats.assignedProjects.length}
                </div>
                <p className="mt-0.5 text-[11px] text-[#8E8982]">
                  {stats.assignedProjects.length > 0 ? "Cliquer pour détailler" : "Aucun projet"}
                </p>
              </CardContent>
            </Card>

            <Card
              className="cursor-pointer rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] shadow-none transition-colors hover:border-[#181715]"
              onClick={() => stats.completedTasks.length > 0 && setShowTasksList(true)}
            >
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 pt-4">
                <CardTitle className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                  Tâches terminées
                </CardTitle>
                <CheckSquare className="h-4 w-4 text-[#1E5641]" />
              </CardHeader>
              <CardContent className="pb-4">
                <div className="font-mono-num text-2xl font-semibold text-[#1E5641]">
                  {isLoading ? "…" : stats.completedTasks.length}
                </div>
                <p className="mt-0.5 text-[11px] text-[#8E8982]">
                  {stats.completedTasks.length > 0 ? "Cliquer pour détailler" : "Aucune terminée"}
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] shadow-none">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 pt-4">
                <CardTitle className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                  Heures déclarées
                </CardTitle>
                <Timer className="h-4 w-4 text-[#181715]" />
              </CardHeader>
              <CardContent className="pb-4">
                <div className="font-mono-num text-2xl font-semibold text-[#181715]">
                  {isLoading ? "…" : `${stats.totalHours.toFixed(1)}h`}
                </div>
                <p className="mt-0.5 text-[11px] text-[#8E8982]">Temps cumulé rapports</p>
              </CardContent>
            </Card>
          </div>

          {/* Contact & Charge */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
              <CardHeader className="border-b border-[#EFECE6] pb-2.5">
                <CardTitle className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                  Informations de contact
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 pt-3.5 text-sm text-[#44403B]">
                <div className="flex items-center gap-2.5">
                  <User className="h-4 w-4 text-[#8E8982]" />
                  <span>@{employee.username}</span>
                </div>
                {employee.email && (
                  <div className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-[#8E8982]" />
                    <span className="truncate">{employee.email}</span>
                  </div>
                )}
                <div className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-[#8E8982]" />
                  <span className="font-mono-num text-xs">
                    Inscrit le {new Date(employee.createdAt || Date.now()).toLocaleDateString("fr-FR")}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
              <CardHeader className="border-b border-[#EFECE6] pb-2.5">
                <CardTitle className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                  Charge opérationnelle
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 pt-3.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6963]">Tâches actives</span>
                  <span className="font-mono-num font-semibold text-[#181715]">
                    {isLoading ? "…" : stats.activeTasksCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6963]">Niveau de charge</span>
                  <Badge className={`rounded-[4px] border text-[11px] hover:bg-transparent ${workloadClass}`}>
                    {workloadLabel}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Aperçu des projets assignés */}
          <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
            <CardHeader className="flex flex-row items-center justify-between border-b border-[#EFECE6] pb-2.5">
              <CardTitle className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                Projets assignés ({stats.assignedProjects.length})
              </CardTitle>
              {stats.assignedProjects.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowProjectsList(true)}
                  className="h-7 rounded-[4px] border-[#D6D1C7] text-xs"
                >
                  Voir tous
                </Button>
              )}
            </CardHeader>
            <CardContent className="pt-3.5">
              {isLoading ? (
                <div className="py-4 text-center font-mono text-xs text-[#6E6963]">Chargement...</div>
              ) : stats.assignedProjects.length > 0 ? (
                <div className="space-y-2">
                  {stats.assignedProjects.slice(0, 4).map((project) => (
                    <div
                      key={project.id}
                      className="flex items-center justify-between rounded-[5px] border border-[#EFECE6] bg-[#FAF9F6] px-3 py-2"
                    >
                      <span className="truncate text-sm font-medium text-[#181715]">
                        {project.name}
                      </span>
                      <Badge className="rounded-[4px] border border-[#DDD8CE] bg-white text-[11px] text-[#44403B] hover:bg-white">
                        {project.priority}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-sm text-[#6E6963]">
                  Aucun projet assigné pour le moment.
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <ProjectListDialog
          projects={stats.assignedProjects}
          employeeName={employeeDisplayName}
          open={showProjectsList}
          onOpenChange={setShowProjectsList}
        />

        <TaskListDialog
          tasks={stats.completedTasks}
          employeeName={employeeDisplayName}
          open={showTasksList}
          onOpenChange={setShowTasksList}
        />
      </DialogContent>
    </Dialog>
  );
};

export default EmployeeDetailsDialog;
