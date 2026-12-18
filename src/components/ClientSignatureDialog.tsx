import { errorMessage } from "@/lib/dbErrors";
import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  Loader2,
  LocateFixed,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import SignaturePad, { type SignaturePadHandle } from "@/components/SignaturePad";
import type { TaskReport, RecordClientSignatureInput } from "@/hooks/useTaskReports";
import { DELIVERY_META } from "@/lib/reportFormatters";
import { capturePunctualGps, type PunctualGpsPosition } from "@/lib/probativeUtils";
import { cn } from "@/lib/utils";

interface ClientSignatureDialogProps {
  report: TaskReport | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmSignature: (
    reportId: string,
    input: RecordClientSignatureInput
  ) => Promise<unknown>;
}

const ClientSignatureDialog = ({
  report,
  open,
  onOpenChange,
  onConfirmSignature,
}: ClientSignatureDialogProps) => {
  const sigPadRef = useRef<SignaturePadHandle | null>(null);
  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [gps, setGps] = useState<PunctualGpsPosition | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSignerName("");
    setSignerRole("");
    setSignerEmail("");
    setConsentAccepted(false);
    setHasSignature(false);
    setGps(null);
  }, [open, report?.id]);

  if (!report) return null;

  const deliveryMeta = DELIVERY_META[report.delivery_status] ?? DELIVERY_META.conforme;

  const handleCaptureGps = async () => {
    setIsLocating(true);
    try {
      const pos = await capturePunctualGps();
      setGps(pos);
      toast({
        title: "Position sur site certifiée",
        description: `${pos.latitude}, ${pos.longitude} (±${pos.accuracy} m)`,
      });
    } catch (err) {
      toast({
        title: "Localisation indisponible",
        description: errorMessage(err, "Impossible de récupérer les coordonnées GPS."),
        variant: "destructive",
      });
    } finally {
      setIsLocating(false);
    }
  };

  const handleSignAndSeal = async () => {
    if (!signerName.trim()) {
      toast({
        title: "Nom du signataire requis",
        description: "Indiquez le nom et prénom du représentant client.",
        variant: "destructive",
      });
      return;
    }
    if (!signerRole.trim()) {
      toast({
        title: "Qualité / Fonction requise",
        description: "Indiquez la fonction du signataire (ex. Responsable IT, Chef de site).",
        variant: "destructive",
      });
      return;
    }
    if (!consentAccepted) {
      toast({
        title: "Consentement requis",
        description: "Le signataire doit cocher la case d'acceptation contradictoire.",
        variant: "destructive",
      });
      return;
    }

    const blob = await sigPadRef.current?.toPngBlob();
    if (!blob) {
      toast({
        title: "Signature requise",
        description: "Veuillez apposer la signature manuscrite dans le cadre prévu.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await onConfirmSignature(report.id, {
        taskId: report.task_id,
        signerName: signerName.trim(),
        signerRole: signerRole.trim(),
        signerEmail: signerEmail.trim() || undefined,
        signatureBlob: blob,
        consentAccepted: true,
        latitude: gps?.latitude ?? null,
        longitude: gps?.longitude ?? null,
        accuracy: gps?.accuracy ?? null,
      });

      toast({
        title: "PV signé et scellé (SHA-256)",
        description: `La réception contradictoire de ${signerName.trim()} a été enregistrée.`,
      });
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Erreur de scellement",
        description: errorMessage(err, "Impossible d'enregistrer la signature."),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white p-0 sm:max-w-xl">
        <div className="border-b-2 border-[#C84B31] bg-[#161513] px-6 py-4 text-[#F6F4EF]">
          <DialogHeader className="pr-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E58E7A]">
                RÉCEPTION CONTRADICTOIRE · {report.reference_code || "PV"}
              </span>
              <Badge className={cn("rounded-[4px] border text-[10.5px]", deliveryMeta.badgeClass)}>
                {deliveryMeta.shortLabel}
              </Badge>
            </div>
            <DialogTitle className="pt-1 font-display text-lg text-[#F6F4EF]">
              {report.task?.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#A8A29A]">
              {report.task?.project?.name}
              {report.task?.project?.client_name ? ` · ${report.task.project.client_name}` : ""}
              {report.task?.project?.po_number ? ` · ${report.task.project.po_number}` : ""}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-4 p-6">
          {/* Rappel synthétique de l'intervention présentée au client */}
          <div className="rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5 text-xs text-[#2D2A26]">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6E6963]">
              Objet de la réception
            </p>
            <p className="mt-1 line-clamp-3 leading-relaxed">{report.summary}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Nom & Prénom du signataire *
              </Label>
              <Input
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Ex. M. Rachid El Fassi"
                className="h-9 rounded-[5px] border-[#D6D1C7] text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Qualité / Fonction *
              </Label>
              <Input
                value={signerRole}
                onChange={(e) => setSignerRole(e.target.value)}
                placeholder="Ex. Responsable Technique / Site"
                className="h-9 rounded-[5px] border-[#D6D1C7] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Email client (copie contradictoire)
              </Label>
              <Input
                type="email"
                value={signerEmail}
                onChange={(e) => setSignerEmail(e.target.value)}
                placeholder="contact@client.ma (optionnel)"
                className="h-9 rounded-[5px] border-[#D6D1C7] text-sm"
              />
            </div>

            <div>
              {gps ? (
                <div className="flex h-9 items-center justify-between rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE] px-3 font-mono text-[11px] text-[#1E5641]">
                  <span className="truncate">
                    <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" />
                    GPS : {gps.latitude.toFixed(4)}, {gps.longitude.toFixed(4)}
                  </span>
                  <span className="ml-1 shrink-0 text-[10px]">±{gps.accuracy}m</span>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCaptureGps}
                  disabled={isLocating}
                  className="h-9 w-full rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:border-[#C84B31]"
                >
                  {isLocating ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LocateFixed className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                  )}
                  Certifier la position GPS (opt-in)
                </Button>
              )}
            </div>
          </div>

          <SignaturePad
            ref={sigPadRef}
            onChange={setHasSignature}
            disabled={isSubmitting}
          />

          {/* Case d'acceptation explicite non pré-cochée (Loi 43-20 / Art. 334 C. Com.) */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-[5px] border border-[#DDD8CE] bg-[#FAF9F6] p-3 text-xs leading-relaxed text-[#23201D]">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E5641]"
            />
            <span>
              Je confirme être habilité(e) à réceptionner la prestation décrite ci-dessus et accepte la consignation électronique horodatée de ce procès-verbal (Loi 43-20 & Art. 334 du Code de commerce).
            </span>
          </label>

          <div className="flex items-center justify-between border-t border-[#EFECE6] pt-3">
            <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#6E6963]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#1E5641]" />
              Empreinte SHA-256 générée au scellement
            </span>
            <div className="flex gap-2">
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
                onClick={handleSignAndSeal}
                disabled={
                  isSubmitting ||
                  !signerName.trim() ||
                  !signerRole.trim() ||
                  !consentAccepted ||
                  !hasSignature
                }
                className="h-9 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
              >
                {isSubmitting ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="mr-1.5 h-3.5 w-3.5" />
                )}
                Signer et sceller le PV
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ClientSignatureDialog;
