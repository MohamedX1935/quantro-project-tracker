import type { TaskReport } from "@/hooks/useTaskReports";
import { ICE_ERROR_MESSAGE, isValidIce, normalizeIce } from "@/lib/validators";
import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Building2,
  Upload,
  Check,
  Loader2,
  Palette,
  FileCheck2,
  Trash2,
  Users,
  ShieldCheck,
} from "lucide-react";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { MorphButton } from "@/components/MorphButton";

const BRAND_SWATCHES = [
  { label: "Terracotta Quantro", hex: "#C84B31" },
  { label: "Vert Pin Ingénierie", hex: "#1E5641" },
  { label: "Bleu Marine Industriel", hex: "#1D3557" },
  { label: "Ambre Solaire", hex: "#B87314" },
  { label: "Ardoise Technique", hex: "#334155" },
  { label: "Bordeaux Exécutif", hex: "#7F1D1D" },
];

const PLAN_LABELS: Record<string, { name: string; price: string }> = {
  starter: { name: "Starter PME", price: "990 MAD HT / mois" },
  pro: { name: "Pro PME", price: "1 990 MAD HT / mois" },
  enterprise: { name: "Entreprise PME", price: "3 990 MAD HT / mois" },
};

const OrganizationSettings = () => {
  const { organization, logoUrl, branding, updateOrganization, uploadOrganizationLogo } =
    useOrganization();
  const { users } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    name: "",
    legal_name: "",
    brand_color: "#C84B31",
    ice: "",
    rc: "",
    tax_id: "",
    patente: "",
    address: "",
    phone: "",
    contact_email: "",
    footer_note: "",
    reception_mode: "souple" as "souple" | "strict",
  });

  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);

  useEffect(() => {
    if (!organization) return;
    setForm({
      name: organization.name || "",
      legal_name: organization.legal_name || "",
      brand_color: organization.brand_color || "#C84B31",
      ice: organization.ice || "",
      rc: organization.rc || "",
      tax_id: organization.tax_id || "",
      patente: organization.patente || "",
      address: organization.address || "",
      phone: organization.phone || "",
      contact_email: organization.contact_email || "",
      footer_note: organization.footer_note || "",
      reception_mode: organization.reception_mode ?? "souple",
    });
  }, [organization]);

  if (!organization) {
    return (
      <div className="py-12 text-center font-mono text-xs uppercase tracking-[0.14em] text-[#6E6963]">
        Chargement des paramètres de l’entreprise...
      </div>
    );
  }

  const orgUsersCount = users.filter((u) => u.role !== "root").length;
  const planMeta = PLAN_LABELS[organization.plan] || PLAN_LABELS.pro;
  const usagePct = Math.min(100, Math.round((orgUsersCount / Math.max(1, organization.max_users)) * 100));

  const handleLogoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Format non supporté",
        description: "Veuillez sélectionner une image PNG, JPG ou WebP.",
        variant: "destructive",
      });
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      toast({
        title: "Fichier trop volumineux",
        description: "La taille du logo ne doit pas dépasser 4 Mo.",
        variant: "destructive",
      });
      return;
    }

    setIsUploadingLogo(true);
    const uploadedPath = await uploadOrganizationLogo(organization.id, file);
    setIsUploadingLogo(false);

    if (uploadedPath) {
      toast({
        title: "Logo enregistré",
        description: "Votre logo apparaîtra automatiquement sur vos exports PDF et Word.",
      });
    } else {
      toast({
        title: "Erreur d'envoi",
        description: "Impossible d'enregistrer le logo.",
        variant: "destructive",
      });
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRemoveLogo = async () => {
    setIsUploadingLogo(true);
    const ok = await updateOrganization(organization.id, { logo_path: null });
    setIsUploadingLogo(false);
    if (ok) {
      toast({
        title: "Logo retiré",
        description: "L'en-tête texte de votre entreprise sera utilisé par défaut.",
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast({
        title: "Nom obligatoire",
        description: "Le nom commercial de l'entreprise est requis.",
        variant: "destructive",
      });
      return;
    }

    const cleanHex = /^#[0-9A-Fa-f]{6}$/.test(form.brand_color.trim())
      ? form.brand_color.trim()
      : "#C84B31";

    if (!isValidIce(form.ice)) {
      toast({ title: "ICE invalide", description: ICE_ERROR_MESSAGE, variant: "destructive" });
      return;
    }

    setIsSaving(true);
    const ok = await updateOrganization(organization.id, {
      name: form.name.trim(),
      legal_name: form.legal_name.trim() || null,
      brand_color: cleanHex,
      ice: normalizeIce(form.ice),
      rc: form.rc.trim() || null,
      tax_id: form.tax_id.trim() || null,
      patente: form.patente.trim() || null,
      address: form.address.trim() || null,
      phone: form.phone.trim() || null,
      contact_email: form.contact_email.trim() || null,
      footer_note: form.footer_note.trim() || null,
      reception_mode: form.reception_mode,
    });
    setIsSaving(false);

    if (ok) {
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1400);
      toast({
        title: "Marque blanche mise à jour",
        description: "Vos coordonnées fiscales et visuelles sont actives sur tous les nouveaux exports.",
      });
    } else {
      toast({
        title: "Erreur",
        description: "Impossible d'enregistrer les modifications.",
        variant: "destructive",
      });
    }
  };

  const handleDownloadSamplePv = async () => {
    setIsGeneratingSample(true);
    try {
      const { exportReportToPdf } = await import("@/lib/reportExporters");
      const sampleReport: TaskReport = {
        id: "sample",
        reference_code: `PV-${new Date().getFullYear()}-DEMO`,
        task_id: "sample",
        employee_id: null,
        summary:
          "Mise en service complète de l'installation conformément au cahier des prescriptions techniques. Vérification des raccordements, étiquetage normalisé des équipements et essais fonctionnels contradictoires réalisés en présence du représentant du maître d'ouvrage.",
        difficulties: "Accès au local technique décalé de 45 minutes suite aux consignes de sécurité du site.",
        solutions: "Adaptation immédiate du séquencement d'équipe permettant de respecter l'heure de remise en service.",
        recommendations: "Planifier la première visite de contrôle préventif à J+90.",
        time_spent: 4.5,
        arrival_time: "08:30",
        departure_time: "13:00",
        technical_readings: [
          {
            label: "Équipement principal installé",
            reference_sn: "S/N QTR-2026-8841",
            value: "Tension 231 V · Essai nominal",
            status: "conforme",
          },
          {
            label: "Contrôle d'isolement & continuité terre",
            reference_sn: "Certificat #042",
            value: "3.8 Ω (< seuil réglementaire)",
            status: "conforme",
          },
        ],
        quality_rating: "excellent",
        delivery_status: "conforme",
        checklist: [
          { label: "Conformité au Bon de Commande & spécifications", checked: true },
          { label: "Essais de mise en service et mesures validés", checked: true },
          { label: "Étiquetage, nettoyage et remise en état des lieux", checked: true },
          { label: "Présentation au responsable site client", checked: true },
        ],
        location: form.address || "Casablanca — Site Client",
        attachments: [],
        generated_report: null,
        review_status: "valide",
        reviewed_by: null,
        reviewed_at: new Date().toISOString(),
        reviewer_comment: null,
        client_signer_name: "M. Rachid El Fassi",
        client_signer_role: "Directeur Technique Site",
        client_signer_email: "r.elfassi@atlas-industrie.ma",
        client_signature_path: null,
        client_signed_at: new Date().toISOString(),
        client_consent_accepted: true,
        signed_latitude: 33.57311,
        signed_longitude: -7.589843,
        signed_accuracy_m: 11.5,
        integrity_sha256: null,
        integrity_schema: null,
        client_signature_sha256: null,
        signature_captured_offline: false,
        sealed_at: new Date().toISOString(),
        reserve_lifted_at: null,
        reserve_lifted_by: null,
        reserve_lift_note: null,
        reserve_lift_attachment_path: null,
        reserve_lift_attachment_name: null,
        stamped_pv_path: null,
        stamped_pv_name: null,
        stamped_pv_uploaded_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        task: {
          id: "sample",
          title: "Installation, essais & recette technique sur site",
          status: "Terminé",
          closed_by_admin: true,
          deadline: new Date().toISOString().slice(0, 10),
          project: {
            id: "sample",
            name: "Déploiement Infrastructure & Mise en Conformité",
            location: "Casablanca — Zone Industrielle",
            created_by: null,
            client_name: "Groupe Industriel Atlas SA",
            client_ice: "001584920000064",
            po_number: "BC-2026-0945",
          },
        },
        employee: {
          first_name: "Équipe",
          last_name: "Technique",
          username: "technicien",
          specialty: "Ingénierie & Terrain",
        },
        reviewer: {
          first_name: "Direction",
          last_name: "Technique",
          username: "direction",
        },
      };

      const fileName = await exportReportToPdf(sampleReport, {
        organizationName: form.name.trim() || branding.organizationName,
        legalName: form.legal_name.trim() || null,
        brandColor: form.brand_color || "#C84B31",
        logoPath: organization.logo_path,
        ice: form.ice.trim() || null,
        rc: form.rc.trim() || null,
        taxId: form.tax_id.trim() || null,
        patente: form.patente.trim() || null,
        address: form.address.trim() || null,
        phone: form.phone.trim() || null,
        contactEmail: form.contact_email.trim() || null,
        footerNote: form.footer_note.trim() || null,
      });

      toast({
        title: "Aperçu PDF généré",
        description: `Le spécimen ${fileName} habillé à votre marque a été téléchargé.`,
      });
    } catch (err) {
      console.error("Sample PDF error:", err);
      toast({
        title: "Erreur",
        description: "Impossible de générer le PDF de démonstration.",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const legalFooterPreview = [
    form.legal_name || form.name,
    form.ice ? `ICE : ${form.ice}` : null,
    form.rc ? `RC : ${form.rc}` : null,
    form.tax_id ? `IF : ${form.tax_id}` : null,
    form.patente ? `TP : ${form.patente}` : null,
    form.phone ? `Tél : ${form.phone}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-6">
      {/* Bandeau Forfait & Quota */}
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="rounded-[4px] bg-[#181715] font-mono text-[11px] uppercase text-[#F6F4EF] hover:bg-[#181715]">
                {planMeta.name}
              </Badge>
              <span className="font-mono text-xs text-[#6E6963]">{planMeta.price}</span>
              <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10.5px] text-[#1E5641] hover:bg-[#EAF3EE]">
                <ShieldCheck className="mr-1 h-3 w-3" />
                Espace isolé RLS · Loi 09-08
              </Badge>
            </div>
            <p className="text-xs text-[#6E6963]">
              Vos rapports PDF, Word et Dossiers Projets portent automatiquement votre logo, vos couleurs et vos identifiants légaux marocains (ICE / RC / IF).
            </p>
          </div>

          <div className="w-full shrink-0 space-y-1.5 sm:w-64">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#181715]">
                <Users className="h-3.5 w-3.5 text-[#8E8982]" />
                Licences équipe
              </span>
              <span className="font-mono-num font-semibold text-[#181715]">
                {orgUsersCount} / {organization.max_users}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#EFECE6]">
              <div
                className="h-full transition-all"
                style={{
                  width: `${usagePct}%`,
                  backgroundColor: usagePct >= 90 ? "#B43622" : form.brand_color || "#C84B31",
                }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Formulaire principal (7 cols) */}
        <form onSubmit={handleSave} className="space-y-6 lg:col-span-7">
          <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
            <CardHeader className="border-b border-[#EFECE6] pb-3">
              <CardTitle className="flex items-center gap-2 font-display text-base text-[#181715]">
                <Palette className="h-4 w-4 text-[#C84B31]" />
                Identité visuelle (Logo & Couleur)
              </CardTitle>
              <CardDescription className="text-xs text-[#6E6963]">
                Personnalisez l’en-tête de vos livrables clients PDF et Word (.docx).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              {/* Upload Logo */}
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                <div className="flex h-20 w-36 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-dashed border-[#BDB6AA] bg-[#FAF9F6] p-2">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={form.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-center font-mono text-[10px] uppercase text-[#8E8982]">
                      Aucun logo
                    </span>
                  )}
                </div>
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoSelected}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isUploadingLogo}
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                    >
                      {isUploadingLogo ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="mr-1.5 h-3.5 w-3.5 text-[#C84B31]" />
                      )}
                      {logoUrl ? "Remplacer le logo" : "Importer votre logo"}
                    </Button>
                    {logoUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isUploadingLogo}
                        onClick={handleRemoveLogo}
                        className="rounded-[5px] border-[#E8B4A8] text-xs text-[#8F2816] hover:bg-[#FCECE9]"
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                        Retirer
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#8E8982]">
                    PNG transparent, JPG ou WebP recommandé (max 4 Mo).
                  </p>
                </div>
              </div>

              {/* Couleur d'accent */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Couleur d’accentuation des rapports
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  {BRAND_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, brand_color: sw.hex }))}
                      title={sw.label}
                      className={`flex h-8 w-8 items-center justify-center rounded-[5px] border transition-transform ${
                        form.brand_color.toUpperCase() === sw.hex
                          ? "scale-105 border-[#181715] ring-2 ring-[#181715]/20"
                          : "border-black/15"
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    >
                      {form.brand_color.toUpperCase() === sw.hex && (
                        <Check className="h-4 w-4 text-white" />
                      )}
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 rounded-[5px] border border-[#D6D1C7] bg-[#FAF9F6] px-2 py-1">
                    <input
                      type="color"
                      value={
                        /^#[0-9A-Fa-f]{6}$/.test(form.brand_color) ? form.brand_color : "#C84B31"
                      }
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, brand_color: e.target.value }))
                      }
                      className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={form.brand_color}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, brand_color: e.target.value }))
                      }
                      maxLength={7}
                      className="w-16 bg-transparent font-mono text-xs text-[#181715] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
            <CardHeader className="border-b border-[#EFECE6] pb-3">
              <CardTitle className="flex items-center gap-2 font-display text-base text-[#181715]">
                <Building2 className="h-4 w-4 text-[#C84B31]" />
                Mentions légales & fiscales marocaines (Rapprochement DAF)
              </CardTitle>
              <CardDescription className="text-xs text-[#6E6963]">
                Imprimées automatiquement dans le cartouche et le pied de page de vos PV de réception.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Nom commercial *
                  </Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Ex. Atlas Solaire Ingénierie"
                    required
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Raison sociale officielle
                  </Label>
                  <Input
                    value={form.legal_name}
                    onChange={(e) => setForm((prev) => ({ ...prev, legal_name: e.target.value }))}
                    placeholder="Ex. ATLAS SOLAIRE SARL AU"
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    ICE (15 chiffres)
                  </Label>
                  <Input
                    value={form.ice}
                    onChange={(e) => setForm((prev) => ({ ...prev, ice: e.target.value }))}
                    placeholder="001528493000081"
                    maxLength={20}
                    className="rounded-[5px] border-[#D6D1C7] font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Registre de Commerce (RC)
                  </Label>
                  <Input
                    value={form.rc}
                    onChange={(e) => setForm((prev) => ({ ...prev, rc: e.target.value }))}
                    placeholder="Ex. 584219 — Casablanca"
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Identifiant Fiscal (IF)
                  </Label>
                  <Input
                    value={form.tax_id}
                    onChange={(e) => setForm((prev) => ({ ...prev, tax_id: e.target.value }))}
                    placeholder="Ex. 52849103"
                    className="rounded-[5px] border-[#D6D1C7] font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Taxe Professionnelle (Patente)
                  </Label>
                  <Input
                    value={form.patente}
                    onChange={(e) => setForm((prev) => ({ ...prev, patente: e.target.value }))}
                    placeholder="Ex. 34291820"
                    className="rounded-[5px] border-[#D6D1C7] font-mono"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Adresse du siège social
                  </Label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Ex. Zone Industrielle Sidi Maarouf, Lot 42 — Casablanca"
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Téléphone
                  </Label>
                  <Input
                    value={form.phone}
                    onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="+212 5 22 00 00 00"
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Email de contact
                  </Label>
                  <Input
                    type="email"
                    value={form.contact_email}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, contact_email: e.target.value }))
                    }
                    placeholder="direction@entreprise.ma"
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Mention complémentaire de pied de page (optionnel)
                  </Label>
                  <Textarea
                    value={form.footer_note}
                    onChange={(e) => setForm((prev) => ({ ...prev, footer_note: e.target.value }))}
                    placeholder="Ex. Le présent procès-verbal vaut constat de service fait conformément au bon de commande associé."
                    rows={2}
                    className="rounded-[5px] border-[#D6D1C7] text-xs"
                  />
                </div>

                <fieldset className="space-y-1.5 sm:col-span-2">
                  <legend className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Levée des réserves
                  </legend>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name="reception_mode"
                      className="mt-1"
                      checked={form.reception_mode === "souple"}
                      onChange={() => setForm((prev) => ({ ...prev, reception_mode: "souple" }))}
                    />
                    <span>
                      <strong>Souple</strong> : les réserves sont levées dès que le chef de projet enregistre la correction.
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name="reception_mode"
                      className="mt-1"
                      checked={form.reception_mode === "strict"}
                      onChange={() => setForm((prev) => ({ ...prev, reception_mode: "strict" }))}
                    />
                    <span>
                      <strong>Strict</strong> : la correction reste « en attente visa client » jusqu’à la confirmation du client via son lien de réception.
                    </span>
                  </label>
                </fieldset>
              </div>

              <div className="flex justify-end border-t border-[#EFECE6] pt-4">
                <MorphButton
                  type="submit"
                  state={isSaving ? "loading" : justSaved ? "success" : "idle"}
                  loadingLabel="Enregistrement…"
                  successLabel="Marque blanche enregistrée"
                  idleIcon={<Check className="h-3.5 w-3.5" />}
                  className="rounded-[5px] bg-[#181715] px-5 text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  Enregistrer la marque blanche
                </MorphButton>
              </div>
            </CardContent>
          </Card>
        </form>

        {/* Aperçu en direct du rendu PDF Client (5 cols) */}
        <div className="space-y-4 lg:col-span-5">
          <Card className="sticky top-24 rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
            <CardHeader className="border-b border-[#EFECE6] pb-3">
              <CardTitle className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
                Aperçu en direct de vos PV PDF / Word
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              {/* Miniature fidèle du document */}
              <div className="overflow-hidden rounded-[5px] border border-[#D6D1C7] bg-white shadow-sm">
                {/* En-tête sombre + filet couleur marque */}
                <div className="bg-[#161513] p-4 text-[#F6F4EF]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {logoUrl && (
                        <div className="flex h-9 w-14 shrink-0 items-center justify-center rounded-[3px] bg-white p-1">
                          <img
                            src={logoUrl}
                            alt="Logo"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold uppercase tracking-wide text-white">
                          {form.name || "VOTRE ENTREPRISE"}
                        </p>
                        <p className="truncate font-mono text-[9.5px] uppercase tracking-wider text-[#A8A29A]">
                          PV / Rapport d’intervention technique
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[9.5px]">
                      <span
                        className="block font-semibold"
                        style={{ color: form.brand_color || "#C84B31" }}
                      >
                        QTR-2026-0001
                      </span>
                      <span className="text-[#A8A29A]">
                        {new Date().toLocaleDateString("fr-FR")}
                      </span>
                    </div>
                  </div>
                </div>
                <div
                  className="h-1 w-full"
                  style={{ backgroundColor: form.brand_color || "#C84B31" }}
                />

                {/* Corps simulé */}
                <div className="space-y-3 p-4 text-[11px]">
                  <div className="rounded-[4px] border border-[#E3DFD7] bg-[#FAF9F6] p-2.5">
                    <div className="flex justify-between text-[10px] text-[#6E6963]">
                      <span>CLIENT : <strong className="text-[#181715]">Groupe Atlas SA</strong></span>
                      <span className="font-mono">BC-2026-0945</span>
                    </div>
                    <div className="mt-1 text-[10px] text-[#6E6963]">
                      ICE CLIENT : <span className="font-mono text-[#181715]">001584920000064</span>
                    </div>
                  </div>

                  <div
                    className="rounded-[4px] border-l-4 bg-[#FAF9F6] p-2.5 text-[10.5px] text-[#2D2A26]"
                    style={{ borderLeftColor: form.brand_color || "#C84B31" }}
                  >
                    <strong>Synthèse :</strong> Intervention exécutée et vérifiée conformément au bon de commande.
                  </div>

                  {/* Pied de page légal */}
                  <div className="border-t border-[#EFECE6] pt-2.5 text-[9.5px] leading-relaxed text-[#6E6963]">
                    <p className="font-medium text-[#181715]">
                      {legalFooterPreview || "Renseignez votre ICE, RC et IF pour afficher votre pied de page légal."}
                    </p>
                    {form.address && <p>{form.address}</p>}
                    {form.footer_note && (
                      <p className="mt-1 italic text-[#8E8982]">{form.footer_note}</p>
                    )}
                  </div>
                </div>
              </div>

              <Button
                type="button"
                onClick={handleDownloadSamplePv}
                disabled={isGeneratingSample}
                className="w-full rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
              >
                {isGeneratingSample ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <FileCheck2 className="mr-1.5 h-4 w-4" />
                )}
                Télécharger un PV PDF spécimen à ma marque
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default OrganizationSettings;
