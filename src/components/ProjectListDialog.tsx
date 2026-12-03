import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, MapPin, Flag } from "lucide-react";
import { EmployeeProject } from "@/hooks/useEmployeeStats";

interface ProjectListDialogProps {
  projects: EmployeeProject[];
  employeeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ProjectListDialog = ({
  projects,
  employeeName,
  open,
  onOpenChange,
}: ProjectListDialogProps) => {
  const getPriorityBadge = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case "haute":
        return "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      case "moyenne":
        return "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      case "basse":
        return "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      default:
        return "border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-3xl">
        <DialogHeader className="border-b border-[#EFECE6] pb-3">
          <DialogTitle className="font-display text-lg text-[#181715]">
            Projets assignés à {employeeName}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6963]">
            {projects.length} projet{projects.length > 1 ? "s" : ""} associé{projects.length > 1 ? "s" : ""} à ce collaborateur
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {projects.length > 0 ? (
            projects.map((project) => (
              <Card
                key={project.id}
                className="rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] shadow-none"
              >
                <CardHeader className="pb-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <CardTitle className="font-display text-base text-[#181715]">
                        {project.name}
                      </CardTitle>
                      <p className="mt-1 text-xs text-[#6E6963]">{project.description}</p>
                    </div>
                    <Badge
                      className={`rounded-[4px] border text-[11px] hover:bg-transparent ${getPriorityBadge(project.priority)}`}
                    >
                      <Flag className="mr-1 h-3 w-3" />
                      {project.priority}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex flex-wrap gap-4 text-xs text-[#6E6963]">
                    <div className="flex items-center font-mono-num">
                      <Calendar className="mr-1.5 h-3.5 w-3.5 text-[#8E8982]" />
                      <span>Échéance : {new Date(project.deadline).toLocaleDateString("fr-FR")}</span>
                    </div>
                    {project.location && (
                      <div className="flex items-center">
                        <MapPin className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                        <span>{project.location}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <div className="py-10 text-center text-sm text-[#6E6963]">
              Aucun projet assigné pour le moment.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ProjectListDialog;
