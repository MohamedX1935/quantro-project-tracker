import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/contexts/ProjectContext";
import { supabase } from "@/integrations/supabase/client";
import { notifyStatsChanged } from "@/hooks/useAdminStats";

interface AssignEmployeeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAssigned?: () => void;
}

const AssignEmployeeDialog = ({
  open,
  onOpenChange,
  onAssigned,
}: AssignEmployeeDialogProps) => {
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);

  const { user, users } = useAuth();
  const { projects } = useProjects();

  const employees = useMemo(
    () => users.filter((u) => u.role === "employee"),
    [users]
  );

  // Un admin ne peut assigner que sur ses propres projets ; root peut assigner sur tous
  const manageableProjects = useMemo(
    () =>
      user?.role === "root"
        ? projects
        : projects.filter((p) => p.created_by === user?.id),
    [projects, user]
  );

  const handleAssignEmployee = async () => {
    if (!selectedEmployee || !selectedProject) {
      toast({
        title: "Sélection incomplète",
        description: "Veuillez sélectionner un collaborateur et un projet.",
        variant: "destructive",
      });
      return;
    }

    setIsAssigning(true);

    try {
      // Vérifier si déjà assigné pour éviter un doublon
      const { data: existing, error: checkError } = await supabase
        .from("project_assignments")
        .select("id")
        .eq("project_id", selectedProject)
        .eq("employee_id", selectedEmployee)
        .maybeSingle();

      if (checkError) throw checkError;

      const employee = employees.find((emp) => emp.id === selectedEmployee);
      const project = manageableProjects.find((proj) => proj.id === selectedProject);
      const empName =
        employee?.firstName && employee?.lastName
          ? `${employee.firstName} ${employee.lastName}`
          : employee?.username || "Le collaborateur";

      if (existing) {
        toast({
          title: "Déjà assigné",
          description: `${empName} fait déjà partie de l'équipe du projet « ${project?.name} ».`,
        });
        onOpenChange(false);
        return;
      }

      const { error: insertError } = await supabase
        .from("project_assignments")
        .insert({
          project_id: selectedProject,
          employee_id: selectedEmployee,
        });

      if (insertError) throw insertError;

      notifyStatsChanged();
      onAssigned?.();

      toast({
        title: "Collaborateur assigné",
        description: `${empName} a été ajouté au projet « ${project?.name} ».`,
      });

      setSelectedEmployee("");
      setSelectedProject("");
      onOpenChange(false);
    } catch (error) {
      console.error("Error assigning employee:", error);
      toast({
        title: "Erreur",
        description: "Impossible d'enregistrer l'assignation. Vérifiez vos droits sur ce projet.",
        variant: "destructive",
      });
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
        <DialogHeader className="border-b border-[#EFECE6] pb-3">
          <DialogTitle className="flex items-center gap-2 font-display text-lg text-[#181715]">
            <UserPlus className="h-4 w-4 text-[#C84B31]" />
            Assigner un collaborateur
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6963]">
            Ajoutez un collaborateur à l’équipe de l’un de vos projets.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Collaborateur *
            </Label>
            <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
              <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                <SelectValue placeholder="Sélectionner un collaborateur" />
              </SelectTrigger>
              <SelectContent>
                {employees.length > 0 ? (
                  employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.firstName && employee.lastName
                        ? `${employee.firstName} ${employee.lastName}`
                        : employee.username}
                      {employee.specialty ? ` — ${employee.specialty}` : ""}
                    </SelectItem>
                  ))
                ) : (
                  <SelectItem value="none" disabled>
                    Aucun collaborateur disponible
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Projet *
            </Label>
            <Select value={selectedProject} onValueChange={setSelectedProject}>
              <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                <SelectValue placeholder="Sélectionner un projet" />
              </SelectTrigger>
              <SelectContent>
                {manageableProjects.length > 0 ? (
                  manageableProjects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.name}
                    </SelectItem>
                  ))
                ) : (
                  <SelectItem value="none" disabled>
                    Aucun projet dont vous êtes responsable
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter className="border-t border-[#EFECE6] pt-4">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isAssigning}
            className="rounded-[5px] border-[#D6D1C7]"
          >
            Annuler
          </Button>
          <Button
            onClick={handleAssignEmployee}
            disabled={
              isAssigning ||
              !selectedEmployee ||
              !selectedProject ||
              employees.length === 0 ||
              manageableProjects.length === 0
            }
            className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
          >
            {isAssigning && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {isAssigning ? "Assignation..." : "Assigner au projet"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AssignEmployeeDialog;
