import { useState, useEffect, lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  Users,
  FolderOpen,
  Calendar,
  Clock,
  FileText,
  RefreshCw,
  ArrowUpRight,
  CheckSquare,
  ShieldCheck,
  Palette,
  Building2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useSafeLogout } from "@/hooks/useSafeLogout";
import { useAdminStats } from "@/hooks/useAdminStats";
import { AppShell, type NavItem } from "@/components/AppShell";

import { SectionFallback } from "@/components/SectionFallback";
import { importWithReload } from "@/lib/pwa";

// Chaque onglet est chargé à la demande : le premier affichage ne télécharge que l'écran utile.
const ProjectsOverview = lazy(importWithReload(() => import("@/components/ProjectsOverview")));
const TeamDashboard = lazy(importWithReload(() => import("@/components/TeamDashboard")));
const UserManagement = lazy(importWithReload(() => import("@/components/UserManagement")));
const ExtensionRequestsManager = lazy(importWithReload(() => import("@/components/ExtensionRequestsManager")));
const TaskReportsViewer = lazy(importWithReload(() => import("@/components/TaskReportsViewer")));
const EmployeeTasks = lazy(importWithReload(() => import("@/components/EmployeeTasks")));
const WeeklyPlanning = lazy(importWithReload(() => import("@/components/WeeklyPlanning")));
const OrganizationSettings = lazy(importWithReload(() => import("@/components/OrganizationSettings")));
const OrganizationsManager = lazy(importWithReload(() => import("@/components/OrganizationsManager")));

const SECTION_META: Record<string, { title: string; subtitle: string }> = {
  dashboard: {
    title: "Vue d’ensemble",
    subtitle: "Indicateurs opérationnels et état des chantiers en cours",
  },
  projects: {
    title: "Projets",
    subtitle: "Portefeuille de projets, échéances et équipes assignées",
  },
  planning: {
    title: "Planning",
    subtitle: "Vue jour, semaine et mois des échéances par collaborateur et projet",
  },
  team: {
    title: "Équipe",
    subtitle: "Suivi d’activité et charge de travail des collaborateurs",
  },
  extensions: {
    title: "Demandes de prolongation",
    subtitle: "Arbitrage des demandes de report d’échéance",
  },
  reports: {
    title: "Procès-verbaux & Rapports",
    subtitle: "PV d’intervention contradictoires, signatures client, scellement SHA-256 et export comptable Loi 69-21",
  },
  users: {
    title: "Comptes & Accès",
    subtitle: "Gestion des comptes chefs de projet et collaborateurs dans le quota de votre forfait",
  },
  branding: {
    title: "Entreprise & Marque blanche",
    subtitle: "Logo, couleur de marque et mentions légales marocaines (ICE, RC, IF) sur vos PV PDF et Word",
  },
  organizations: {
    title: "Portefeuille PME clientes",
    subtitle: "Console Super-Admin : provisioning en 30s, forfaits MAD et espaces multi-entreprises",
  },
};

const EMPLOYEE_META: Record<string, { title: string; subtitle: string }> = {
  tasks: {
    title: "Mes tâches",
    subtitle: "Missions en cours, échéances et comptes rendus à soumettre",
  },
  extensions: {
    title: "Mes demandes de prolongation",
    subtitle: "Suivi des reports d’échéance demandés à la direction",
  },
  reports: {
    title: "Mes rapports",
    subtitle: "Historique de vos comptes rendus de fin de tâche",
  },
};

const VALID_ADMIN_TABS = [
  "dashboard",
  "projects",
  "planning",
  "team",
  "extensions",
  "reports",
  "users",
  "branding",
  "organizations",
] as const;
const VALID_EMPLOYEE_TABS = ["tasks", "extensions", "reports"] as const;

const Index = () => {
  const { user } = useAuth();
  const { requestLogout, logoutDialog } = useSafeLogout();
  const { stats, isLoading: statsLoading, refreshStats } = useAdminStats();
  const [searchParams, setSearchParams] = useSearchParams();
  const [lastUpdated, setLastUpdated] = useState(() => new Date());

  const tabParam = searchParams.get("tab");
  const activeTab =
    tabParam && (VALID_ADMIN_TABS as readonly string[]).includes(tabParam)
      ? tabParam
      : "dashboard";
  const employeeTab: "tasks" | "extensions" | "reports" =
    tabParam && (VALID_EMPLOYEE_TABS as readonly string[]).includes(tabParam)
      ? (tabParam as "tasks" | "extensions" | "reports")
      : "tasks";

  const setActiveTab = (tab: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "dashboard") {
          next.delete("tab");
        } else {
          next.set("tab", tab);
        }
        return next;
      },
      { replace: true }
    );
  };

  const setEmployeeTab = (tab: "tasks" | "extensions" | "reports") => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "tasks") {
          next.delete("tab");
        } else {
          next.set("tab", tab);
        }
        return next;
      },
      { replace: true }
    );
  };

  // Auto-refresh stats every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      refreshStats();
      setLastUpdated(new Date());
    }, 30000);

    return () => clearInterval(interval);
  }, [refreshStats]);

  if (!user) {
    return null;
  }

  const isAdmin = user.role === "admin" || user.role === "root";

  if (!isAdmin) {
    const employeeNav: NavItem[] = [
      { id: "tasks", label: "Mes tâches", icon: CheckSquare },
      { id: "extensions", label: "Prolongations", icon: Clock },
      {
        id: "reports",
        label: "Mes rapports",
        icon: FileText,
        badge: stats.employeeRevisionReports,
      },
    ];
    const meta = EMPLOYEE_META[employeeTab];

    return (
      <AppShell
        user={user}
        onLogout={requestLogout}
        navItems={employeeNav}
        activeNavId={employeeTab}
        onSelectNav={(id) => setEmployeeTab(id as "tasks" | "extensions" | "reports")}
        pageTitle={meta.title}
        pageSubtitle={meta.subtitle}
      >
        <Suspense fallback={<SectionFallback />}>
          <EmployeeTasks controlledTab={employeeTab} onTabChange={setEmployeeTab} />
        </Suspense>
        {logoutDialog}
      </AppShell>
    );
  }

  const adminNav: NavItem[] = [
    { id: "dashboard", label: "Vue d’ensemble", icon: LayoutDashboard },
    { id: "projects", label: "Projets", icon: FolderOpen },
    { id: "planning", label: "Planning", icon: Calendar },
    { id: "team", label: "Équipe", icon: Users },
    {
      id: "extensions",
      label: "Prolongations",
      icon: Clock,
      badge: stats.pendingExtensionRequests,
    },
    {
      id: "reports",
      label: "Rapports",
      icon: FileText,
      badge: stats.pendingReports,
    },
    { id: "users", label: "Comptes", icon: ShieldCheck },
    { id: "branding", label: "Marque blanche", icon: Palette },
  ];

  if (user.role === "root") {
    adminNav.push({ id: "organizations", label: "PME clientes", icon: Building2 });
  }

  const meta = SECTION_META[activeTab] ?? SECTION_META.dashboard;
  const remainingTasks = Math.max(0, stats.totalTasks - stats.completedTasks);

  const handleManualRefresh = () => {
    refreshStats();
    setLastUpdated(new Date());
  };

  return (
    <AppShell
      user={user}
      onLogout={requestLogout}
      navItems={adminNav}
      activeNavId={activeTab}
      onSelectNav={setActiveTab}
      pageTitle={meta.title}
      pageSubtitle={meta.subtitle}
      headerActions={
        activeTab === "dashboard" ? (
          <Button
            variant="outline"
            size="sm"
            onClick={handleManualRefresh}
            disabled={statsLoading}
            className="h-8 rounded-[5px] border-[#DDD8CE] bg-white px-3 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${statsLoading ? "animate-spin" : ""}`} />
            Actualiser
          </Button>
        ) : null
      }
    >
      {activeTab === "dashboard" && (
        <div className="space-y-8">
          {/* Swiss Architectural Metric Strip — single crisp container divided by 1px hairlines */}
          <section className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
            <div className="grid grid-cols-1 divide-y divide-[#E7E3DB] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              <div className="p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
                  Projets actifs
                </p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-mono-num text-4xl font-semibold text-[#181715]">
                    {stats.activeProjects}
                  </span>
                  <span className="font-mono-num text-xs text-[#8E8982]">
                    / {stats.totalProjects} au total
                  </span>
                </div>
              </div>

              <div className="p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
                  Tâches terminées
                </p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-mono-num text-4xl font-semibold text-[#1E5641]">
                    {stats.completedTasks}
                  </span>
                  <span className="font-mono-num text-xs text-[#8E8982]">
                    / {stats.totalTasks} tâches
                  </span>
                </div>
              </div>

              <div className="p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
                  Employés actifs
                </p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-mono-num text-4xl font-semibold text-[#181715]">
                    {stats.activeEmployees}
                  </span>
                  <span className="font-mono-num text-xs text-[#8E8982]">
                    / {stats.totalEmployees} inscrits
                  </span>
                </div>
              </div>

              <div className="p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
                  Taux d’avancement
                </p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-mono-num text-4xl font-semibold text-[#C84B31]">
                    {stats.successRate}%
                  </span>
                  <span className="text-xs text-[#8E8982]">complétion</span>
                </div>
              </div>
            </div>
          </section>

          {/* Asymmetric 7/5 Operational Workspace Grid */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 7 cols — Operational Summary */}
            <div className="rounded-[6px] border border-[#DDD8CE] bg-white p-6 lg:col-span-7">
              <div className="flex items-start justify-between border-b border-[#EFECE6] pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#181715]">
                    État opérationnel
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6E6963]">
                    Synthèse en direct des tâches, prolongations et comptes rendus
                  </p>
                </div>
                <span className="font-mono-num text-[11px] text-[#8E8982]">
                  MàJ {lastUpdated.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>

              {/* Overall Progress Bar */}
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#44403B]">Progression globale des tâches</span>
                  <span className="font-mono-num font-semibold text-[#181715]">
                    {stats.completedTasks} / {stats.totalTasks} ({stats.successRate}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#EFECE6]">
                  <div
                    className="h-full bg-[#C84B31] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, stats.successRate))}%` }}
                  />
                </div>
              </div>

              {/* Clean Ledger Rows */}
              <div className="mt-6 divide-y divide-[#EFECE6] border-t border-[#EFECE6]">
                <div className="flex items-center justify-between py-3.5 text-sm">
                  <span className="text-[#44403B]">Projets en cours de réalisation</span>
                  <Badge className="rounded-[4px] border border-[#DDD8CE] bg-[#F6F4EF] font-mono-num text-xs font-semibold text-[#181715] hover:bg-[#F6F4EF]">
                    {stats.activeProjects}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-3.5 text-sm">
                  <span className="text-[#44403B]">Tâches restantes à clôturer</span>
                  <Badge className="rounded-[4px] border border-[#EAD4B0] bg-[#FDF4E7] font-mono-num text-xs font-semibold text-[#9A5B13] hover:bg-[#FDF4E7]">
                    {remainingTasks}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-3.5 text-sm">
                  <span className="text-[#44403B]">Demandes de prolongation en attente</span>
                  <Badge
                    className={`rounded-[4px] font-mono-num text-xs font-semibold ${
                      stats.pendingExtensionRequests > 0
                        ? "border border-[#ECC6BC] bg-[#FBF1EE] text-[#B43622] hover:bg-[#FBF1EE]"
                        : "border border-[#DDD8CE] bg-[#F6F4EF] text-[#57534E] hover:bg-[#F6F4EF]"
                    }`}
                  >
                    {stats.pendingExtensionRequests}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-3.5 text-sm">
                  <span className="text-[#44403B]">Rapports de fin de tâche archivés</span>
                  <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] font-mono-num text-xs font-semibold text-[#1E5641] hover:bg-[#EAF3EE]">
                    {stats.reportsGenerated}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Right 5 cols — Direct Navigation */}
            <div className="flex flex-col justify-between rounded-[6px] border border-[#DDD8CE] bg-white p-6 lg:col-span-5">
              <div>
                <div className="border-b border-[#EFECE6] pb-4">
                  <h2 className="font-display text-lg font-semibold text-[#181715]">
                    Accès directs
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6E6963]">
                    Ouvrir un module de pilotage
                  </p>
                </div>

                <div className="mt-4 divide-y divide-[#EFECE6]">
                  {[
                    {
                      id: "projects",
                      label: "Gérer le portefeuille projets",
                      meta: `${stats.totalProjects} projet(s)`,
                    },
                    {
                      id: "planning",
                      label: "Consulter le planning opérationnel",
                      meta: "Vues jour, semaine et mois",
                    },
                    {
                      id: "extensions",
                      label: "Traiter les demandes de prolongation",
                      meta: `${stats.pendingExtensionRequests} en attente`,
                    },
                    {
                      id: "reports",
                      label: "Valider et exporter les rapports (PDF / Word)",
                      meta: `${stats.reportsGenerated} rapport(s) · ${stats.pendingReports} à valider`,
                    },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className="group flex w-full items-center justify-between py-3.5 text-left transition-colors hover:text-[#C84B31]"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#181715] group-hover:text-[#C84B31]">
                          {item.label}
                        </p>
                        <p className="font-mono text-[11px] text-[#8E8982]">{item.meta}</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-[#9A948C] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#C84B31]" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 rounded-[5px] border border-[#EFECE6] bg-[#F6F4EF] px-4 py-3 text-xs text-[#6E6963]">
                Les indicateurs se synchronisent automatiquement toutes les <span className="font-mono font-medium text-[#181715]">30s</span>.
              </div>
            </div>
          </section>
        </div>
      )}

      <Suspense fallback={<SectionFallback />}>
      {activeTab === "projects" && <ProjectsOverview />}
      {activeTab === "planning" && <WeeklyPlanning />}
      {activeTab === "team" && <TeamDashboard />}
      {activeTab === "extensions" && <ExtensionRequestsManager onUpdated={refreshStats} />}
      {activeTab === "reports" && <TaskReportsViewer onUpdated={refreshStats} />}
      {activeTab === "users" && <UserManagement />}
      {activeTab === "branding" && <OrganizationSettings />}
      {activeTab === "organizations" && user.role === "root" && (
        <OrganizationsManager onSwitchedOrganization={() => setActiveTab("dashboard")} />
      )}
      </Suspense>
      {logoutDialog}
    </AppShell>
  );
};

export default Index;
