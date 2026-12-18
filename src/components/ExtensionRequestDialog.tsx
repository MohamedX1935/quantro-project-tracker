import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Clock, Calendar } from "lucide-react";

export interface ExtensionRequestFormData {
  extension: string;
  reason: string;
}

interface ExtensionRequestDialogProps {
  task: { title: string; deadline?: string | null } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ExtensionRequestFormData) => void | Promise<void>;
}

const ExtensionRequestDialog = ({
  task,
  open,
  onOpenChange,
  onSubmit,
}: ExtensionRequestDialogProps) => {
  const [extension, setExtension] = useState("");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!extension || !reason.trim()) return;

    setIsSubmitting(true);
    try {
      await onSubmit({ extension, reason: reason.trim() });
      setExtension("");
      setReason("");
      onOpenChange(false);
    } catch (error) {
      console.error("Error submitting extension request:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
        <DialogHeader className="border-b border-[#EFECE6] pb-3">
          <DialogTitle className="flex items-center font-display text-lg text-[#181715]">
            <Clock className="mr-2 h-5 w-5 text-[#C84B31]" />
            Demande de prolongation
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6963]">
            Tâche : <strong className="text-[#181715]">{task?.title}</strong>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Extension demandée *
            </Label>
            <Select value={extension} onValueChange={setExtension}>
              <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                <SelectValue placeholder="Choisir la durée" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1 jour">1 jour</SelectItem>
                <SelectItem value="2 jours">2 jours</SelectItem>
                <SelectItem value="3 jours">3 jours</SelectItem>
                <SelectItem value="1 semaine">1 semaine</SelectItem>
                <SelectItem value="2 semaines">2 semaines</SelectItem>
                <SelectItem value="Autre">Autre (préciser dans la justification)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Justification *
            </Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Expliquez la contrainte rencontrée et l'impact sur le planning..."
              rows={4}
              className="rounded-[5px] border-[#D6D1C7]"
            />
          </div>

          {task?.deadline && (
            <div className="flex items-center rounded-[5px] border border-[#EAD4B0] bg-[#FDF4E7] px-3 py-2.5 text-xs text-[#9A5B13]">
              <Calendar className="mr-2 h-4 w-4 shrink-0" />
              Échéance actuelle :{" "}
              <strong className="ml-1 font-mono-num">
                {new Date(task.deadline).toLocaleDateString("fr-FR")}
              </strong>
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-[#EFECE6] pt-3">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-[5px] border-[#D6D1C7]"
          >
            Annuler
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!extension || !reason.trim() || isSubmitting}
            className="rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
          >
            {isSubmitting ? "Envoi..." : "Envoyer la demande"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ExtensionRequestDialog;
