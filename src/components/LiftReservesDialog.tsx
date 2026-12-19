import { errorMessage } from "@/lib/dbErrors";
import { reportFileProblem } from "@/lib/validators";
import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, FileText, Loader2, Upload, X } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useOrganization } from "@/contexts/OrganizationContext";
import type { LiftReservesInput, TaskReport } from "@/hooks/useTaskReports";

interface LiftReservesDialogProps {
  report: TaskReport | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmLift: (reportId: string, input: LiftReservesInput) => Promise<boolean>;
}

const LiftReservesDialog = ({
  report,
  open,
  onOpenChange,
  onConfirmLift,
}: LiftReservesDialogProps) => {
  const { organization } = useOrganization();
  const isStrictMode = organization?.reception_mode === "strict";
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNote("");
    setFile(null);
  }, [open, report?.id]);

  if (!report) return null;

  const handleSubmit = async () => {
    if (note.trim().length < 8) {
      toast({
        title: "Description requise",
        description:
          "Précisez les travaux correctifs réalisés pour lever les réserves (min. 8 caractères).",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await onConfirmLift(report.id, {
        taskId: report.task_id,
        note: note.trim(),
        file,
      });
      if (ok) {
        toast({
          title: isStrictMode
            ? "Correction soumise · en attente visa client"
            : "Réserves levées avec succès",
          description: isStrictMode
            ? `Le constat de reprise a été consigné sur ${
                report.reference_code || "ce PV"
              }. Envoyez le lien de visa de levée des réserves au client pour la clôture contradictoire.`
            : `L'avenant de levée de réserves a été rattaché au PV ${
                report.reference_code || ""
              }.`,
        });
        onOpenChange(false);
      }
    } catch (err) {
      toast({
        title: "Erreur",
        description: errorMessage(err, "Impossible d'enregistrer la levée de réserves."),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white p-0 sm:max-w-lg">
        <div className="border-b-2 border-[#1E5641] bg-[#161513] px-6 py-4 text-[#F6F4EF]">
          <DialogHeader className="pr-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8E4C0]">
                LEVÉE DE RÉSERVES · {report.reference_code || "PV"}
              </span>
              <Badge className="rounded-[4px] border border-[#EAD4B0] bg-[#FDF4E7] text-[10.5px] text-[#9A5B13]">
                Livré avec réserves
              </Badge>
            </div>
            <DialogTitle className="pt-1 font-display text-lg text-[#F6F4EF]">
              {report.task?.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#A8A29A]">
              {report.task?.project?.name}
              {report.task?.project?.client_name
                ? ` · ${report.task.project.client_name}`
                : ""}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-4 p-6">
          {report.difficulties && (
            <div className="rounded-[5px] border border-[#EAD4B0] bg-[#FDF4E7]/60 p-3.5 text-xs">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#9A5B13]">
                Réserves / aléas initialement consignés sur le PV
              </p>
              <p className="mt-1 whitespace-pre-wrap text-[#2D2A26]">
                {report.difficulties}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Compte rendu des corrections & levée des réserves *
            </Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="Décrivez les corrections effectuées, pièces remplacées et essais de conformité validés…"
              className="rounded-[5px] border-[#D6D1C7] text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Photo ou justificatif de levée (optionnel)
            </Label>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                const problem = picked ? reportFileProblem(picked) : null;
                if (problem) {
                  toast({ title: "Fichier refusé", description: problem, variant: "destructive" });
                } else if (picked) {
                  setFile(picked);
                }
                e.target.value = "";
              }}
            />
            {file ? (
              <div className="flex items-center justify-between rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE] px-3 py-2 text-xs text-[#1E5641]">
                <span className="flex items-center gap-2 truncate font-medium">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{file.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="ml-2 text-[#1E5641] hover:text-[#B43622]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => fileRef.current?.click()}
                className="h-9 w-full rounded-[5px] border-dashed border-[#D6D1C7] bg-[#FAF9F6] text-xs text-[#181715] hover:border-[#181715]"
              >
                <Upload className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                Joindre une photo après reprise ou un bon signé
              </Button>
            )}
          </div>

          <p className="font-mono text-[10px] leading-relaxed text-[#6E6963]">
            {isStrictMode
              ? "Mode strict actif : votre constat de reprise passe en « En attente visa client » jusqu'à confirmation contradictoire du client via son lien personnel. Le PV initial et son empreinte SHA-256 restent intacts."
              : "Intégrité probante : le PV initial et son empreinte SHA-256 restent intacts ; ce constat horodaté s’ajoute en avenant officiel de levée de réserves sur le PDF."}
          </p>

          <div className="flex justify-end gap-2 border-t border-[#EFECE6] pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
              className="h-9 rounded-[5px] border-[#D6D1C7] text-xs"
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || note.trim().length < 8}
              className="h-9 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
            >
              {isSubmitting ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              )}
              {isStrictMode ? "Soumettre la correction au client" : "Confirmer la levée des réserves"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default LiftReservesDialog;
