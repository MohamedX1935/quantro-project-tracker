import { useState, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Building2,
  Plus,
  Search,
  ArrowUpRight,
  Users,
  Power,
  CheckCircle2,
  Loader2,
  CloudOff,
} from "lucide-react";
import {
  useOrganization,
  type Organization,
  type OrganizationPlan,
} from "@/contexts/OrganizationContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { passwordProblem, PASSWORD_MIN_LENGTH } from "@/lib/validators";

const PLAN_PRICES_MAD: Record<OrganizationPlan, number> = {
  starter: 990,
  pro: 1990,
  enterprise: 3990,
};

const PLAN_DEFAULTS: Record<OrganizationPlan, { label: string; maxUsers: number; priceLabel: string }> = {
  starter: { label: "Starter (≤ 8 util.)", maxUsers: 8, priceLabel: "990 DH HT/m" },
  pro: { label: "Pro (≤ 25 util.)", maxUsers: 25, priceLabel: "1 990 DH HT/m" },
  enterprise: { label: "Entreprise PME (≤ 60 util.)", maxUsers: 60, priceLabel: "3 990 DH HT/m" },
};

interface OrganizationsManagerProps {
  onSwitchedOrganization?: () => void;
}

const OrganizationsManager = ({ onSwitchedOrganization }: OrganizationsManagerProps) => {
  const { organizations, provisionOrganization, updateOrganization } = useOrganization();
  const { allUsers, activeOrgId, setActiveOrgId } = useAuth();

  const [searchTerm, setSearchTerm] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  // Mot de passe temporaire du dirigeant initial : affiché une seule fois.
  const [issuedAdminPassword, setIssuedAdminPassword] = useState<{ username: string; password: string } | null>(null);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [editPlan, setEditPlan] = useState<OrganizationPlan>("pro");
  const [editMaxUsers, setEditMaxUsers] = useState("25");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [newOrg, setNewOrg] = useState({
    name: "",
    legalName: "",
    plan: "pro" as OrganizationPlan,
    maxUsers: 25,
    brandColor: "#C84B31",
    ice: "",
    rc: "",
    address: "",
    phone: "",
    adminFirstName: "",
    adminLastName: "",
    adminUsername: "",
    adminEmail: "",
    adminPassword: "",
  });

  const userCountsByOrg = useMemo(() => {
    const map: Record<string, number> = {};
    for (const u of allUsers) {
      if (u.role === "root" || !u.organizationId) continue;
      map[u.organizationId] = (map[u.organizationId] || 0) + 1;
    }
    return map;
  }, [allUsers]);

  const activeOrgsCount = useMemo(
    () => organizations.filter((o) => o.is_active).length,
    [organizations]
  );

  const estimatedMrrMad = useMemo(
    () =>
      organizations
        .filter((o) => o.is_active)
        .reduce((sum, o) => sum + (PLAN_PRICES_MAD[o.plan] || 1990), 0),
    [organizations]
  );

  const totalClientUsers = useMemo(
    () => allUsers.filter((u) => u.role !== "root").length,
    [allUsers]
  );

  const filteredOrgs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return organizations;
    return organizations.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.legal_name?.toLowerCase().includes(q) ?? false) ||
        (o.ice?.toLowerCase().includes(q) ?? false) ||
        (o.rc?.toLowerCase().includes(q) ?? false)
    );
  }, [organizations, searchTerm]);

  const handlePlanChangeInCreate = (plan: OrganizationPlan) => {
    setNewOrg((prev) => ({
      ...prev,
      plan,
      maxUsers: PLAN_DEFAULTS[plan].maxUsers,
    }));
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError("");

    if (!newOrg.name.trim()) {
      setCreateError("Le nom de l'entreprise cliente est obligatoire.");
      return;
    }

    const hasAdmin = Boolean(newOrg.adminUsername.trim() || newOrg.adminPassword.trim());
    if (hasAdmin && !newOrg.adminUsername.trim()) {
      setCreateError("Pour créer le compte dirigeant initial, renseignez son identifiant.");
      return;
    }
    const adminPwdProblem = newOrg.adminPassword ? passwordProblem(newOrg.adminPassword) : null;
    if (hasAdmin && adminPwdProblem) {
      setCreateError(adminPwdProblem);
      return;
    }

    setIsCreating(true);
    const res = await provisionOrganization({
      org: {
        name: newOrg.name.trim(),
        legalName: newOrg.legalName.trim() || undefined,
        plan: newOrg.plan,
        maxUsers: Number(newOrg.maxUsers) || PLAN_DEFAULTS[newOrg.plan].maxUsers,
        brandColor: newOrg.brandColor,
        ice: newOrg.ice.trim() || undefined,
        rc: newOrg.rc.trim() || undefined,
        address: newOrg.address.trim() || undefined,
        phone: newOrg.phone.trim() || undefined,
      },
      firstAdmin: hasAdmin
        ? {
            username: newOrg.adminUsername.trim(),
            password: newOrg.adminPassword || undefined,
            email: newOrg.adminEmail.trim() || undefined,
            firstName: newOrg.adminFirstName.trim() || undefined,
            lastName: newOrg.adminLastName.trim() || undefined,
          }
        : undefined,
    });
    setIsCreating(false);

    if (!res.success) {
      setCreateError(res.error || "Impossible de provisionner l'entreprise.");
      return;
    }

    if (res.temporaryPassword) {
      setIssuedAdminPassword({ username: newOrg.adminUsername.trim(), password: res.temporaryPassword });
    }

    toast({
      title: "PME cliente créée",
      description: `L'espace « ${newOrg.name} » est prêt${hasAdmin ? ` avec le compte dirigeant @${newOrg.adminUsername}` : ""}.`,
    });

    if (res.organization) {
      setActiveOrgId(res.organization.id);
    }

    setNewOrg({
      name: "",
      legalName: "",
      plan: "pro",
      maxUsers: 25,
      brandColor: "#C84B31",
      ice: "",
      rc: "",
      address: "",
      phone: "",
      adminFirstName: "",
      adminLastName: "",
      adminUsername: "",
      adminEmail: "",
      adminPassword: "",
    });
    setIsCreateOpen(false);
  };

  const handleToggleActive = async (org: Organization) => {
    const next = !org.is_active;
    const ok = await updateOrganization(org.id, { is_active: next });
    if (ok) {
      toast({
        title: next ? "Entreprise réactivée" : "Entreprise suspendue",
        description: `Le statut de « ${org.name} » a été mis à jour.`,
      });
    }
  };

  const handleToggleOffline = async (org: Organization) => {
    const next = !org.offline_enabled;
    const ok = await updateOrganization(org.id, { offline_enabled: next });
    if (ok) {
      toast({
        title: next ? "Mode hors ligne activé" : "Mode hors ligne désactivé",
        description: next
          ? `Les équipes de « ${org.name} » peuvent travailler sans réseau (14 jours après la dernière synchro).`
          : `Les données hors ligne de « ${org.name} » seront retirées des appareils à leur prochaine connexion.`,
      });
    }
  };

  const handleOpenEditPlan = (org: Organization) => {
    setEditingOrg(org);
    setEditPlan(org.plan);
    setEditMaxUsers(String(org.max_users));
  };

  const handleSaveEditPlan = async () => {
    if (!editingOrg) return;
    setIsSavingEdit(true);
    const ok = await updateOrganization(editingOrg.id, {
      plan: editPlan,
      max_users: Math.max(1, parseInt(editMaxUsers, 10) || PLAN_DEFAULTS[editPlan].maxUsers),
    });
    setIsSavingEdit(false);
    if (ok) {
      toast({
        title: "Forfait mis à jour",
        description: `Forfait et quota enregistrés pour « ${editingOrg.name} ».`,
      });
      setEditingOrg(null);
    }
  };

  const handleSwitchToOrg = (org: Organization) => {
    setActiveOrgId(org.id);
    toast({
      title: `Espace actif : ${org.name}`,
      description: "Le tableau de bord, les projets et la marque blanche affichent désormais cette PME.",
    });
    onSwitchedOrganization?.();
  };

  return (
    <div className="space-y-6">
      {/* KPI SaaS Multi-Entreprises */}
      <section className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
        <div className="grid grid-cols-2 divide-y divide-[#E7E3DB] md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              PME clientes
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {organizations.length}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">{activeOrgsCount} active(s)</p>
          </div>
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              MRR théorique
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#1E5641]">
              {estimatedMrrMad.toLocaleString("fr-FR")}{" "}
              <span className="text-sm font-normal">MAD</span>
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">HT / mois (forfaits actifs)</p>
          </div>
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Comptes déployés
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {totalClientUsers}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">Chefs & techniciens</p>
          </div>
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              PME inspectée
            </p>
            <p className="mt-2 truncate font-display text-lg font-semibold text-[#C84B31]">
              {organizations.find((o) => o.id === activeOrgId)?.name || "—"}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">Contexte Super-Admin actif</p>
          </div>
        </div>
      </section>

      {/* Recherche + Provisioning */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Rechercher une PME par nom, raison sociale, ICE, RC..."
            className="h-10 rounded-[5px] border-[#D6D1C7] bg-white pl-10 text-sm"
          />
        </div>

        <Button
          onClick={() => setIsCreateOpen(true)}
          className="h-10 rounded-[5px] bg-[#181715] px-4 text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Nouvelle PME cliente (Démo / Pilote)
        </Button>
      </div>

      {/* Liste des entreprises */}
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="border-b border-[#EFECE6]">
          <CardTitle className="flex items-center gap-2 font-display text-lg text-[#181715]">
            <Building2 className="h-5 w-5 text-[#C84B31]" />
            Portefeuille d’entreprises ({filteredOrgs.length})
          </CardTitle>
          <CardDescription className="text-xs text-[#6E6963]">
            Provisionnez une PME en 30 secondes avant une démo et basculez sur son espace isolé en 1 clic.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-5">
          {filteredOrgs.map((org) => {
            const isSelected = org.id === activeOrgId;
            const usedSeats = userCountsByOrg[org.id] || 0;
            const planMeta = PLAN_DEFAULTS[org.plan] || PLAN_DEFAULTS.pro;

            return (
              <div
                key={org.id}
                className={`flex flex-col justify-between gap-4 rounded-[6px] border p-4 transition-colors lg:flex-row lg:items-center ${
                  isSelected
                    ? "border-[#C84B31] bg-[#FFFCF7]"
                    : "border-[#E3DFD7] bg-[#FAF9F6]"
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: org.brand_color || "#C84B31" }}
                    />
                    <h4 className="font-display text-base font-semibold text-[#181715]">
                      {org.name}
                    </h4>
                    <Badge className="rounded-[4px] bg-[#181715] font-mono text-[10.5px] uppercase text-[#F6F4EF] hover:bg-[#181715]">
                      {org.plan} · {planMeta.priceLabel}
                    </Badge>
                    <Badge
                      className={`rounded-[4px] border text-[10.5px] hover:bg-transparent ${
                        org.is_active
                          ? "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]"
                          : "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]"
                      }`}
                    >
                      {org.is_active ? "Actif" : "Suspendu"}
                    </Badge>
                    {org.offline_enabled && (
                      <Badge className="rounded-[4px] border border-[#D6D1C7] bg-[#F6F4EF] text-[10.5px] text-[#181715] hover:bg-[#F6F4EF]">
                        Hors ligne
                      </Badge>
                    )}
                    {isSelected && (
                      <Badge className="rounded-[4px] border border-[#ECC6BC] bg-[#FBF1EE] text-[10.5px] text-[#C84B31] hover:bg-[#FBF1EE]">
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        Espace inspecté
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6E6963]">
                    <span className="flex items-center gap-1 font-mono-num">
                      <Users className="h-3.5 w-3.5 text-[#8E8982]" />
                      {usedSeats} / {org.max_users} utilisateurs
                    </span>
                    {org.ice && <span className="font-mono">ICE : {org.ice}</span>}
                    {org.rc && <span>RC : {org.rc}</span>}
                    {org.address && <span className="truncate">{org.address}</span>}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenEditPlan(org)}
                    className="h-8 rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                  >
                    Forfait / Quota
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleActive(org)}
                    className="h-8 rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                  >
                    <Power className="mr-1.5 h-3.5 w-3.5" />
                    {org.is_active ? "Suspendre" : "Activer"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleOffline(org)}
                    aria-pressed={Boolean(org.offline_enabled)}
                    className="h-8 rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                  >
                    <CloudOff className="mr-1.5 h-3.5 w-3.5" />
                    {org.offline_enabled ? "Couper le hors ligne" : "Activer le hors ligne"}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleSwitchToOrg(org)}
                    className="h-8 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
                  >
                    Ouvrir cet espace
                    <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Modale Création PME + 1er Dirigeant */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-2xl">
          <DialogHeader className="border-b border-[#EFECE6] pb-3">
            <DialogTitle className="font-display text-xl text-[#181715]">
              Provisionner une nouvelle PME cliente
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6963]">
              Créez l’espace isolé de l’entreprise, ses mentions légales marocaines et son premier compte Dirigeant en une seule opération.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleProvision} className="space-y-5 py-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Nom commercial PME *
                </Label>
                <Input
                  value={newOrg.name}
                  onChange={(e) => setNewOrg((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ex. Maghreb Solaire EPC"
                  required
                  className="rounded-[5px] border-[#D6D1C7]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Raison sociale
                </Label>
                <Input
                  value={newOrg.legalName}
                  onChange={(e) => setNewOrg((p) => ({ ...p, legalName: e.target.value }))}
                  placeholder="Ex. MAGHREB SOLAIRE SARL"
                  className="rounded-[5px] border-[#D6D1C7]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Forfait SaaS
                </Label>
                <Select
                  value={newOrg.plan}
                  onValueChange={(v) => handlePlanChangeInCreate(v as OrganizationPlan)}
                >
                  <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="starter">Starter — 990 DH HT/m (8 util.)</SelectItem>
                    <SelectItem value="pro">Pro — 1 990 DH HT/m (25 util.)</SelectItem>
                    <SelectItem value="enterprise">Entreprise PME — 3 990 DH HT/m (60 util.)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Quota max
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={newOrg.maxUsers}
                    onChange={(e) =>
                      setNewOrg((p) => ({ ...p, maxUsers: parseInt(e.target.value, 10) || 1 }))
                    }
                    className="rounded-[5px] border-[#D6D1C7] font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Couleur marque
                  </Label>
                  <div className="flex h-10 items-center gap-2 rounded-[5px] border border-[#D6D1C7] px-2">
                    <input
                      type="color"
                      value={newOrg.brandColor}
                      onChange={(e) => setNewOrg((p) => ({ ...p, brandColor: e.target.value }))}
                      className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-xs">{newOrg.brandColor}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  ICE (optionnel)
                </Label>
                <Input
                  value={newOrg.ice}
                  onChange={(e) => setNewOrg((p) => ({ ...p, ice: e.target.value }))}
                  placeholder="0015..."
                  className="rounded-[5px] border-[#D6D1C7] font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  RC & Ville (optionnel)
                </Label>
                <Input
                  value={newOrg.rc}
                  onChange={(e) => setNewOrg((p) => ({ ...p, rc: e.target.value }))}
                  placeholder="Ex. 419283 — Rabat"
                  className="rounded-[5px] border-[#D6D1C7]"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                  Adresse / Ville
                </Label>
                <Input
                  value={newOrg.address}
                  onChange={(e) => setNewOrg((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Ex. Quartier Industriel Sapino — Nouaceur, Casablanca"
                  className="rounded-[5px] border-[#D6D1C7]"
                />
              </div>
            </div>

            {/* Compte Dirigeant initial */}
            <div className="space-y-3 rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-4">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#181715]">
                Compte Dirigeant / Chef de projet initial (optionnel)
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  value={newOrg.adminFirstName}
                  onChange={(e) => setNewOrg((p) => ({ ...p, adminFirstName: e.target.value }))}
                  placeholder="Prénom (ex. Rachid)"
                  className="rounded-[5px] border-[#D6D1C7] bg-white"
                />
                <Input
                  value={newOrg.adminLastName}
                  onChange={(e) => setNewOrg((p) => ({ ...p, adminLastName: e.target.value }))}
                  placeholder="Nom (ex. El Fassi)"
                  className="rounded-[5px] border-[#D6D1C7] bg-white"
                />
                <Input
                  value={newOrg.adminUsername}
                  onChange={(e) => setNewOrg((p) => ({ ...p, adminUsername: e.target.value }))}
                  placeholder="Identifiant (ex. rachid.elfassi)"
                  className="rounded-[5px] border-[#D6D1C7] bg-white"
                />
                <Input
                  type="password"
                  value={newOrg.adminPassword}
                  onChange={(e) => setNewOrg((p) => ({ ...p, adminPassword: e.target.value }))}
                  autoComplete="new-password"
                  placeholder={`Mot de passe (vide = temporaire, ${PASSWORD_MIN_LENGTH} car. min.)`}
                  className="rounded-[5px] border-[#D6D1C7] bg-white"
                />
                <div className="sm:col-span-2">
                  <Input
                    type="email"
                    value={newOrg.adminEmail}
                    onChange={(e) => setNewOrg((p) => ({ ...p, adminEmail: e.target.value }))}
                    placeholder="Email professionnel (optionnel)"
                    className="rounded-[5px] border-[#D6D1C7] bg-white"
                  />
                </div>
              </div>
            </div>

            {createError && (
              <Alert variant="destructive" className="rounded-[5px] border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]">
                <AlertDescription className="text-xs">{createError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter className="border-t border-[#EFECE6] pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-[5px] border-[#D6D1C7]"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={isCreating}
                className="rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
              >
                {isCreating && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Créer et basculer sur cette PME
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modale Édition Forfait / Quota */}
      <Dialog open={!!editingOrg} onOpenChange={(o) => !o && setEditingOrg(null)}>
        <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
          <DialogHeader className="border-b border-[#EFECE6] pb-3">
            <DialogTitle className="font-display text-lg text-[#181715]">
              Modifier le forfait — {editingOrg?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Forfait
              </Label>
              <Select
                value={editPlan}
                onValueChange={(v) => {
                  const p = v as OrganizationPlan;
                  setEditPlan(p);
                  setEditMaxUsers(String(PLAN_DEFAULTS[p].maxUsers));
                }}
              >
                <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="starter">Starter (990 DH HT/m)</SelectItem>
                  <SelectItem value="pro">Pro (1 990 DH HT/m)</SelectItem>
                  <SelectItem value="enterprise">Entreprise PME (3 990 DH HT/m)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Plafond d’utilisateurs autorisés
              </Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={editMaxUsers}
                onChange={(e) => setEditMaxUsers(e.target.value)}
                className="rounded-[5px] border-[#D6D1C7] font-mono"
              />
            </div>
          </div>
          <DialogFooter className="border-t border-[#EFECE6] pt-3">
            <Button
              variant="outline"
              onClick={() => setEditingOrg(null)}
              className="rounded-[5px] border-[#D6D1C7]"
            >
              Annuler
            </Button>
            <Button
              onClick={handleSaveEditPlan}
              disabled={isSavingEdit}
              className="rounded-[5px] bg-[#181715] text-xs text-[#F6F4EF] hover:bg-[#C84B31]"
            >
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!issuedAdminPassword} onOpenChange={(o) => !o && setIssuedAdminPassword(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mot de passe temporaire du dirigeant</DialogTitle>
            <DialogDescription>
              Transmettez-le par un canal sûr. Il ne sera plus affiché et devra être changé à la première connexion.
            </DialogDescription>
          </DialogHeader>
          {issuedAdminPassword && (
            <div className="flex items-center justify-between gap-3 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] px-3 py-2">
              <span className="truncate text-sm">@{issuedAdminPassword.username}</span>
              <code className="select-all font-mono text-sm">{issuedAdminPassword.password}</code>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setIssuedAdminPassword(null)}>J’ai noté</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OrganizationsManager;
