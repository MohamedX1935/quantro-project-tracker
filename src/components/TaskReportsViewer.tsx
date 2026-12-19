import { errorMessage } from "@/lib/dbErrors";
import { reportFileProblem } from "@/lib/validators";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FileText,
  Clock,
  MapPin,
  User,
  Calendar,
  Eye,
  Download,
  Image as ImageIcon,
  Search,
  CheckCircle2,
  MessageSquareWarning,
  FileSpreadsheet,
  FolderArchive,
  Pencil,
  Check,
  Loader2,
  RotateCcw,
  ArrowUpRight,
  Lock,
  PenTool,
  ShieldCheck,
  Stamp,
  Share2,
  Mail,
  Copy,
  Upload,
  Gauge,
  ClipboardCheck,
} from "lucide-react";
import {
  useTaskReports,
  type TaskReport,
  type CreateReportInput,
} from "@/hooks/useTaskReports";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/contexts/OrganizationContext";
import { ClientReceptionPanel } from "@/components/ClientReceptionPanel";
import { isReserveSettled, RESERVE_STATUS_LABELS, reserveStatus } from "@/lib/reception";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import TaskReportDialog from "@/components/TaskReportDialog";
import ClientSignatureDialog from "@/components/ClientSignatureDialog";
import LiftReservesDialog from "@/components/LiftReservesDialog";
import { READING_STATUS_META } from "@/lib/sectorPacks";
import {
  buildExecutiveSummary,
  computeScheduleVariance,
  DELIVERY_META,
  formatQualityLabel,
  formatTimeSpent,
  isImageAttachment,
  REVIEW_META,
} from "@/lib/reportFormatters";
import {
  buildClientMailtoUrl,
  buildWhatsAppShareUrl,
  exportAccountingCsv,
  isReportSealed,
} from "@/lib/probativeUtils";
import { cn } from "@/lib/utils";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

const formatPerson = (
  p?: { first_name: string | null; last_name: string | null; username: string } | null
) => {
  if (!p) return "Non identifié";
  const full = `${p.first_name || ""} ${p.last_name || ""}`.trim();
  return full || p.username;
};

const isImagePath = (nameOrPath?: string | null) => {
  if (!nameOrPath) return false;
  const lower = nameOrPath.toLowerCase();
  return [".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp"].some((ext) => lower.endsWith(ext));
};

interface TaskReportsViewerProps {
  onUpdated?: () => void;
}

const TaskReportsViewer = ({ onUpdated }: TaskReportsViewerProps) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { branding, organization } = useOrganization();
  const receptionMode = organization?.reception_mode ?? "souple";
  const isAdmin = user?.role === "admin" || user?.role === "root";
  const isRoot = user?.role === "root";
  const stampedInputRef = useRef<HTMLInputElement | null>(null);

  const {
    reports,
    isLoading,
    updateTaskReport,
    reviewTaskReport,
    recordClientSignature,
    uploadStampedPv,
    liftReportReserves,
    closeTaskFromReport,
  } = useTaskReports();

  // Périmètre Combo A + B : pour un chef, "Mes projets" par défaut ; pour root, "Tous"
  const [scope, setScope] = useState<"mine" | "all">(isRoot ? "all" : "mine");

  // Filtres
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("ALL");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("ALL");
  const [selectedReviewStatus, setSelectedReviewStatus] = useState("ALL");

  const canManageReport = (report: TaskReport) =>
    Boolean(isRoot || (user?.id && report.task?.project?.created_by === user.id));

  const canAttachProofOrSign = (report: TaskReport) =>
    Boolean(
      canManageReport(report) || (user?.id && report.employee_id === user.id)
    );

  const myProjectReportsCount = useMemo(
    () => reports.filter((r) => r.task?.project?.created_by === user?.id).length,
    [reports, user?.id]
  );

  const scopedReports = useMemo(() => {
    if (!isAdmin || isRoot || scope === "all") return reports;
    return reports.filter((r) => r.task?.project?.created_by === user?.id);
  }, [reports, isAdmin, isRoot, scope, user?.id]);

  // Modales
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [revisingReport, setRevisingReport] = useState<TaskReport | null>(null);
  const [signingReport, setSigningReport] = useState<TaskReport | null>(null);
  const [liftingReport, setLiftingReport] = useState<TaskReport | null>(null);
  const [selectedImage, setSelectedImage] = useState<{ url: string; caption: string } | null>(null);
  const [isUploadingStamp, setIsUploadingStamp] = useState(false);

  const selectedReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) ?? null,
    [reports, selectedReportId]
  );

  // Validation admin
  const [showRevisionInput, setShowRevisionInput] = useState(false);
  const [revisionComment, setRevisionComment] = useState("");
  const [isReviewing, setIsReviewing] = useState(false);

  // Export states
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  // Options de filtres extraites des rapports du périmètre actif
  const projectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of scopedReports) {
      if (r.task?.project?.id) map.set(r.task.project.id, r.task.project.name);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], "fr"));
  }, [scopedReports]);

  const employeeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of scopedReports) {
      if (r.employee_id && r.employee) {
        map.set(r.employee_id, formatPerson(r.employee));
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], "fr"));
  }, [scopedReports]);

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedReports.filter((r) => {
      if (selectedProjectId !== "ALL" && r.task?.project?.id !== selectedProjectId) {
        return false;
      }
      if (selectedEmployeeId !== "ALL" && r.employee_id !== selectedEmployeeId) {
        return false;
      }
      if (selectedReviewStatus !== "ALL" && r.review_status !== selectedReviewStatus) {
        return false;
      }
      if (!q) return true;
      return (
        (r.reference_code?.toLowerCase().includes(q) ?? false) ||
        (r.task?.title.toLowerCase().includes(q) ?? false) ||
        (r.task?.project?.name.toLowerCase().includes(q) ?? false) ||
        (r.task?.project?.client_name?.toLowerCase().includes(q) ?? false) ||
        (r.task?.project?.po_number?.toLowerCase().includes(q) ?? false) ||
        (r.client_signer_name?.toLowerCase().includes(q) ?? false) ||
        formatPerson(r.employee).toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
      );
    });
  }, [scopedReports, searchTerm, selectedProjectId, selectedEmployeeId, selectedReviewStatus]);

  // KPIs
  const totalHours = useMemo(
    () => filteredReports.reduce((acc, r) => acc + (Number(r.time_spent) || 0), 0),
    [filteredReports]
  );
  const validatedCount = useMemo(
    () => filteredReports.filter((r) => r.review_status === "valide").length,
    [filteredReports]
  );
  const clientSignedCount = useMemo(
    () => filteredReports.filter((r) => Boolean(r.client_signature_path || r.stamped_pv_path)).length,
    [filteredReports]
  );
  const pendingReviewCount = useMemo(
    () => filteredReports.filter((r) => r.review_status === "en_attente").length,
    [filteredReports]
  );

  const activeFiltersCount = [
    selectedProjectId !== "ALL",
    selectedEmployeeId !== "ALL",
    selectedReviewStatus !== "ALL",
    searchTerm.trim() !== "",
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSelectedProjectId("ALL");
    setSelectedEmployeeId("ALL");
    setSelectedReviewStatus("ALL");
    setSearchTerm("");
  };

  const handleOpenReport = (report: TaskReport) => {
    setSelectedReportId(report.id);
    setShowRevisionInput(false);
    setRevisionComment("");
    setIsReportDialogOpen(true);
  };

  const handleExportPdf = async (report: TaskReport) => {
    const key = `pdf_${report.id}`;
    setExportingKey(key);
    try {
      const { exportReportToPdf } = await import("@/lib/reportExporters");
      const fileName = await exportReportToPdf(report, branding);
      toast({
        title: isReportSealed(report) ? "PV PDF scellé téléchargé" : "Export PDF réussi",
        description: `Fichier ${fileName} généré avec certificat SHA-256.`,
      });
    } catch (err) {
      console.error("Erreur export PDF:", err);
      toast({
        title: "Erreur d'export PDF",
        description: "Impossible de générer le PDF.",
        variant: "destructive",
      });
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportDocx = async (report: TaskReport) => {
    if (isReportSealed(report)) {
      toast({
        title: "Brouillon Word verrouillé",
        description:
          "Ce PV est scellé (signé ou validé). Utilisez l'export PDF scellé pour préserver la valeur probante (Loi 43-20).",
        variant: "destructive",
      });
      return;
    }

    const key = `docx_${report.id}`;
    setExportingKey(key);
    try {
      const { exportReportToDocx } = await import("@/lib/reportExporters");
      const fileName = await exportReportToDocx(report, branding);
      toast({
        title: "Brouillon Word téléchargé",
        description: `Fichier ${fileName} téléchargé.`,
      });
    } catch (err) {
      console.error("Erreur export Word:", err);
      toast({
        title: "Export Word refusé",
        description: errorMessage(err, "Impossible de générer le document Word."),
        variant: "destructive",
      });
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportCsv = () => {
    if (filteredReports.length === 0) return;
    try {
      const fileName = exportAccountingCsv(filteredReports, branding);
      toast({
        title: "Journal comptable CSV généré",
        description: `${fileName} (${filteredReports.length} PV — prêt pour Excel, Sage ou Odoo).`,
      });
    } catch (err) {
      console.error("Erreur export CSV:", err);
      toast({
        title: "Erreur",
        description: "Impossible d'exporter le journal comptable CSV.",
        variant: "destructive",
      });
    }
  };

  const handleShareWhatsApp = (report: TaskReport) => {
    const url = buildWhatsAppShareUrl(report, branding);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleCopySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      toast({
        title: "Empreinte SHA-256 copiée",
        description: "L'empreinte d'intégrité a été copiée dans le presse-papiers.",
      });
    } catch {
      toast({
        title: "Copie impossible",
        description: sha,
      });
    }
  };

  const handleStampedFileSelected = async (
    report: TaskReport,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fileProblem = reportFileProblem(file);
    if (fileProblem) {
      toast({ title: "Fichier refusé", description: fileProblem, variant: "destructive" });
      return;
    }

    setIsUploadingStamp(true);
    try {
      await uploadStampedPv(report.id, report.task_id, file);
      toast({
        title: "PV cacheté archivé",
        description: `Le scan « ${file.name} » (cachet humide client) est désormais rattaché au dossier.`,
      });
    } catch (err) {
      toast({
        title: "Erreur d'archivage",
        description: errorMessage(err, "Impossible de joindre le PV cacheté."),
        variant: "destructive",
      });
    } finally {
      setIsUploadingStamp(false);
    }
  };

  const handleExportConsolidatedProject = async () => {
    if (selectedProjectId === "ALL" || filteredReports.length === 0) return;
    const projName =
      projectOptions.find(([id]) => id === selectedProjectId)?.[1] || "Projet";
    setExportingKey("consolidated");
    try {
      const { exportConsolidatedProjectPdf } = await import("@/lib/reportExporters");
      const fileName = await exportConsolidatedProjectPdf(projName, filteredReports, branding);
      toast({
        title: "Dossier projet généré",
        description: `${fileName} (${filteredReports.length} rapport(s) consolidé(s)).`,
      });
    } catch (err) {
      console.error("Erreur export dossier projet:", err);
      toast({
        title: "Erreur",
        description: "Impossible de générer le dossier consolidé.",
        variant: "destructive",
      });
    } finally {
      setExportingKey(null);
    }
  };

  const handleDownloadAttachment = async (filePath: string, fileName: string) => {
    try {
      const { data, error } = await supabase.storage
        .from("task-reports")
        .download(filePath);
      if (error || !data) throw error ?? new Error("Téléchargement impossible");
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible de télécharger la pièce jointe.",
        variant: "destructive",
      });
    }
  };

  const handlePreviewImage = async (filePath: string, caption: string) => {
    try {
      const { data, error } = await supabase.storage
        .from("task-reports")
        .createSignedUrl(filePath, 3600);
      if (error || !data?.signedUrl) throw error ?? new Error("URL signée indisponible");
      setSelectedImage({ url: data.signedUrl, caption });
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible d'afficher l'aperçu de l'image.",
        variant: "destructive",
      });
    }
  };

  const handleGoToTask = (report: TaskReport) => {
    const projectId = report.task?.project?.id;
    const taskId = report.task?.id || report.task_id;
    if (!projectId || !taskId) return;
    setIsReportDialogOpen(false);
    navigate(`/project/${projectId}?tab=tasks&taskId=${taskId}&from=reports`);
  };

  const handleApproveReport = async (report: TaskReport, closeTaskToo: boolean) => {
    setIsReviewing(true);
    const ok = await reviewTaskReport(report.id, "valide", undefined, {
      taskId: report.task_id,
      closeTask: closeTaskToo,
    });
    setIsReviewing(false);
    if (ok) {
      onUpdated?.();
      toast({
        title: closeTaskToo ? "PV validé, scellé & tâche clôturée" : "PV validé & scellé",
        description: closeTaskToo
          ? `Le rapport ${report.reference_code || ""} porte le visa direction (SHA-256) et la tâche est clôturée.`
          : `Le rapport ${report.reference_code || ""} porte désormais le visa de la direction.`,
      });
    }
    // En cas d'échec, le message précis est déjà affiché par useTaskReports
  };

  const handleCloseTaskOnly = async (report: TaskReport) => {
    setIsReviewing(true);
    const ok = await closeTaskFromReport(report.task_id);
    setIsReviewing(false);
    if (ok) {
      onUpdated?.();
      toast({
        title: "Tâche clôturée",
        description: `La tâche « ${report.task?.title || ""} » a été clôturée.`,
      });
    }
    // En cas d'échec, le message précis est déjà affiché par useTaskReports
  };

  const handleRequestRevision = async (report: TaskReport) => {
    if (!revisionComment.trim()) {
      toast({
        title: "Commentaire requis",
        description: "Indiquez au collaborateur ce qu'il doit compléter.",
        variant: "destructive",
      });
      return;
    }
    setIsReviewing(true);
    const ok = await reviewTaskReport(report.id, "revision_demandee", revisionComment, {
      taskId: report.task_id,
    });
    setIsReviewing(false);
    if (ok) {
      onUpdated?.();
      toast({
        title: "Complément demandé",
        description: "Le collaborateur peut désormais réviser et resoumettre son rapport.",
      });
      setShowRevisionInput(false);
      setRevisionComment("");
    }
  };

  const handleResubmitRevision = async (
    payload: CreateReportInput,
    existingReportId?: string
  ) => {
    if (!existingReportId) return;
    await updateTaskReport(existingReportId, payload);
    toast({
      title: "Rapport mis à jour",
      description: "Vos compléments ont été soumis pour une nouvelle validation.",
    });
    setRevisingReport(null);
  };

  if (isLoading) {
    return (
      <LoadingSkeleton label="Chargement des rapports…" />
    );
  }

  return (
    <div className="space-y-6">
      {/* Barre supérieure : Périmètre (Combo A+B) + Export Comptable CSV (Loi 69-21) */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!isRoot ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-[5px] border border-[#DDD8CE] bg-[#EFECE6] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setScope("mine");
                    setSelectedProjectId("ALL");
                  }}
                  className={`rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
                    scope === "mine"
                      ? "bg-white text-[#181715]"
                      : "text-[#6E6963] hover:text-[#181715]"
                  }`}
                >
                  Mes projets ({myProjectReportsCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope("all");
                    setSelectedProjectId("ALL");
                  }}
                  className={`rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
                    scope === "all"
                      ? "bg-white text-[#181715]"
                      : "text-[#6E6963] hover:text-[#181715]"
                  }`}
                >
                  Tous les projets ({reports.length})
                </button>
              </div>
              {scope === "all" && (
                <span className="text-xs text-[#6E6963]">
                  Les rapports d’autres responsables sont en consultation uniquement.
                </span>
              )}
            </div>
          ) : (
            <div />
          )}

          {filteredReports.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 rounded-[5px] border-[#181715] bg-white text-xs font-medium text-[#181715] hover:bg-[#181715] hover:text-[#F6F4EF]"
              title="Exporter le journal des PV avec Date de Service Fait et échéance J+30 Loi 69-21 (Excel, Sage, Odoo)"
            >
              <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-[#1E5641]" />
              Export Comptable CSV (Loi 69-21)
            </Button>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <section className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
        <div className="grid grid-cols-2 divide-y divide-[#E7E3DB] md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Rapports affichés
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {filteredReports.length}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">sur {scopedReports.length} dans cette vue</p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Heures cumulées
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {totalHours.toFixed(1)}h
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">Temps déclaré</p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Validés & Scellés
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#1E5641]">
              {validatedCount}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">
              {clientSignedCount} réceptionné(s) client
            </p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              En attente
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#C84B31]">
              {pendingReviewCount}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">À vérifier</p>
          </div>
        </div>
      </section>

      {/* Filters + Consolidated Project Export */}
      <div className="rounded-[6px] border border-[#DDD8CE] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Rechercher par réf. (QTR-…), client, N° BC, signataire…"
              className="h-9 rounded-[5px] border-[#D6D1C7] pl-9 text-xs"
            />
          </div>

          <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
            <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] text-xs">
              <SelectValue placeholder="Tous les projets" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous les projets</SelectItem>
              {projectOptions.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {isAdmin ? (
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
              <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] text-xs">
                <SelectValue placeholder="Tous les collaborateurs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tous les collaborateurs</SelectItem>
                {employeeOptions.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="hidden lg:block" />
          )}

          <Select value={selectedReviewStatus} onValueChange={setSelectedReviewStatus}>
            <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] text-xs">
              <SelectValue placeholder="Statut validation" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous les statuts</SelectItem>
              <SelectItem value="en_attente">En attente</SelectItem>
              <SelectItem value="valide">Validés</SelectItem>
              <SelectItem value="revision_demandee">Complément demandé</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {(activeFiltersCount > 0 || (isAdmin && selectedProjectId !== "ALL" && filteredReports.length > 0)) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE6] pt-3">
            <div>
              {activeFiltersCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                  className="h-8 rounded-[5px] border-[#D6D1C7] text-xs"
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Réinitialiser les filtres
                </Button>
              )}
            </div>

            {isAdmin && selectedProjectId !== "ALL" && filteredReports.length > 0 && (
              <Button
                type="button"
                size="sm"
                onClick={handleExportConsolidatedProject}
                disabled={exportingKey === "consolidated"}
                className="h-8 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
              >
                {exportingKey === "consolidated" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderArchive className="mr-1.5 h-3.5 w-3.5" />
                )}
                Exporter dossier consolidé du projet (PDF)
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Reports List */}
      <div className="space-y-4">
        {filteredReports.map((report) => {
          const deliveryMeta = DELIVERY_META[report.delivery_status] ?? DELIVERY_META.conforme;
          const reviewMeta = REVIEW_META[report.review_status] ?? REVIEW_META.en_attente;
          const variance = computeScheduleVariance(report.task?.deadline, report.created_at);
          const empName = formatPerson(report.employee);
          const checkedCount = report.checklist.filter((c) => c.checked).length;
          const sealed = isReportSealed(report);

          return (
            <Card
              key={report.id}
              className={cn(
                "rounded-[6px] border bg-white shadow-none transition-colors hover:border-[#181715]",
                report.review_status === "revision_demandee"
                  ? "border-[#E8B4A8] border-l-4 border-l-[#C84B31]"
                  : report.review_status === "valide"
                  ? "border-[#DDD8CE] border-l-4 border-l-[#1E5641]"
                  : "border-[#DDD8CE]"
              )}
            >
              <CardHeader className="pb-3">
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {report.reference_code && (
                        <span className="rounded-[4px] bg-[#181715] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F6F4EF]">
                          {report.reference_code}
                        </span>
                      )}
                      <CardTitle className="font-display text-base font-semibold text-[#181715]">
                        {report.task?.title}
                      </CardTitle>
                      <Badge
                        className={cn(
                          "rounded-[4px] border text-[11px] font-medium hover:bg-transparent",
                          deliveryMeta.badgeClass
                        )}
                      >
                        {deliveryMeta.shortLabel}
                      </Badge>
                      {report.delivery_status === "avec_reserves" && report.reserve_lifted_at && (() => {
                        // Mode strict : la levée n'est acquise qu'après le visa du client (lien de réception)
                        const rs = reserveStatus(report, report.client_receptions ?? [], receptionMode);
                        const settled = isReserveSettled(rs);
                        return (
                          <Badge
                            className={cn(
                              "rounded-[4px] border text-[10.5px] font-medium",
                              settled
                                ? "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641] hover:bg-[#EAF3EE]"
                                : "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13] hover:bg-[#FDF4E7]"
                            )}
                          >
                            <ClipboardCheck className="mr-1 h-2.5 w-2.5" />
                            {RESERVE_STATUS_LABELS[rs]}
                          </Badge>
                        );
                      })()}
                      <Badge
                        className={cn(
                          "rounded-[4px] border text-[11px] font-medium hover:bg-transparent",
                          reviewMeta.badgeClass
                        )}
                      >
                        {reviewMeta.label}
                      </Badge>
                      {report.client_signature_path && (
                        <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10.5px] font-medium text-[#1E5641] hover:bg-[#EAF3EE]">
                          <PenTool className="mr-1 h-2.5 w-2.5" />
                          Signé client
                        </Badge>
                      )}
                      {!report.client_signature_path &&
                        report.client_receptions?.some((r) => r.purpose === "pv") && (
                          <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10.5px] font-medium text-[#1E5641] hover:bg-[#EAF3EE]">
                            <ShieldCheck className="mr-1 h-2.5 w-2.5" />
                            Réceptionné à distance
                          </Badge>
                        )}
                      {(report.stamped_pv_path ||
                        report.client_receptions?.some((r) => Boolean(r.stamped_scan_data_url))) && (
                        <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#FAF9F6] text-[10.5px] font-medium text-[#181715] hover:bg-[#FAF9F6]">
                          <Stamp className="mr-1 h-2.5 w-2.5 text-[#C84B31]" />
                          Cachet humide
                        </Badge>
                      )}
                      {sealed && (
                        <Badge className="rounded-[4px] border border-[#CBE1D5] bg-white font-mono text-[10px] font-medium text-[#1E5641] hover:bg-white">
                          <ShieldCheck className="mr-1 h-2.5 w-2.5" />
                          SHA-256
                        </Badge>
                      )}
                      {variance && (
                        <Badge
                          className={cn(
                            "rounded-[4px] border text-[10.5px] font-medium hover:bg-transparent",
                            variance.badgeClass
                          )}
                        >
                          {variance.label}
                        </Badge>
                      )}
                      {report.task?.closed_by_admin && (
                        <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#EFECE6] text-[10.5px] font-medium text-[#57534E] hover:bg-[#EFECE6]">
                          <Lock className="mr-1 h-2.5 w-2.5" />
                          Tâche clôturée
                        </Badge>
                      )}
                      {report.task?.project?.po_number && (
                        <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#FAF9F6] font-mono text-[10px] font-medium text-[#44403B] hover:bg-[#FAF9F6]">
                          {report.task.project.po_number}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6E6963]">
                      {isAdmin && report.task?.project?.id ? (
                        <button
                          type="button"
                          onClick={() => handleGoToTask(report)}
                          className="inline-flex items-center gap-1 font-medium text-[#181715] underline-offset-2 transition-colors hover:text-[#C84B31] hover:underline"
                          title="Ouvrir cette tâche dans le projet"
                        >
                          {report.task.project.name}
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      ) : (
                        <span className="font-medium text-[#181715]">
                          {report.task?.project?.name}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-[#8E8982]" />
                        {empName}
                        {report.employee?.specialty && (
                          <span className="font-mono text-[10.5px] text-[#C84B31]">
                            · {report.employee.specialty}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-1 font-mono-num">
                        <Clock className="h-3.5 w-3.5 text-[#8E8982]" />
                        {formatTimeSpent(report.time_spent)}
                        {(report.arrival_time || report.departure_time) && (
                          <span className="text-[10.5px] text-[#8E8982]">
                            ({report.arrival_time || "—"}→{report.departure_time || "—"})
                          </span>
                        )}
                      </span>
                      {report.technical_readings.length > 0 && (
                        <span className="flex items-center gap-1 font-mono text-[11px] text-[#181715]">
                          <Gauge className="h-3 w-3 text-[#C84B31]" />
                          {report.technical_readings.length} relevé(s)
                        </span>
                      )}
                      <span className="flex items-center gap-1 font-mono-num">
                        <Calendar className="h-3.5 w-3.5 text-[#8E8982]" />
                        {new Date(report.created_at).toLocaleDateString("fr-FR")}
                      </span>
                      <span>
                        Qualité : <strong>{formatQualityLabel(report.quality_rating)}</strong>
                      </span>
                      {report.checklist.length > 0 && (
                        <span className="font-mono text-[11px]">
                          Contrôle : {checkedCount}/{report.checklist.length}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {isAdmin && report.task?.project?.id && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleGoToTask(report)}
                        className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-xs text-[#181715] hover:border-[#C84B31] hover:text-[#C84B31]"
                        title="Aller directement à cette tâche dans le projet"
                      >
                        Voir la tâche
                        <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    )}

                    {receptionMode !== "strict" &&
                      !report.client_signature_path &&
                      canAttachProofOrSign(report) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSigningReport(report)}
                        className="h-8 rounded-[5px] border-[#CBE1D5] bg-[#EAF3EE] px-2.5 text-xs font-medium text-[#1E5641] hover:bg-[#D7EBE0]"
                        title="Recueillir la signature tactile du client sur place"
                      >
                        <PenTool className="mr-1.5 h-3.5 w-3.5" />
                        Signer client
                      </Button>
                    )}

                    {report.delivery_status === "avec_reserves" &&
                      !report.reserve_lifted_at &&
                      canAttachProofOrSign(report) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLiftingReport(report)}
                          className="h-8 rounded-[5px] border-[#EAD4B0] bg-[#FDF4E7] px-2.5 text-xs font-medium text-[#9A5B13] hover:bg-[#F9E8CD]"
                          title="Consigner les corrections et lever les réserves sur ce PV"
                        >
                          <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                          Lever réserves
                        </Button>
                      )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenReport(report)}
                      className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-xs text-[#181715] hover:bg-[#EFECE6]"
                    >
                      <Eye className="mr-1.5 h-3.5 w-3.5" />
                      Consulter
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleShareWhatsApp(report)}
                      className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-xs text-[#1E5641] hover:border-[#1E5641] hover:bg-[#EAF3EE]"
                      title="Partager les références du PV sur WhatsApp"
                    >
                      <Share2 className="mr-1 h-3.5 w-3.5" />
                      WhatsApp
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleExportPdf(report)}
                      disabled={exportingKey === `pdf_${report.id}`}
                      className="h-8 rounded-[5px] border-[#181715] bg-[#181715] px-2.5 text-xs text-[#F6F4EF] hover:border-[#C84B31] hover:bg-[#C84B31]"
                    >
                      {exportingKey === `pdf_${report.id}` ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      {sealed ? "PDF scellé" : "PDF"}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleExportDocx(report)}
                      disabled={sealed || exportingKey === `docx_${report.id}`}
                      title={
                        sealed
                          ? "PV scellé (Loi 43-20) : le brouillon Word éditable est verrouillé, utilisez le PDF scellé"
                          : "Télécharger en brouillon Word (.docx) éditable avant validation"
                      }
                      className={cn(
                        "h-8 rounded-[5px] px-2.5 text-xs",
                        sealed
                          ? "cursor-not-allowed border-[#E3DFD7] bg-[#FAF9F6] text-[#9A948C]"
                          : "border-[#D6D1C7] bg-white text-[#181715] hover:bg-[#EFECE6]"
                      )}
                    >
                      {exportingKey === `docx_${report.id}` ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : sealed ? (
                        <Lock className="mr-1 h-3 w-3" />
                      ) : (
                        <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Word
                    </Button>

                    {!isAdmin &&
                      report.review_status === "revision_demandee" &&
                      !report.client_signature_path && (
                        <Button
                          size="sm"
                          onClick={() => setRevisingReport(report)}
                          className="h-8 rounded-[5px] bg-[#C84B31] text-xs text-[#F6F4EF] hover:bg-[#A93A23]"
                        >
                          <Pencil className="mr-1.5 h-3.5 w-3.5" />
                          Compléter
                        </Button>
                      )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3 pt-0">
                <p className="line-clamp-2 text-sm text-[#44403B]">{report.summary}</p>

                {report.review_status === "revision_demandee" && report.reviewer_comment && (
                  <div className="rounded-[5px] border border-[#E8B4A8] bg-[#FCECE9] px-3 py-2 text-xs text-[#8F2816]">
                    <strong>Complément demandé :</strong> {report.reviewer_comment}
                  </div>
                )}

                {report.attachments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#EFECE6] pt-3">
                    <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#8E8982]">
                      Pièces ({report.attachments.length}) :
                    </span>
                    {report.attachments.map((att, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          isImageAttachment(att)
                            ? handlePreviewImage(att.path, att.caption || att.name)
                            : handleDownloadAttachment(att.path, att.name)
                        }
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E3DFD7] bg-[#FAF9F6] px-2 py-1 text-xs text-[#181715] hover:border-[#C84B31]"
                      >
                        {isImageAttachment(att) ? (
                          <ImageIcon className="h-3 w-3 text-[#C84B31]" />
                        ) : (
                          <FileText className="h-3 w-3 text-[#6E6963]" />
                        )}
                        <span className="max-w-[180px] truncate">{att.caption || att.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}

        {filteredReports.length === 0 && (
          <div className="rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-14 text-center">
            <FileText className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
            <h3 className="font-display text-base font-semibold text-[#181715]">
              Aucun rapport trouvé
            </h3>
            <p className="mt-1 text-sm text-[#6E6963]">
              {reports.length === 0
                ? "Les rapports apparaîtront ici dès qu’une tâche sera terminée."
                : "Aucun rapport ne correspond aux filtres sélectionnés."}
            </p>
          </div>
        )}
      </div>

      {/* Modale d'aperçu professionnel + Preuve contradictoire + Validation direction */}
      <Dialog open={isReportDialogOpen} onOpenChange={setIsReportDialogOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white p-0 sm:max-w-4xl">
          {selectedReport && (() => {
            const deliveryMeta =
              DELIVERY_META[selectedReport.delivery_status] ?? DELIVERY_META.conforme;
            const reviewMeta =
              REVIEW_META[selectedReport.review_status] ?? REVIEW_META.en_attente;
            const variance = computeScheduleVariance(
              selectedReport.task?.deadline,
              selectedReport.created_at
            );
            const empName = formatPerson(selectedReport.employee);
            const sealed = isReportSealed(selectedReport);
            const execSummary =
              selectedReport.generated_report?.trim() ||
              buildExecutiveSummary({
                taskTitle: selectedReport.task?.title,
                projectName: selectedReport.task?.project?.name,
                employeeName: empName,
                deliveryStatus: selectedReport.delivery_status,
                timeSpent: selectedReport.time_spent,
                qualityRating: selectedReport.quality_rating,
                difficulties: selectedReport.difficulties,
                solutions: selectedReport.solutions,
                checklist: selectedReport.checklist,
              });

            return (
              <div>
                {/* En-tête sombre Quantro */}
                <div className="border-b-2 border-[#C84B31] bg-[#161513] px-6 py-5 text-[#F6F4EF]">
                  <DialogHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#E58E7A]">
                        {selectedReport.reference_code || "RAPPORT"} ·{" "}
                        {new Date(selectedReport.created_at).toLocaleDateString("fr-FR", {
                          day: "2-digit",
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={cn("rounded-[4px] border text-[11px]", deliveryMeta.badgeClass)}>
                          {deliveryMeta.shortLabel}
                        </Badge>
                        <Badge className={cn("rounded-[4px] border text-[11px]", reviewMeta.badgeClass)}>
                          {reviewMeta.label}
                        </Badge>
                        {sealed && (
                          <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] font-mono text-[10.5px] text-[#1E5641]">
                            <ShieldCheck className="mr-1 h-3 w-3" />
                            PV SCELLÉ
                          </Badge>
                        )}
                        {selectedReport.task?.closed_by_admin && (
                          <Badge className="rounded-[4px] border border-white/20 bg-white/10 text-[11px] text-[#F6F4EF] hover:bg-white/10">
                            <Lock className="mr-1 h-3 w-3" />
                            Tâche clôturée
                          </Badge>
                        )}
                      </div>
                    </div>
                    <DialogTitle className="pt-1 font-display text-2xl text-[#F6F4EF]">
                      {selectedReport.task?.title}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-[#A8A29A]">
                      {selectedReport.task?.project?.name}
                      {selectedReport.task?.project?.client_name
                        ? ` · Client : ${selectedReport.task.project.client_name}`
                        : ""}
                      {selectedReport.task?.project?.po_number
                        ? ` · ${selectedReport.task.project.po_number}`
                        : ""}{" "}
                      · Intervenant : {empName}
                    </DialogDescription>
                  </DialogHeader>
                </div>

                {/* Corps structuré */}
                <div className="space-y-6 p-6">
                  {/* Grille métadonnées */}
                  <div className="grid grid-cols-2 gap-3 rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-4 sm:grid-cols-4">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                        Temps & Horaires site
                      </p>
                      <p className="mt-1 font-mono-num text-sm font-semibold text-[#181715]">
                        {formatTimeSpent(selectedReport.time_spent)}
                      </p>
                      {(selectedReport.arrival_time || selectedReport.departure_time) && (
                        <p className="font-mono text-[10.5px] text-[#6E6963]">
                          {selectedReport.arrival_time || "—"} → {selectedReport.departure_time || "—"}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                        Auto-évaluation
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[#181715]">
                        {formatQualityLabel(selectedReport.quality_rating)}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                        Échéance / Écart
                      </p>
                      <p className="mt-1 font-mono-num text-xs font-medium text-[#181715]">
                        {selectedReport.task?.deadline
                          ? new Date(selectedReport.task.deadline).toLocaleDateString("fr-FR")
                          : "—"}
                        {variance ? ` · ${variance.label}` : ""}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                        Site / Lieu
                      </p>
                      <p className="mt-1 flex items-center gap-1 truncate text-xs font-medium text-[#181715]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#C84B31]" />
                        {selectedReport.location ||
                          selectedReport.task?.project?.location ||
                          "Non spécifié"}
                      </p>
                    </div>
                  </div>

                  {/* Synthèse exécutive */}
                  <div className="rounded-[5px] border border-[#ECC6BC] border-l-4 border-l-[#C84B31] bg-[#FBF1EE] p-4">
                    <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#B43622]">
                      Synthèse exécutive
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#23201D]">{execSummary}</p>
                  </div>

                  {/* Résumé */}
                  <div>
                    <h4 className="mb-2 border-b border-[#EFECE6] pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                      Résumé détaillé des travaux
                    </h4>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#2D2A26]">
                      {selectedReport.summary}
                    </p>
                  </div>

                  {/* Tableau des Relevés Techniques, Mesures & Numéros de Série (Sprint 3) */}
                  {selectedReport.technical_readings.length > 0 && (
                    <div>
                      <h4 className="mb-2 flex items-center gap-1.5 border-b border-[#EFECE6] pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                        <Gauge className="h-3.5 w-3.5 text-[#C84B31]" />
                        Relevés techniques, Mesures & Équipements ({selectedReport.technical_readings.length})
                      </h4>
                      <div className="overflow-x-auto rounded-[5px] border border-[#E3DFD7]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FAF9F6] font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                            <tr className="border-b border-[#E3DFD7]">
                              <th className="px-3 py-2">Équipement / Point de mesure</th>
                              <th className="px-3 py-2">Réf. / N° Série (S/N)</th>
                              <th className="px-3 py-2">Valeur relevée</th>
                              <th className="px-3 py-2">Conformité</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFECE6] bg-white">
                            {selectedReport.technical_readings.map((rd, idx) => {
                              const stMeta = READING_STATUS_META[rd.status] ?? READING_STATUS_META.conforme;
                              return (
                                <tr key={idx}>
                                  <td className="px-3 py-2 font-medium text-[#181715]">
                                    {rd.label || "—"}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[11px] text-[#6E6963]">
                                    {rd.reference_sn || "—"}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[11px] font-semibold text-[#181715]">
                                    {rd.value || "—"}
                                  </td>
                                  <td className="px-3 py-2">
                                    <Badge
                                      className={cn(
                                        "rounded-[4px] border text-[10px] font-medium hover:bg-transparent",
                                        stMeta.badgeClass
                                      )}
                                    >
                                      {stMeta.label}
                                    </Badge>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Workflow Contradictoire de Levée de Réserves (Sprint 3) */}
                  {selectedReport.delivery_status === "avec_reserves" && (
                    <div
                      className={cn(
                        "rounded-[6px] border p-4",
                        selectedReport.reserve_lifted_at
                          ? "border-[#CBE1D5] bg-[#EAF3EE]/60"
                          : "border-[#EAD4B0] bg-[#FDF4E7]/70"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ClipboardCheck
                            className={cn(
                              "h-4 w-4",
                              selectedReport.reserve_lifted_at
                                ? "text-[#1E5641]"
                                : "text-[#9A5B13]"
                            )}
                          />
                          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                            Suivi & Procès-Verbal de Levée de Réserves
                          </h4>
                        </div>
                        {selectedReport.reserve_lifted_at ? (
                          <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#1E5641] text-[10.5px] text-white">
                            Réserves levées le{" "}
                            {new Date(selectedReport.reserve_lifted_at).toLocaleDateString("fr-FR")}
                          </Badge>
                        ) : (
                          canAttachProofOrSign(selectedReport) && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => setLiftingReport(selectedReport)}
                              className="h-8 rounded-[5px] bg-[#9A5B13] text-xs font-medium text-white hover:bg-[#7D490E]"
                            >
                              <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                              Lever les réserves maintenant
                            </Button>
                          )
                        )}
                      </div>

                      {selectedReport.reserve_lifted_at ? (
                        <div className="mt-2.5 space-y-2 text-xs text-[#23201D]">
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {selectedReport.reserve_lift_note}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-[10.5px] text-[#6E6963]">
                            <span>
                              Constaté par {formatPerson(selectedReport.reserve_lifter)} le{" "}
                              {new Date(selectedReport.reserve_lifted_at).toLocaleString("fr-FR")}
                            </span>
                            {selectedReport.reserve_lift_attachment_path && (
                              <div className="flex gap-1.5">
                                {isImagePath(
                                  selectedReport.reserve_lift_attachment_name ||
                                    selectedReport.reserve_lift_attachment_path
                                ) && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      handlePreviewImage(
                                        selectedReport.reserve_lift_attachment_path!,
                                        selectedReport.reserve_lift_attachment_name ||
                                          "Preuve de levée de réserves"
                                      )
                                    }
                                    className="h-7 rounded-[4px] border-[#CBE1D5] bg-white px-2 text-xs text-[#1E5641]"
                                  >
                                    <Eye className="mr-1 h-3 w-3" />
                                    Voir preuve
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handleDownloadAttachment(
                                      selectedReport.reserve_lift_attachment_path!,
                                      selectedReport.reserve_lift_attachment_name ||
                                        "levee_reserves"
                                    )
                                  }
                                  className="h-7 rounded-[4px] border-[#CBE1D5] bg-white px-2 text-xs text-[#1E5641]"
                                >
                                  <Download className="mr-1 h-3 w-3" />
                                  Télécharger justificatif
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-xs text-[#9A5B13]">
                          Cette prestation a été réceptionnée avec réserves. Consignez ici la reprise technique pour générer l’avenant officiel de levée de réserves sur le PDF.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Checklist */}
                  {selectedReport.checklist.length > 0 && (
                    <div>
                      <h4 className="mb-2 border-b border-[#EFECE6] pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                        Points de contrôle qualité
                      </h4>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {selectedReport.checklist.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2 rounded-[4px] border border-[#EFECE6] bg-[#FAF9F6] px-3 py-2 text-xs"
                          >
                            <span
                              className={cn(
                                "flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px]",
                                item.checked
                                  ? "bg-[#1E5641] text-white"
                                  : "border border-[#BDB6AA] bg-white"
                              )}
                            >
                              {item.checked && <Check className="h-3 w-3" />}
                            </span>
                            <span className={item.checked ? "text-[#181715]" : "text-[#8E8982]"}>
                              {item.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Tableau Difficultés ↔ Solutions */}
                  {(selectedReport.difficulties || selectedReport.solutions) && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-[5px] border border-[#EAD4B0] bg-[#FDF4E7]/50 p-4">
                        <p className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#9A5B13]">
                          Difficultés / Aléas
                        </p>
                        <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                          {selectedReport.difficulties || "Aucune difficulté signalée."}
                        </p>
                      </div>
                      <div className="rounded-[5px] border border-[#CBE1D5] bg-[#EAF3EE]/50 p-4">
                        <p className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#1E5641]">
                          Solutions apportées
                        </p>
                        <p className="whitespace-pre-wrap text-sm text-[#2D2A26]">
                          {selectedReport.solutions || "Aucune action corrective spécifique."}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Recommandations */}
                  {selectedReport.recommendations && (
                    <div>
                      <h4 className="mb-2 border-b border-[#EFECE6] pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                        Recommandations & Actions de suivi
                      </h4>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#2D2A26]">
                        {selectedReport.recommendations}
                      </p>
                    </div>
                  )}

                  {/* Pièces jointes */}
                  {selectedReport.attachments.length > 0 && (
                    <div>
                      <h4 className="mb-2 border-b border-[#EFECE6] pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                        Preuves & Documents joints ({selectedReport.attachments.length})
                      </h4>
                      <div className="space-y-2">
                        {selectedReport.attachments.map((att, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-3 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {isImageAttachment(att) ? (
                                <ImageIcon className="h-4 w-4 shrink-0 text-[#C84B31]" />
                              ) : (
                                <FileText className="h-4 w-4 shrink-0 text-[#6E6963]" />
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-[#181715]">
                                  {att.caption || att.name}
                                </p>
                                {att.caption && (
                                  <p className="truncate font-mono text-[10px] text-[#8E8982]">
                                    {att.name}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {isImageAttachment(att) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handlePreviewImage(att.path, att.caption || att.name)
                                  }
                                  className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2 text-xs"
                                >
                                  <Eye className="mr-1 h-3 w-3" />
                                  Voir
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleDownloadAttachment(att.path, att.name)}
                                className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2 text-xs"
                              >
                                <Download className="mr-1 h-3 w-3" />
                                Télécharger
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Lien de réception client (Lot 4) : chef de projet et Super-Admin uniquement */}
                  {canManageReport(selectedReport) && (
                    <ClientReceptionPanel report={selectedReport} onChanged={onUpdated} />
                  )}

                  {/* ===== DOSSIER DE PREUVE CONTRADICTOIRE, CACHET HUMIDE & DIFFUSION (SPRINT 2) ===== */}
                  <div className="space-y-4 rounded-[6px] border border-[#181715]/20 bg-[#FAF9F6] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DFD7] pb-3">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#1E5641]" />
                        <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#181715]">
                          Preuve contradictoire, Cachet Humide & Diffusion (Loi 43-20 / Art. 334)
                        </h4>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleShareWhatsApp(selectedReport)}
                          className="h-7 rounded-[4px] border-[#CBE1D5] bg-white px-2.5 text-xs font-medium text-[#1E5641] hover:bg-[#EAF3EE]"
                        >
                          <Share2 className="mr-1.5 h-3 w-3" />
                          WhatsApp
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          asChild
                          className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2.5 text-xs text-[#181715] hover:bg-[#EFECE6]"
                        >
                          <a href={buildClientMailtoUrl(selectedReport, branding)}>
                            <Mail className="mr-1.5 h-3 w-3 text-[#C84B31]" />
                            Email contradictoire
                          </a>
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {/* Carte 1 : Signature tactile client */}
                      <div className="rounded-[5px] border border-[#E3DFD7] bg-white p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6E6963]">
                            1. Signature tactile client sur site
                          </span>
                          {selectedReport.client_signature_path ? (
                            <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10px] text-[#1E5641]">
                              Signé
                            </Badge>
                          ) : (
                            <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#FAF9F6] text-[10px] text-[#6E6963]">
                              En attente
                            </Badge>
                          )}
                        </div>

                        {selectedReport.client_signature_path ? (
                          <div className="mt-2 space-y-1 text-xs">
                            <p className="font-semibold text-[#181715]">
                              {selectedReport.client_signer_name}
                              {selectedReport.client_signer_role
                                ? ` · ${selectedReport.client_signer_role}`
                                : ""}
                            </p>
                            {selectedReport.client_signed_at && (
                              <p className="font-mono text-[11px] text-[#6E6963]">
                                Horodaté le{" "}
                                {new Date(selectedReport.client_signed_at).toLocaleString("fr-FR")}
                              </p>
                            )}
                            {selectedReport.signed_latitude !== null &&
                              selectedReport.signed_longitude !== null && (
                                <p className="font-mono text-[10.5px] text-[#1E5641]">
                                  GPS : {selectedReport.signed_latitude},{" "}
                                  {selectedReport.signed_longitude} (±
                                  {selectedReport.signed_accuracy_m ?? 0} m)
                                </p>
                              )}
                            <div className="pt-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handlePreviewImage(
                                    selectedReport.client_signature_path!,
                                    `Signature client — ${selectedReport.client_signer_name || ""}`
                                  )
                                }
                                className="h-7 rounded-[4px] border-[#D6D1C7] text-xs"
                              >
                                <Eye className="mr-1 h-3 w-3" />
                                Voir le tracé de signature
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 space-y-2 text-xs text-[#6E6963]">
                            <p>
                              Faites signer le client au doigt sur smartphone ou tablette pour sceller immédiatement le PV.
                            </p>
                            {canAttachProofOrSign(selectedReport) && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => setSigningReport(selectedReport)}
                                className="h-8 rounded-[4px] bg-[#1E5641] text-xs text-[#F6F4EF] hover:bg-[#174332]"
                              >
                                <PenTool className="mr-1.5 h-3.5 w-3.5" />
                                Faire signer le client maintenant
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Carte 2 : Parcours Hybride Cachet Humide */}
                      <div className="rounded-[5px] border border-[#E3DFD7] bg-white p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6E6963]">
                            2. PV papier tamponné (Cachet humide)
                          </span>
                          {selectedReport.stamped_pv_path ? (
                            <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10px] text-[#1E5641]">
                              Archivé
                            </Badge>
                          ) : (
                            <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#FAF9F6] text-[10px] text-[#6E6963]">
                              Optionnel
                            </Badge>
                          )}
                        </div>

                        <input
                          ref={stampedInputRef}
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => handleStampedFileSelected(selectedReport, e)}
                        />

                        {selectedReport.stamped_pv_path ? (
                          <div className="mt-2 space-y-1.5 text-xs">
                            <p className="truncate font-medium text-[#181715]">
                              {selectedReport.stamped_pv_name || "PV_cachete_client"}
                            </p>
                            {selectedReport.stamped_pv_uploaded_at && (
                              <p className="font-mono text-[10.5px] text-[#6E6963]">
                                Archivé le{" "}
                                {new Date(
                                  selectedReport.stamped_pv_uploaded_at
                                ).toLocaleDateString("fr-FR")}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {isImagePath(
                                selectedReport.stamped_pv_name || selectedReport.stamped_pv_path
                              ) && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handlePreviewImage(
                                      selectedReport.stamped_pv_path!,
                                      selectedReport.stamped_pv_name || "PV cacheté"
                                    )
                                  }
                                  className="h-7 rounded-[4px] border-[#D6D1C7] px-2 text-xs"
                                >
                                  <Eye className="mr-1 h-3 w-3" />
                                  Voir
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handleDownloadAttachment(
                                    selectedReport.stamped_pv_path!,
                                    selectedReport.stamped_pv_name || "PV_cachete.pdf"
                                  )
                                }
                                className="h-7 rounded-[4px] border-[#D6D1C7] px-2 text-xs"
                              >
                                <Download className="mr-1 h-3 w-3" />
                                Télécharger
                              </Button>
                              {canAttachProofOrSign(selectedReport) && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isUploadingStamp}
                                  onClick={() => stampedInputRef.current?.click()}
                                  className="h-7 rounded-[4px] border-[#D6D1C7] px-2 text-xs"
                                >
                                  Remplacer
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 space-y-2 text-xs text-[#6E6963]">
                            <p>
                              Si la comptabilité cliente exige le tampon physique (« cachet humide »), rattachez ici la photo ou le scan du PV tamponné.
                            </p>
                            {canAttachProofOrSign(selectedReport) && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isUploadingStamp}
                                onClick={() => stampedInputRef.current?.click()}
                                className="h-8 rounded-[4px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:border-[#C84B31]"
                              >
                                {isUploadingStamp ? (
                                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Upload className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                                )}
                                Joindre le PV cacheté (scan / photo)
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bandeau SHA-256 */}
                    {selectedReport.integrity_sha256 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#DDD8CE] bg-[#F4F1EA] px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                            Empreinte cryptographique SHA-256 :
                          </span>
                          <code className="block truncate font-mono text-[11px] font-semibold text-[#181715]">
                            {selectedReport.integrity_sha256}
                          </code>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopySha(selectedReport.integrity_sha256!)}
                          className="h-7 shrink-0 rounded-[4px] border-[#D6D1C7] bg-white px-2 text-[11px]"
                        >
                          <Copy className="mr-1 h-3 w-3" />
                          Copier
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Zone Validation Direction (uniquement pour le responsable du projet ou root) */}
                  {isAdmin && canManageReport(selectedReport) && (
                    <div className="rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#181715]">
                            Visa & Clôture direction
                          </p>
                          <p className="text-xs text-[#6E6963]">
                            {selectedReport.review_status === "valide"
                              ? `Validé & scellé${selectedReport.reviewed_at ? ` le ${new Date(selectedReport.reviewed_at).toLocaleDateString("fr-FR")}` : ""} — ${selectedReport.task?.closed_by_admin ? "tâche clôturée et visa apposé sur le PDF scellé." : "visa apposé ; vous pouvez aussi clôturer la tâche ici."}`
                              : "Validez ce rapport (scellement SHA-256 + clôture en un clic) ou demandez un complément."}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {selectedReport.review_status !== "valide" && (
                            <>
                              {!selectedReport.task?.closed_by_admin ? (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={isReviewing}
                                    onClick={() => handleApproveReport(selectedReport, true)}
                                    className="h-8 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
                                  >
                                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                                    Valider, sceller & clôturer
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={isReviewing}
                                    onClick={() => handleApproveReport(selectedReport, false)}
                                    className="h-8 rounded-[5px] border-[#CBE1D5] bg-white text-xs text-[#1E5641] hover:bg-[#EAF3EE]"
                                  >
                                    Valider seul
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="sm"
                                  disabled={isReviewing}
                                  onClick={() => handleApproveReport(selectedReport, false)}
                                  className="h-8 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
                                >
                                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                                  Valider & sceller le rapport
                                </Button>
                              )}
                            </>
                          )}

                          {selectedReport.review_status === "valide" &&
                            !selectedReport.task?.closed_by_admin && (
                              <Button
                                size="sm"
                                disabled={isReviewing}
                                onClick={() => handleCloseTaskOnly(selectedReport)}
                                className="h-8 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
                              >
                                <Lock className="mr-1.5 h-3.5 w-3.5" />
                                Clôturer la tâche
                              </Button>
                            )}

                          {!selectedReport.client_signature_path && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isReviewing}
                              onClick={() => setShowRevisionInput((v) => !v)}
                              className="h-8 rounded-[5px] border-[#E8B4A8] bg-white text-xs text-[#8F2816] hover:bg-[#FCECE9]"
                            >
                              <MessageSquareWarning className="mr-1.5 h-3.5 w-3.5" />
                              Demander un complément
                            </Button>
                          )}
                        </div>
                      </div>

                      {showRevisionInput && (
                        <div className="mt-3 space-y-2 border-t border-[#E3DFD7] pt-3">
                          <Textarea
                            value={revisionComment}
                            onChange={(e) => setRevisionComment(e.target.value)}
                            placeholder="Précisez les éléments ou preuves manquantes à compléter…"
                            rows={2}
                            className="rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setShowRevisionInput(false)}
                              className="h-7 rounded-[4px] text-xs"
                            >
                              Annuler
                            </Button>
                            <Button
                              size="sm"
                              disabled={isReviewing}
                              onClick={() => handleRequestRevision(selectedReport)}
                              className="h-7 rounded-[4px] bg-[#C84B31] text-xs text-white hover:bg-[#A93A23]"
                            >
                              Envoyer la demande
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Barre d'export & accès tâche bas de modale */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE6] pt-4">
                    <div>
                      {isAdmin && selectedReport.task?.project?.id && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleGoToTask(selectedReport)}
                          className="rounded-[5px] border-[#D6D1C7] text-xs text-[#181715] hover:border-[#C84B31] hover:text-[#C84B31]"
                        >
                          Ouvrir la tâche dans le projet
                          <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleExportDocx(selectedReport)}
                        disabled={sealed || exportingKey === `docx_${selectedReport.id}`}
                        title={
                          sealed
                            ? "Brouillon Word verrouillé après scellement (Loi 43-20)"
                            : "Exporter en brouillon Word éditable"
                        }
                        className={cn(
                          "rounded-[5px] text-xs",
                          sealed
                            ? "cursor-not-allowed border-[#E3DFD7] bg-[#FAF9F6] text-[#9A948C]"
                            : "border-[#D6D1C7]"
                        )}
                      >
                        {sealed ? (
                          <Lock className="mr-1.5 h-3.5 w-3.5" />
                        ) : (
                          <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        {sealed ? "Word verrouillé (scellé)" : "Brouillon Word (.docx)"}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleExportPdf(selectedReport)}
                        disabled={exportingKey === `pdf_${selectedReport.id}`}
                        className="rounded-[5px] bg-[#181715] text-xs text-[#F6F4EF] hover:bg-[#C84B31]"
                      >
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        {sealed ? "Exporter PV PDF scellé" : "Exporter PDF entreprise"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Modale d'aperçu d'image */}
      <Dialog open={!!selectedImage} onOpenChange={(o) => !o && setSelectedImage(null)}>
        <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-base text-[#181715]">
              {selectedImage?.caption || "Aperçu de la pièce jointe"}
            </DialogTitle>
          </DialogHeader>
          {selectedImage && (
            <div className="flex justify-center">
              <img
                src={selectedImage.url}
                alt={selectedImage.caption}
                className="max-h-[70vh] max-w-full rounded-[4px] border border-[#EFECE6] object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modale de signature tactile client sur site */}
      <ClientSignatureDialog
        report={signingReport}
        open={!!signingReport}
        onOpenChange={(o) => !o && setSigningReport(null)}
        onConfirmSignature={recordClientSignature}
      />

      {/* Modale de levée de réserves contradictoire */}
      <LiftReservesDialog
        report={liftingReport}
        open={!!liftingReport}
        onOpenChange={(o) => !o && setLiftingReport(null)}
        onConfirmLift={liftReportReserves}
      />

      {/* Wizard en mode révision (côté Employé si complément demandé) */}
      <TaskReportDialog
        task={null}
        existingReport={revisingReport}
        open={!!revisingReport}
        onOpenChange={(o) => !o && setRevisingReport(null)}
        onComplete={handleResubmitRevision}
      />
    </div>
  );
};

export default TaskReportsViewer;
