import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, CheckSquare, FileText } from "lucide-react";
import { EmployeeTask } from "@/hooks/useEmployeeStats";

interface TaskListDialogProps {
  tasks: EmployeeTask[];
  employeeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TaskListDialog = ({
  tasks,
  employeeName,
  open,
  onOpenChange,
}: TaskListDialogProps) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-3xl">
        <DialogHeader className="border-b border-[#EFECE6] pb-3">
          <DialogTitle className="font-display text-lg text-[#181715]">
            Tâches terminées par {employeeName}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6963]">
            {tasks.length} tâche{tasks.length > 1 ? "s" : ""} clôturée{tasks.length > 1 ? "s" : ""} ou terminée{tasks.length > 1 ? "s" : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {tasks.length > 0 ? (
            tasks.map((task) => (
              <Card
                key={task.id}
                className="rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] shadow-none"
              >
                <CardHeader className="pb-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <CardTitle className="font-display text-base text-[#181715]">
                        {task.title}
                      </CardTitle>
                      {task.description && (
                        <p className="mt-1 text-xs text-[#6E6963]">{task.description}</p>
                      )}
                    </div>
                    <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[11px] text-[#1E5641] hover:bg-[#EAF3EE]">
                      <CheckSquare className="mr-1 h-3 w-3" />
                      {task.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex flex-wrap gap-4 text-xs text-[#6E6963]">
                    <div className="flex items-center">
                      <FileText className="mr-1.5 h-3.5 w-3.5 text-[#8E8982]" />
                      <span className="font-medium text-[#181715]">{task.project_name}</span>
                    </div>
                    {task.deadline && (
                      <div className="flex items-center font-mono-num">
                        <Calendar className="mr-1.5 h-3.5 w-3.5 text-[#8E8982]" />
                        <span>Échéance : {new Date(task.deadline).toLocaleDateString("fr-FR")}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <div className="py-10 text-center text-sm text-[#6E6963]">
              Aucune tâche terminée pour le moment.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TaskListDialog;
