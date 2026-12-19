import { describeDbError, errorCode, errorMessage } from "@/lib/dbErrors";
import { reportFileProblem } from "@/lib/validators";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  MapPin,
  Send,
  ChevronRight,
  ChevronLeft,
  Upload,
  X,
  FileText,
  Sparkles,
  Check,
  Plus,
  Clock,
  Calendar,
  AlertCircle,
  PenTool,
  LocateFixed,
  Loader2,
  CheckCircle2,
  WifiOff,
  HardDriveDownload,
  Gauge,
  ShieldCheck,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/contexts/OrganizationContext";
import SignaturePad, { type SignaturePadHandle } from "@/components/SignaturePad";
import type { TaskReport, CreateReportInput } from "@/hooks/useTaskReports";
import { capturePunctualGps, sha256OfBlob, type PunctualGpsPosition } from "@/lib/probativeUtils";
import {
  buildExecutiveSummary,
  cleanAndFormatNotes,
  computeScheduleVariance,
  DELIVERY_META,
  formatQualityLabel,
  type DeliveryStatus,
  type ReportAttachment,
  type ReportChecklistItem,
} from "@/lib/reportFormatters";
import {
  computeDurationFromTimes,
  normalizeSectorPackId,
  READING_STATUS_META,
  SECTOR_PACKS,
  type SectorPackId,
  type TechnicalReadingItem,
  type TechnicalReadingStatus,
} from "@/lib/sectorPacks";
import {
  deleteOfflineDraft,
  loadOfflineDraft,
  saveOfflineDraft,
} from "@/lib/offlineDraftStore";
import { cn } from "@/lib/utils";

interface PendingFile {
  id: string;
  file: File;
  previewUrl: string | null;
  caption: string;
}

/** Tâche à documenter (null en révision d'un rapport existant : on lit alors existingReport.task). */
export interface ReportableTask {
  id: string;
  title: string;
  deadline?: string | null;
  project?: { name?: string | null; location?: string | null; sector_pack?: string | null } | null;
}

interface TaskReportDialogProps {
  task: ReportableTask | null;
  existingReport?: TaskReport | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (data: CreateReportInput, existingReportId?: string) => Promise<void> | void;
  onOfflineSaved?: () => void;
}

const TIME_PRESETS = ["1", "2", "4", "7.5", "8"];

const QUALITY_OPTIONS = [
  { value: "excellent", label: "Excellent" },
  { value: "tres-bon", label: "Très bon" },
  { value: "bon", label: "Bon" },
  { value: "satisfaisant", label: "Satisfaisant" },
];

const STEPS = [
  { id: 1, label: "Horaires & Contexte" },
  { id: 2, label: "Travaux, Relevés & Contrôle" },
  { id: 3, label: "Preuves, Signature & Envoi" },
];

const TaskReportDialog = ({
  task,
  existingReport,
  open,
  onOpenChange,
  onComplete,
  onOfflineSaved,
}: TaskReportDialogProps) => {
  const { user } = useAuth();
  const { organization } = useOrganization();
  const isStrictMode = organization?.reception_mode === "strict";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [step, setStep] = useState(1);
  const [sectorPack, setSectorPack] = useState<SectorPackId>("standard");
  const [arrivalTime, setArrivalTime] = useState("");
  const [departureTime, setDepartureTime] = useState("");
  const [timeSpent, setTimeSpent] = useState("");
  const [quality, setQuality] = useState("tres-bon");
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>("conforme");
  const [location, setLocation] = useState("");
  const [summary, setSummary] = useState("");
  const [difficulties, setDifficulties] = useState("");
  const [solutions, setSolutions] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [checklist, setChecklist] = useState<ReportChecklistItem[]>(
    SECTOR_PACKS.standard.checklist
  );
  const [newCheckLabel, setNewCheckLabel] = useState("");
  const [technicalReadings, setTechnicalReadings] = useState<TechnicalReadingItem[]>([]);
  const [existingAttachments, setExistingAttachments] = useState<ReportAttachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  // Signature tactile client optionnelle sur site (Sprint 2 + support hors-ligne Sprint 3)
  const sigPadRef = useRef<SignaturePadHandle | null>(null);
  const [enableClientSig, setEnableClientSig] = useState(false);
  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [hasClientSignature, setHasClientSignature] = useState(false);
  const [restoredSigBlob, setRestoredSigBlob] = useState<Blob | null>(null);
  const [restoredSigCapturedAt, setRestoredSigCapturedAt] = useState<string | null>(null);
  const [gpsPosition, setGpsPosition] = useState<PunctualGpsPosition | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);

  const taskId = existingReport?.task_id ?? task?.id ?? "";
  const taskTitle = existingReport?.task?.title ?? task?.title ?? "";
  const projectName = existingReport?.task?.project?.name ?? task?.project?.name ?? "";
  const taskDeadline = existingReport?.task?.deadline ?? task?.deadline ?? null;
  const projectLocation =
    existingReport?.task?.project?.location ?? task?.project?.location ?? "";
  const inheritedSectorPack = normalizeSectorPackId(
    existingReport?.task?.project?.sector_pack ?? task?.project?.sector_pack
  );

  const legacyDraftKey = taskId ? `quantro_report_draft_${taskId}` : null;
  const draftOwnerId = user?.id ?? "";

  // Écouter l'état de connectivité réseau en temps réel
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Charger rapport existant (révision) OU brouillon IndexedDB hors-ligne OU défauts métier
  useEffect(() => {
    if (!open || !taskId) return;
    let cancelled = false;

    setStep(1);
    setPendingFiles([]);
    setDraftSavedAt(null);
    setEnableClientSig(false);
    setSignerName("");
    setSignerRole("");
    setSignerEmail("");
    setConsentAccepted(false);
    setHasClientSignature(false);
    setRestoredSigBlob(null);
    setGpsPosition(null);

    if (existingReport) {
      setSectorPack(inheritedSectorPack);
      setSummary(existingReport.summary || "");
      setDifficulties(existingReport.difficulties || "");
      setSolutions(existingReport.solutions || "");
      setRecommendations(existingReport.recommendations || "");
      setArrivalTime(existingReport.arrival_time || "");
      setDepartureTime(existingReport.departure_time || "");
      setTimeSpent(
        existingReport.time_spent !== null && existingReport.time_spent !== undefined
          ? String(existingReport.time_spent)
          : ""
      );
      setQuality(existingReport.quality_rating || "tres-bon");
      setDeliveryStatus(existingReport.delivery_status || "conforme");
      setLocation(existingReport.location || projectLocation || "");
      setChecklist(
        existingReport.checklist.length > 0
          ? existingReport.checklist
          : SECTOR_PACKS[inheritedSectorPack].checklist
      );
      setTechnicalReadings(existingReport.technical_readings || []);
      setExistingAttachments(existingReport.attachments || []);
      return;
    }

    setExistingAttachments([]);

    const initDraftOrDefaults = async () => {
      const idbDraft = await loadOfflineDraft(draftOwnerId, taskId);
      if (cancelled) return;

      if (idbDraft) {
        setSectorPack(idbDraft.sectorPack || inheritedSectorPack);
        setArrivalTime(idbDraft.arrivalTime || "");
        setDepartureTime(idbDraft.departureTime || "");
        setTimeSpent(idbDraft.timeSpent || "");
        setQuality(idbDraft.quality || "tres-bon");
        setDeliveryStatus(idbDraft.deliveryStatus || "conforme");
        setLocation(idbDraft.location || projectLocation || "");
        setSummary(idbDraft.summary || "");
        setDifficulties(idbDraft.difficulties || "");
        setSolutions(idbDraft.solutions || "");
        setRecommendations(idbDraft.recommendations || "");
        setChecklist(
          idbDraft.checklist?.length > 0
            ? idbDraft.checklist
            : SECTOR_PACKS[idbDraft.sectorPack || inheritedSectorPack].checklist
        );
        setTechnicalReadings(idbDraft.technicalReadings || []);

        if (idbDraft.files?.length > 0) {
          const restoredFiles: PendingFile[] = idbDraft.files.map((sf) => {
            const fileObj = new File([sf.blob], sf.name, {
              type: sf.type || "application/octet-stream",
            });
            return {
              id: sf.id,
              file: fileObj,
              previewUrl: fileObj.type.startsWith("image/")
                ? URL.createObjectURL(fileObj)
                : null,
              caption: sf.caption || "",
            };
          });
          setPendingFiles(restoredFiles);
        }

        if (idbDraft.signatureBlob && idbDraft.signerName) {
          setEnableClientSig(true);
          setSignerName(idbDraft.signerName);
          setSignerRole(idbDraft.signerRole || "");
          setSignerEmail(idbDraft.signerEmail || "");
          setConsentAccepted(Boolean(idbDraft.consentAccepted));
          setRestoredSigBlob(idbDraft.signatureBlob);
          setRestoredSigCapturedAt(idbDraft.signatureCapturedAtIso || idbDraft.savedAtIso || null);
          setHasClientSignature(true);
          setGpsPosition(idbDraft.gpsPosition || null);
        }

        setDraftSavedAt(idbDraft.savedAtLabel || "Hors-ligne");
        return;
      }

      // Initialisation propre selon le Pack Métier du projet
      setSectorPack(inheritedSectorPack);
      setArrivalTime("");
      setDepartureTime("");
      setTimeSpent("");
      setQuality("tres-bon");
      setDeliveryStatus("conforme");
      setLocation(projectLocation || "");
      setSummary("");
      setDifficulties("");
      setSolutions("");
      setRecommendations("");
      setChecklist(
        SECTOR_PACKS[inheritedSectorPack].checklist.map((c) => ({ ...c }))
      );
      setTechnicalReadings([]);
    };

    initDraftOrDefaults();

    return () => {
      cancelled = true;
    };
  }, [open, taskId, existingReport, inheritedSectorPack, projectLocation, draftOwnerId]);

  // Sauvegarde continue automatique dans IndexedDB (texte + photos incluses)
  useEffect(() => {
    if (!open || !taskId || existingReport) return;
    const hasAnyContent = Boolean(
      summary.trim() ||
        difficulties.trim() ||
        solutions.trim() ||
        recommendations.trim() ||
        timeSpent.trim() ||
        arrivalTime ||
        departureTime ||
        pendingFiles.length > 0 ||
        technicalReadings.length > 0
    );
    if (!hasAnyContent) return;

    const timer = setTimeout(() => {
      const nowLabel = new Date().toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      });

      saveOfflineDraft(draftOwnerId, {
        taskId,
        savedAtIso: new Date().toISOString(),
        savedAtLabel: nowLabel,
        sectorPack,
        arrivalTime,
        departureTime,
        timeSpent,
        quality,
        deliveryStatus,
        location,
        summary,
        difficulties,
        solutions,
        recommendations,
        checklist,
        technicalReadings,
        files: pendingFiles.map((pf) => ({
          id: pf.id,
          name: pf.file.name,
          type: pf.file.type,
          size: pf.file.size,
          blob: pf.file,
          caption: pf.caption,
        })),
        signerName: enableClientSig ? signerName : undefined,
        signerRole: enableClientSig ? signerRole : undefined,
        signerEmail: enableClientSig ? signerEmail : undefined,
        consentAccepted: enableClientSig ? consentAccepted : undefined,
        signatureBlob: restoredSigBlob,
        signatureCapturedAtIso: restoredSigBlob ? restoredSigCapturedAt ?? undefined : undefined,
        gpsPosition,
      })
        .then(() => setDraftSavedAt(nowLabel))
        .catch(() => {
          // Ignorer quota IndexedDB éventuel
        });
    }, 650);

    return () => clearTimeout(timer);
  }, [
    open,
    taskId,
    draftOwnerId,
    existingReport,
    sectorPack,
    arrivalTime,
    departureTime,
    timeSpent,
    quality,
    deliveryStatus,
    location,
    summary,
    difficulties,
    solutions,
    recommendations,
    checklist,
    technicalReadings,
    pendingFiles,
    enableClientSig,
    signerName,
    signerRole,
    signerEmail,
    consentAccepted,
    restoredSigBlob,
    restoredSigCapturedAt,
    gpsPosition,
  ]);

  // Nettoyer les object URLs des miniatures à la fermeture
  useEffect(() => {
    return () => {
      pendingFiles.forEach((pf) => {
        if (pf.previewUrl) URL.revokeObjectURL(pf.previewUrl);
      });
    };
  }, [pendingFiles]);

  // Recalcul automatique des heures dès que Arrivée + Départ sont renseignés
  const handleTimeWindowChange = (nextArrival: string, nextDeparture: string) => {
    setArrivalTime(nextArrival);
    setDepartureTime(nextDeparture);
    const computed = computeDurationFromTimes(nextArrival, nextDeparture);
    if (computed !== null) {
      setTimeSpent(String(computed));
    }
  };

  const handleSwitchSectorPack = (nextPack: SectorPackId) => {
    setSectorPack(nextPack);
    setChecklist(SECTOR_PACKS[nextPack].checklist.map((c) => ({ ...c })));
    toast({
      title: `Pack ${SECTOR_PACKS[nextPack].shortLabel} activé`,
      description: "Points de contrôle et puces métier adaptés.",
    });
  };

  const handleInsertQuickChip = (chip: string) => {
    setSummary((prev) => {
      const trimmed = prev.trim();
      const bullet = `• ${chip}.`;
      return trimmed ? `${trimmed}\n${bullet}` : bullet;
    });
  };

  const handlePrefillReadings = () => {
    const templates = SECTOR_PACKS[sectorPack].readingTemplates.map((r) => ({ ...r }));
    setTechnicalReadings((prev) => (prev.length === 0 ? templates : [...prev, ...templates]));
  };

  const handleAddReadingRow = () => {
    setTechnicalReadings((prev) => [
      ...prev,
      { label: "", reference_sn: "", value: "", status: "conforme" },
    ]);
  };

  const handleUpdateReading = (
    idx: number,
    field: keyof TechnicalReadingItem,
    val: string
  ) => {
    setTechnicalReadings((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    );
  };

  const handleRemoveReading = (idx: number) => {
    setTechnicalReadings((prev) => prev.filter((_, i) => i !== idx));
  };

  const scheduleVariance = useMemo(
    () => computeScheduleVariance(taskDeadline, new Date()),
    [taskDeadline]
  );

  const executivePreview = useMemo(() => {
    const empName =
      user?.firstName && user?.lastName
        ? `${user.firstName} ${user.lastName}`
        : user?.username;
    return buildExecutiveSummary({
      taskTitle,
      projectName,
      employeeName: empName,
      deliveryStatus,
      timeSpent: timeSpent ? parseFloat(timeSpent) : null,
      qualityRating: quality,
      difficulties,
      solutions,
      checklist,
    });
  }, [
    taskTitle,
    projectName,
    user,
    deliveryStatus,
    timeSpent,
    quality,
    difficulties,
    solutions,
    checklist,
  ]);

  const addFiles = (filesList: FileList | File[]) => {
    const accepted: File[] = [];
    for (const file of Array.from(filesList)) {
      const problem = reportFileProblem(file);
      if (problem) {
        toast({ title: "Fichier refusé", description: problem, variant: "destructive" });
      } else {
        accepted.push(file);
      }
    }
    const incoming = accepted.map<PendingFile>((file) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      caption: "",
    }));
    setPendingFiles((prev) => [...prev, ...incoming]);
  };

  const removePendingFile = (id: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const updatePendingCaption = (id: string, caption: string) => {
    setPendingFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, caption } : f))
    );
  };

  const toggleCheckItem = (index: number) => {
    setChecklist((prev) =>
      prev.map((item, i) => (i === index ? { ...item, checked: !item.checked } : item))
    );
  };

  const addCustomCheckItem = () => {
    const trimmed = newCheckLabel.trim();
    if (!trimmed) return;
    setChecklist((prev) => [...prev, { label: trimmed, checked: true }]);
    setNewCheckLabel("");
  };

  const handleFormatNotes = () => {
    if (summary.trim()) setSummary(cleanAndFormatNotes(summary));
    if (difficulties.trim()) setDifficulties(cleanAndFormatNotes(difficulties));
    if (solutions.trim()) setSolutions(cleanAndFormatNotes(solutions));
    if (recommendations.trim()) setRecommendations(cleanAndFormatNotes(recommendations));
    toast({
      title: "Mise en forme appliquée",
      description: "Vos notes ont été structurées (puces, majuscules et ponctuation).",
    });
  };

  const validateStep = (currentStep: number): boolean => {
    if (currentStep === 1) {
      const parsed = parseFloat(timeSpent);
      if (!timeSpent.trim() || Number.isNaN(parsed) || parsed <= 0) {
        toast({
          title: "Temps consacré requis",
          description: "Renseignez les heures d'arrivée/départ ou saisissez la durée (ex. 4 ou 7.5).",
          variant: "destructive",
        });
        return false;
      }
      if (!quality) {
        toast({
          title: "Auto-évaluation requise",
          description: "Sélectionnez un niveau d'auto-évaluation.",
          variant: "destructive",
        });
        return false;
      }
    }
    if (currentStep === 2) {
      if (summary.trim().length < 10) {
        toast({
          title: "Résumé trop court",
          description: "Décrivez les travaux effectués (au moins 10 caractères ou utilisez les puces rapides).",
          variant: "destructive",
        });
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep((s) => Math.min(3, s + 1));
  };

  const handleCaptureGps = async () => {
    setIsLocatingGps(true);
    try {
      const pos = await capturePunctualGps();
      setGpsPosition(pos);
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
      setIsLocatingGps(false);
    }
  };

  // Sauvegarde explicite complète sur l'appareil (IndexedDB) en cas d'absence de réseau 4G
  const handleSaveOfflineExplicit = async () => {
    if (!taskId) return;
    setIsSubmitting(true);
    try {
      let sigBlob: Blob | null = restoredSigBlob;
      let sigCapturedAt: string | undefined = restoredSigCapturedAt ?? undefined;
      if (enableClientSig && sigPadRef.current && !sigPadRef.current.isEmpty()) {
        sigBlob = await sigPadRef.current.toPngBlob();
        sigCapturedAt = new Date().toISOString();
      }

      const nowLabel = new Date().toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      });

      await saveOfflineDraft(draftOwnerId, {
        taskId,
        savedAtIso: new Date().toISOString(),
        savedAtLabel: nowLabel,
        sectorPack,
        arrivalTime,
        departureTime,
        timeSpent,
        quality,
        deliveryStatus,
        location,
        summary,
        difficulties,
        solutions,
        recommendations,
        checklist,
        technicalReadings,
        files: pendingFiles.map((pf) => ({
          id: pf.id,
          name: pf.file.name,
          type: pf.file.type,
          size: pf.file.size,
          blob: pf.file,
          caption: pf.caption,
        })),
        signerName: enableClientSig ? signerName : undefined,
        signerRole: enableClientSig ? signerRole : undefined,
        signerEmail: enableClientSig ? signerEmail : undefined,
        consentAccepted: enableClientSig ? consentAccepted : undefined,
        signatureBlob: sigBlob,
        signatureCapturedAtIso: sigBlob ? sigCapturedAt : undefined,
        gpsPosition,
      });

      toast({
        title: "PV sauvegardé hors-ligne sur cet appareil",
        description: `Texte, relevés${pendingFiles.length > 0 ? `, ${pendingFiles.length} photo(s)` : ""}${sigBlob ? " et signature client" : ""} conservés dans IndexedDB. Rouvrez la tâche dès le retour du réseau pour synchroniser.`,
      });
      onOfflineSaved?.();
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Erreur sauvegarde hors-ligne",
        description: errorMessage(err, "Impossible de sauvegarder localement."),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const uploadAttachments = async (): Promise<ReportAttachment[]> => {
    if (!user || pendingFiles.length === 0) return existingAttachments;

    const uploaded: ReportAttachment[] = [...existingAttachments];

    for (const item of pendingFiles) {
      const cleanName = item.file.name
        .replace(/[^a-zA-Z0-9.-]/g, "_")
        .replace(/_{2,}/g, "_");
      const filePath = `${user.id}/${taskId}/${Date.now()}_${cleanName}`;

      const { error } = await supabase.storage
        .from("task-reports")
        .upload(filePath, item.file);

      if (error) {
        throw new Error(`Erreur lors de l'upload de ${item.file.name}`);
      }

      uploaded.push({
        name: item.file.name,
        path: filePath,
        size: item.file.size,
        type: item.file.type,
        caption: item.caption.trim() || undefined,
        sha256: await sha256OfBlob(item.file),
      });
    }

    return uploaded;
  };

  const handleSubmit = async () => {
    if (!validateStep(1) || !validateStep(2)) return;

    if (!isOnline) {
      await handleSaveOfflineExplicit();
      return;
    }

    const canCollectSig = !isStrictMode && enableClientSig && !existingReport?.client_signature_path;
    if (canCollectSig) {
      if (!signerName.trim() || !signerRole.trim()) {
        toast({
          title: "Informations du signataire incomplètes",
          description: "Renseignez le nom et la fonction du représentant client (ou masquez le pavé).",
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
      const hasAnySig =
        Boolean(restoredSigBlob) ||
        (hasClientSignature && !sigPadRef.current?.isEmpty());
      if (!hasAnySig) {
        toast({
          title: "Signature manuscrite requise",
          description: "Demandez au client de signer dans le cadre prévu.",
          variant: "destructive",
        });
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const allAttachments = await uploadAttachments();
      const parsedTime = parseFloat(timeSpent);

      let uploadedSigPath: string | undefined;
      let signedAtIso: string | undefined;
      let signatureSha256: string | undefined;
      let capturedOffline = false;

      if (canCollectSig && user) {
        const drawnNow = Boolean(sigPadRef.current && !sigPadRef.current.isEmpty());
        const sigBlob =
          (drawnNow ? await sigPadRef.current!.toPngBlob() : restoredSigBlob) ?? null;

        if (!sigBlob) {
          throw new Error("Impossible d'extraire l'image de la signature.");
        }
        uploadedSigPath = `${user.id}/${taskId}/sig_${Date.now()}.png`;
        const { error: sigErr } = await supabase.storage
          .from("task-reports")
          .upload(uploadedSigPath, sigBlob, {
            contentType: "image/png",
            upsert: false,
          });
        if (sigErr) {
          throw new Error("Erreur lors de l'enregistrement de la signature client.");
        }
        signatureSha256 = await sha256OfBlob(sigBlob);
        // Signature restaurée d'un brouillon hors ligne : on conserve l'heure réelle de signature
        capturedOffline = !drawnNow && Boolean(restoredSigCapturedAt);
        signedAtIso = capturedOffline && restoredSigCapturedAt
          ? restoredSigCapturedAt
          : new Date().toISOString();
      }

      const cleanedReadings = technicalReadings.filter(
        (r) => r.label.trim() || r.value.trim() || r.reference_sn.trim()
      );

      const reportPayload: CreateReportInput = {
        task_id: taskId,
        task_title: taskTitle,
        project_name: projectName,
        summary: summary.trim(),
        difficulties: difficulties.trim() || undefined,
        solutions: solutions.trim() || undefined,
        recommendations: recommendations.trim() || undefined,
        time_spent: Number.isNaN(parsedTime) ? null : parsedTime,
        arrival_time: arrivalTime.trim() || null,
        departure_time: departureTime.trim() || null,
        technical_readings: cleanedReadings,
        quality_rating: quality,
        delivery_status: deliveryStatus,
        checklist,
        location: location.trim() || undefined,
        attachments: allAttachments,
        ...(uploadedSigPath
          ? {
              client_signer_name: signerName.trim(),
              client_signer_role: signerRole.trim(),
              client_signer_email: signerEmail.trim() || undefined,
              client_signature_path: uploadedSigPath,
              client_signature_sha256: signatureSha256,
              signature_captured_offline: capturedOffline,
              client_signed_at: signedAtIso,
              client_consent_accepted: true,
              signed_latitude: gpsPosition?.latitude ?? null,
              signed_longitude: gpsPosition?.longitude ?? null,
              signed_accuracy_m: gpsPosition?.accuracy ?? null,
            }
          : {}),
      };

      await onComplete(reportPayload, existingReport?.id);

      await deleteOfflineDraft(draftOwnerId, taskId);
      if (legacyDraftKey) {
        localStorage.removeItem(legacyDraftKey);
      }
      onOfflineSaved?.();
      onOpenChange(false);
    } catch (err) {
      console.error("Erreur soumission rapport:", err);
      const code = errorCode(err);
      if (code) {
        // Refus de la base (PV scellé, droits, format, quota) : ce n'est pas un problème de réseau,
        // garder le brouillon hors ligne ne servirait à rien.
        toast({
          title: "Modification refusée",
          description:
            code === "42501" || code === "22007"
              ? errorMessage(err, "Action refusée.")
              : describeDbError(err),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "Réseau indisponible ou erreur serveur",
        description:
          "Vos données et photos sont protégées localement. Vous pouvez cliquer sur « Garder hors-ligne » et envoyer plus tard.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activePack = SECTOR_PACKS[sectorPack];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white p-0 sm:max-w-2xl">
        {/* Header + Stepper */}
        <div className="border-b border-[#EFECE6] bg-[#FAF9F6] px-6 py-5">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DialogTitle className="font-display text-xl text-[#181715]">
                {existingReport
                  ? `Réviser le PV ${existingReport.reference_code || ""}`
                  : "Procès-verbal de fin de tâche"}
              </DialogTitle>
              <div className="flex items-center gap-1.5">
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#EAD4B0] bg-[#FDF4E7] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#9A5B13]">
                    <WifiOff className="h-3 w-3" />
                    Mode hors-ligne actif
                  </span>
                )}
                {draftSavedAt && !existingReport && (
                  <span className="rounded-[4px] border border-[#DDD8CE] bg-white px-2 py-0.5 font-mono text-[10.5px] text-[#6E6963]">
                    Sauvegardé · {draftSavedAt}
                  </span>
                )}
              </div>
            </div>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6E6963]">
              <span className="font-semibold text-[#181715]">{taskTitle}</span>
              {projectName && (
                <>
                  <span>·</span>
                  <span>{projectName}</span>
                </>
              )}
              {scheduleVariance && (
                <Badge
                  className={cn(
                    "ml-1 rounded-[4px] border px-1.5 py-0 text-[10.5px] font-medium hover:bg-transparent",
                    scheduleVariance.badgeClass
                  )}
                >
                  {scheduleVariance.label}
                </Badge>
              )}
            </DialogDescription>
          </DialogHeader>

          {/* Alerte commentaire de révision */}
          {existingReport?.review_status === "revision_demandee" &&
            existingReport.reviewer_comment && (
              <div className="mt-3 flex items-start gap-2 rounded-[5px] border border-[#E8B4A8] bg-[#FCECE9] px-3 py-2 text-xs text-[#8F2816]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Complément demandé par la direction :</p>
                  <p className="mt-0.5">{existingReport.reviewer_comment}</p>
                </div>
              </div>
            )}

          {/* 3-step indicator */}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {STEPS.map((s) => {
              const isCurrent = step === s.id;
              const isDone = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id < step || validateStep(step)) setStep(s.id);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-[5px] border px-2.5 py-2 text-left transition-colors",
                    isCurrent
                      ? "border-[#181715] bg-[#181715] text-[#F6F4EF]"
                      : isDone
                      ? "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]"
                      : "border-[#E3DFD7] bg-white text-[#6E6963]"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] font-mono text-[11px] font-semibold",
                      isCurrent
                        ? "bg-[#C84B31] text-white"
                        : isDone
                        ? "bg-[#1E5641] text-white"
                        : "bg-[#EFECE6] text-[#6E6963]"
                    )}
                  >
                    {isDone ? <Check className="h-3 w-3" /> : s.id}
                  </span>
                  <span className="truncate text-[11.5px] font-medium">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step Body */}
        <div className="space-y-5 px-6 py-5">
          {/* ===== ÉTAPE 1 : HORAIRES SITE (GTI/GTR) & MÉTRIQUES ===== */}
          {step === 1 && (
            <div className="space-y-5">
              {/* Plage horaire sur site -> calcul auto durée */}
              <div className="rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#181715]">
                    Plage d’intervention sur site (calcul auto de durée)
                  </Label>
                  <span className="font-mono text-[10.5px] text-[#6E6963]">
                    Traçabilité GTI / GTR
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[#6E6963]">
                      Heure d’arrivée
                    </span>
                    <Input
                      type="time"
                      value={arrivalTime}
                      onChange={(e) => handleTimeWindowChange(e.target.value, departureTime)}
                      className="h-9 rounded-[5px] border-[#D6D1C7] bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[#6E6963]">
                      Heure de départ
                    </span>
                    <Input
                      type="time"
                      value={departureTime}
                      onChange={(e) => handleTimeWindowChange(arrivalTime, e.target.value)}
                      className="h-9 rounded-[5px] border-[#D6D1C7] bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="col-span-2 space-y-1 sm:col-span-1">
                    <span className="text-[11px] font-semibold text-[#181715]">
                      Temps consacré (h) *
                    </span>
                    <div className="relative">
                      <Clock className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8982]" />
                      <Input
                        id="timeSpent"
                        type="number"
                        min="0.25"
                        step="0.25"
                        value={timeSpent}
                        onChange={(e) => setTimeSpent(e.target.value)}
                        placeholder="Ex. 4.5"
                        className="h-9 rounded-[5px] border-[#D6D1C7] bg-white pl-8 font-mono-num text-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-mono text-[10.5px] text-[#6E6963]">
                    Raccourcis :
                  </span>
                  {TIME_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTimeSpent(preset)}
                      className={cn(
                        "rounded-[4px] border px-2.5 py-1 font-mono text-xs transition-colors",
                        timeSpent === preset
                          ? "border-[#181715] bg-[#181715] text-[#F6F4EF]"
                          : "border-[#DDD8CE] bg-white text-[#44403B] hover:border-[#181715]"
                      )}
                    >
                      {preset}h
                    </button>
                  ))}
                </div>
              </div>

              {/* État de livraison */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  État de réception / livraison *
                </Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(Object.keys(DELIVERY_META) as DeliveryStatus[]).map((key) => {
                    const meta = DELIVERY_META[key];
                    const active = deliveryStatus === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDeliveryStatus(key)}
                        className={cn(
                          "rounded-[5px] border p-3 text-left transition-colors",
                          active
                            ? "border-[#181715] bg-[#FAF9F6] ring-1 ring-[#181715]"
                            : "border-[#E3DFD7] bg-white hover:border-[#BDB6AA]"
                        )}
                      >
                        <Badge
                          className={cn(
                            "rounded-[4px] border text-[10.5px] font-medium hover:bg-transparent",
                            meta.badgeClass
                          )}
                        >
                          {meta.shortLabel}
                        </Badge>
                        <p className="mt-1.5 text-xs text-[#6E6963]">{meta.label}</p>
                      </button>
                    );
                  })}
                </div>
                {deliveryStatus === "avec_reserves" && (
                  <p className="font-mono text-[11px] text-[#9A5B13]">
                    Note : un workflow dédié « Levée de réserves » sera automatiquement activé sur ce PV.
                  </p>
                )}
              </div>

              {/* Auto-évaluation */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Auto-évaluation de la qualité *
                </Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setQuality(opt.value)}
                      className={cn(
                        "rounded-[5px] border px-3 py-2 text-xs font-medium transition-colors",
                        quality === opt.value
                          ? "border-[#C84B31] bg-[#FBF1EE] text-[#C84B31]"
                          : "border-[#DDD8CE] bg-white text-[#44403B] hover:border-[#181715]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Localisation */}
              <div className="space-y-1.5">
                <Label htmlFor="location" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Site / Localisation d’intervention
                </Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
                  <Input
                    id="location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Bureau, site client, chantier…"
                    className="rounded-[5px] border-[#D6D1C7] pl-9 text-sm"
                  />
                </div>
                {taskDeadline && (
                  <p className="flex items-center gap-1.5 pt-1 font-mono text-[11px] text-[#6E6963]">
                    <Calendar className="h-3.5 w-3.5 text-[#8E8982]" />
                    Échéance prévue : {new Date(taskDeadline).toLocaleDateString("fr-FR")}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ===== ÉTAPE 2 : PACK MÉTIER, COMPTE RENDU, RELEVÉS S/N & CHECKLIST ===== */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Sélecteur rapide de Pack Métier */}
              <div className="rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Référentiel Métier actif :
                  </span>
                  <span className="font-mono text-[10.5px] text-[#1E5641]">
                    {activePack.normBadge}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(Object.keys(SECTOR_PACKS) as SectorPackId[]).map((pk) => (
                    <button
                      key={pk}
                      type="button"
                      onClick={() => handleSwitchSectorPack(pk)}
                      className={cn(
                        "rounded-[4px] border px-2.5 py-1 text-xs font-medium transition-colors",
                        sectorPack === pk
                          ? "border-[#181715] bg-[#181715] text-[#F6F4EF]"
                          : "border-[#DDD8CE] bg-white text-[#44403B] hover:border-[#181715]"
                      )}
                    >
                      {SECTOR_PACKS[pk].shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Puces d'insertion rapide terrain + Résumé */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="summary" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Résumé des travaux réalisés *
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleFormatNotes}
                    className="h-7 rounded-[4px] border-[#ECC6BC] bg-[#FBF1EE] px-2.5 text-[11px] font-medium text-[#C84B31] hover:bg-[#F7E0D9]"
                  >
                    <Sparkles className="mr-1.5 h-3 w-3" />
                    Structurer les notes
                  </Button>
                </div>

                {/* Puces rapides en 1 clic */}
                <div className="flex flex-wrap gap-1.5">
                  {activePack.quickChips.map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleInsertQuickChip(chip)}
                      className="rounded-[4px] border border-[#E3DFD7] bg-[#FAF9F6] px-2 py-1 text-left text-[11px] text-[#44403B] transition-colors hover:border-[#C84B31] hover:bg-[#FBF1EE] hover:text-[#181715]"
                      title="Cliquer pour insérer dans le compte rendu"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <Textarea
                  id="summary"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Décrivez précisément les opérations effectuées ou touchez les puces ci-dessus…"
                  rows={4}
                  className="rounded-[5px] border-[#D6D1C7] text-sm"
                />
              </div>

              {/* Tableau des Relevés Techniques, Mesures & Numéros de Série (S/N) */}
              <div className="space-y-2.5 rounded-[5px] border border-[#DDD8CE] bg-[#FAF9F6] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Gauge className="h-4 w-4 text-[#C84B31]" />
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#181715]">
                      Relevés techniques, Mesures & N° de Série ({technicalReadings.length})
                    </Label>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {technicalReadings.length === 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handlePrefillReadings}
                        className="h-7 rounded-[4px] border-[#CBE1D5] bg-[#EAF3EE] px-2.5 text-[11px] font-medium text-[#1E5641] hover:bg-[#D7EBE0]"
                      >
                        Pré-remplir ({activePack.shortLabel})
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddReadingRow}
                      className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2.5 text-[11px]"
                    >
                      <Plus className="mr-1 h-3 w-3" />
                      Ajouter une ligne
                    </Button>
                  </div>
                </div>

                {technicalReadings.length === 0 ? (
                  <p className="text-[11.5px] text-[#6E6963]">
                    Optionnel — consignez les équipements posés (S/N onduleur, switch, groupe froid) et valeurs mesurées (Fluke, Voc/Riso, ΔT, intensité) dans un tableau dédié du PV PDF.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {technicalReadings.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-[4px] border border-[#E3DFD7] bg-white p-2.5 sm:grid-cols-12"
                      >
                        <Input
                          value={row.label}
                          onChange={(e) => handleUpdateReading(idx, "label", e.target.value)}
                          placeholder="Équipement / Mesure"
                          className="h-8 rounded-[4px] border-[#D6D1C7] text-xs sm:col-span-4"
                        />
                        <Input
                          value={row.reference_sn}
                          onChange={(e) =>
                            handleUpdateReading(idx, "reference_sn", e.target.value)
                          }
                          placeholder="N° Série / Réf."
                          className="h-8 rounded-[4px] border-[#D6D1C7] font-mono text-xs sm:col-span-3"
                        />
                        <Input
                          value={row.value}
                          onChange={(e) => handleUpdateReading(idx, "value", e.target.value)}
                          placeholder="Valeur relevée"
                          className="h-8 rounded-[4px] border-[#D6D1C7] font-mono text-xs sm:col-span-3"
                        />
                        <div className="flex items-center gap-1 sm:col-span-2">
                          <select
                            value={row.status}
                            onChange={(e) =>
                              handleUpdateReading(
                                idx,
                                "status",
                                e.target.value as TechnicalReadingStatus
                              )
                            }
                            className="h-8 w-full rounded-[4px] border border-[#D6D1C7] bg-white px-1.5 text-[11px] text-[#181715]"
                          >
                            {(Object.keys(READING_STATUS_META) as TechnicalReadingStatus[]).map(
                              (st) => (
                                <option key={st} value={st}>
                                  {READING_STATUS_META[st].label}
                                </option>
                              )
                            )}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveReading(idx)}
                            className="p-1 text-[#8E8982] hover:text-[#B43622]"
                            title="Supprimer la ligne"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="difficulties" className="text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
                    Difficultés / Réserves éventuelles
                  </Label>
                  <Textarea
                    id="difficulties"
                    value={difficulties}
                    onChange={(e) => setDifficulties(e.target.value)}
                    placeholder="Contraintes techniques, réserves mineures à lever…"
                    rows={2}
                    className="rounded-[5px] border-[#D6D1C7] text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="solutions" className="text-xs font-semibold uppercase tracking-wider text-[#1E5641]">
                    Solutions apportées
                  </Label>
                  <Textarea
                    id="solutions"
                    value={solutions}
                    onChange={(e) => setSolutions(e.target.value)}
                    placeholder="Mesures correctives mises en œuvre…"
                    rows={2}
                    className="rounded-[5px] border-[#D6D1C7] text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recommendations" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Recommandations & Actions de suivi
                </Label>
                <Textarea
                  id="recommendations"
                  value={recommendations}
                  onChange={(e) => setRecommendations(e.target.value)}
                  placeholder="Points de suivi pour la maintenance ou les prochaines étapes…"
                  rows={2}
                  className="rounded-[5px] border-[#D6D1C7] text-sm"
                />
              </div>

              {/* Checklist de contrôle */}
              <div className="space-y-2 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#181715]">
                  Points de contrôle qualité ({activePack.shortLabel})
                </Label>
                <div className="space-y-1.5">
                  {checklist.map((item, idx) => (
                    <label
                      key={idx}
                      className="flex cursor-pointer items-center gap-2.5 rounded-[4px] border border-[#EFECE6] bg-white px-2.5 py-2 text-xs text-[#181715]"
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => toggleCheckItem(idx)}
                        className="h-4 w-4 accent-[#1E5641]"
                      />
                      <span className={item.checked ? "font-medium" : "text-[#6E6963]"}>
                        {item.label}
                      </span>
                    </label>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <Input
                    value={newCheckLabel}
                    onChange={(e) => setNewCheckLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomCheckItem();
                      }
                    }}
                    placeholder="Ajouter un point de contrôle personnalisé…"
                    className="h-8 rounded-[4px] border-[#D6D1C7] bg-white text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addCustomCheckItem}
                    className="h-8 rounded-[4px] border-[#D6D1C7] bg-white px-2.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ===== ÉTAPE 3 : PREUVES VISUELLES, SIGNATURE & ENVOI / HORS-LIGNE ===== */}
          {step === 3 && (
            <div className="space-y-5">
              {/* Zone Drag & Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "cursor-pointer rounded-[6px] border-2 border-dashed p-6 text-center transition-colors",
                  isDragging
                    ? "border-[#C84B31] bg-[#FBF1EE]"
                    : "border-[#D6D1C7] bg-[#FAF9F6] hover:border-[#181715]"
                )}
              >
                <Upload className="mx-auto mb-2 h-6 w-6 text-[#C84B31]" />
                <p className="text-sm font-medium text-[#181715]">
                  Glissez-déposez vos photos de chantier et documents ici
                </p>
                <p className="mt-1 text-xs text-[#6E6963]">
                  ou cliquez pour prendre une photo — conservées même hors-ligne (`IndexedDB`) et intégrées au PV PDF.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>

              {/* Fichiers déjà enregistrés (en mode révision) */}
              {existingAttachments.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                    Pièces déjà jointes ({existingAttachments.length})
                  </p>
                  {existingAttachments.map((att, idx) => (
                    <div
                      key={att.path}
                      className="flex items-center justify-between gap-2 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <FileText className="h-3.5 w-3.5 text-[#8E8982]" />
                        <span className="truncate font-medium">{att.name}</span>
                        {att.caption && <span className="text-[#6E6963]">— {att.caption}</span>}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExistingAttachments((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-[#8E8982] hover:text-[#B43622]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Nouveaux fichiers avec légende par photo */}
              {pendingFiles.length > 0 && (
                <div className="space-y-2.5">
                  <p className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                    Fichiers prêts à joindre ({pendingFiles.length})
                  </p>
                  {pendingFiles.map((pf) => (
                    <div
                      key={pf.id}
                      className="flex items-start gap-3 rounded-[5px] border border-[#DDD8CE] bg-white p-2.5"
                    >
                      {pf.previewUrl ? (
                        <img
                          src={pf.previewUrl}
                          alt={pf.file.name}
                          className="h-14 w-14 shrink-0 rounded-[4px] border border-[#EFECE6] object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[4px] bg-[#F6F4EF]">
                          <FileText className="h-5 w-5 text-[#6E6963]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-medium text-[#181715]">
                            {pf.file.name}{" "}
                            <span className="font-mono text-[10.5px] text-[#8E8982]">
                              ({Math.max(1, Math.round(pf.file.size / 1024))} Ko)
                            </span>
                          </p>
                          <button
                            type="button"
                            onClick={() => removePendingFile(pf.id)}
                            className="text-[#8E8982] hover:text-[#B43622]"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <Input
                          value={pf.caption}
                          onChange={(e) => updatePendingCaption(pf.id, e.target.value)}
                          placeholder="Ajouter une légende (ex. Coffret DC fermé et étiqueté)"
                          className="h-8 rounded-[4px] border-[#E3DFD7] text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Signature tactile du client sur site (masquée en mode strict anti-fraude) */}
              {!existingReport?.client_signature_path ? (
                isStrictMode ? (
                  <div className="flex items-start gap-2.5 rounded-[6px] border border-[#CBE1D5] bg-[#EAF3EE]/70 p-3.5 text-xs text-[#1E5641]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        Mode strict activé par votre direction (Anti-fraude)
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#1E5641]/90">
                        La signature du client sur l’appareil du technicien est désactivée. Après validation interne, votre chef de projet enverra au client son lien personnel sécurisé pour signer ou déposer le PV tamponné depuis son propre terminal.
                      </p>
                    </div>
                  </div>
                ) : (
                <div className="rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PenTool className="h-4 w-4 text-[#C84B31]" />
                      <div>
                        <p className="text-xs font-semibold text-[#181715]">
                          Réception & Signature tactile du client sur place
                        </p>
                        <p className="text-[11px] text-[#6E6963]">
                          Optionnel — faites signer le client directement sur l’écran (fonctionne même hors-ligne).
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant={enableClientSig ? "default" : "outline"}
                      size="sm"
                      onClick={() => setEnableClientSig((v) => !v)}
                      className={cn(
                        "h-8 rounded-[5px] text-xs",
                        enableClientSig
                          ? "bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                          : "border-[#D6D1C7] bg-white text-[#181715]"
                      )}
                    >
                      {enableClientSig ? "Masquer le pavé" : "Faire signer maintenant"}
                    </Button>
                  </div>

                  {enableClientSig && (
                    <div className="mt-4 space-y-3 border-t border-[#E3DFD7] pt-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#44403B]">
                            Nom & Prénom du signataire *
                          </Label>
                          <Input
                            value={signerName}
                            onChange={(e) => setSignerName(e.target.value)}
                            placeholder="Ex. M. Karim Tazi"
                            className="h-8 rounded-[4px] border-[#D6D1C7] bg-white text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#44403B]">
                            Fonction / Qualité *
                          </Label>
                          <Input
                            value={signerRole}
                            onChange={(e) => setSignerRole(e.target.value)}
                            placeholder="Ex. Responsable Maintenance / Site"
                            className="h-8 rounded-[4px] border-[#D6D1C7] bg-white text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#44403B]">
                            Email client (notification PV)
                          </Label>
                          <Input
                            type="email"
                            value={signerEmail}
                            onChange={(e) => setSignerEmail(e.target.value)}
                            placeholder="client@entreprise.ma (optionnel)"
                            className="h-8 rounded-[4px] border-[#D6D1C7] bg-white text-xs"
                          />
                        </div>
                        <div>
                          {gpsPosition ? (
                            <div className="flex h-8 items-center justify-between rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] px-2.5 font-mono text-[10.5px] text-[#1E5641]">
                              <span className="truncate">
                                <CheckCircle2 className="mr-1 inline h-3 w-3" />
                                GPS : {gpsPosition.latitude.toFixed(4)}, {gpsPosition.longitude.toFixed(4)}
                              </span>
                              <span className="ml-1 shrink-0">±{gpsPosition.accuracy}m</span>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleCaptureGps}
                              disabled={isLocatingGps}
                              className="h-8 w-full rounded-[4px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:border-[#C84B31]"
                            >
                              {isLocatingGps ? (
                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <LocateFixed className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                              )}
                              Certifier position GPS (opt-in)
                            </Button>
                          )}
                        </div>
                      </div>

                      {restoredSigBlob && (
                        <div className="flex items-center justify-between rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] px-3 py-1.5 text-xs text-[#1E5641]">
                          <span>Signature client restaurée depuis le brouillon hors-ligne.</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRestoredSigBlob(null);
                              setHasClientSignature(false);
                            }}
                            className="font-mono text-[10.5px] underline"
                          >
                            Refaire signer
                          </button>
                        </div>
                      )}

                      {!restoredSigBlob && (
                        <SignaturePad
                          ref={sigPadRef}
                          onChange={setHasClientSignature}
                          disabled={isSubmitting}
                        />
                      )}

                      <label className="flex cursor-pointer items-start gap-2.5 rounded-[4px] border border-[#DDD8CE] bg-white p-2.5 text-[11.5px] leading-relaxed text-[#23201D]">
                        <input
                          type="checkbox"
                          checked={consentAccepted}
                          onChange={(e) => setConsentAccepted(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E5641]"
                        />
                        <span>
                          Je confirme être habilité(e) à réceptionner la prestation décrite et accepte la consignation électronique horodatée de ce PV (Loi 43-20 & Art. 334 C. Com.).
                        </span>
                      </label>
                    </div>
                  )}
                </div>
                )
              ) : (
                <div className="flex items-center gap-2 rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE] px-3 py-2 text-xs text-[#1E5641]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Signature client déjà enregistrée ({existingReport.client_signer_name}).
                  </span>
                </div>
              )}

              {/* Aperçu de la synthèse exécutive avant soumission */}
              <div className="rounded-[5px] border border-[#ECC6BC] border-l-4 border-l-[#C84B31] bg-[#FBF1EE]/70 p-4">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#B43622]">
                  Aperçu de la synthèse exécutive
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#23201D]">
                  {executivePreview}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-3 font-mono text-[11px] text-[#6E6963]">
                  <span>Temps : {timeSpent || "—"} h</span>
                  {(arrivalTime || departureTime) && (
                    <>
                      <span>·</span>
                      <span>
                        Site : {arrivalTime || "—"} → {departureTime || "—"}
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span>Relevés : {technicalReadings.length}</span>
                  <span>·</span>
                  <span>Qualité : {formatQualityLabel(quality)}</span>
                  <span>·</span>
                  <span>Livraison : {DELIVERY_META[deliveryStatus].shortLabel}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE6] bg-[#FAF9F6] px-6 py-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => (step > 1 ? setStep((s) => s - 1) : onOpenChange(false))}
            disabled={isSubmitting}
            className="rounded-[5px] border-[#D6D1C7] bg-white text-xs"
          >
            {step > 1 ? (
              <>
                <ChevronLeft className="mr-1 h-4 w-4" />
                Précédent
              </>
            ) : (
              "Annuler"
            )}
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {!existingReport && step === 3 && isOnline && (
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveOfflineExplicit}
                disabled={isSubmitting}
                className="rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#44403B] hover:border-[#181715]"
                title="Conserver photos, signature et saisie sur l'appareil pour envoyer plus tard"
              >
                <HardDriveDownload className="mr-1.5 h-3.5 w-3.5 text-[#9A5B13]" />
                Garder hors-ligne
              </Button>
            )}

            {step < 3 ? (
              <Button
                type="button"
                onClick={handleNext}
                className="rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
              >
                Étape suivante
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            ) : !isOnline ? (
              <Button
                type="button"
                onClick={handleSaveOfflineExplicit}
                disabled={isSubmitting}
                className="rounded-[5px] bg-[#9A5B13] text-xs font-medium text-[#F6F4EF] hover:bg-[#7D490E]"
              >
                <WifiOff className="mr-1.5 h-3.5 w-3.5" />
                Sauvegarder hors-ligne (photos incluses)
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
              >
                {isSubmitting ? (
                  <>
                    <span className="mr-2 inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Enregistrement…
                  </>
                ) : (
                  <>
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                    {existingReport ? "Resoumettre le PV" : "Soumettre et terminer la tâche"}
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TaskReportDialog;
