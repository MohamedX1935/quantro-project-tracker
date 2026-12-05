import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Plus,
  Calendar,
  MapPin,
  Trash2,
  ArrowUpRight,
  Users,
  User as UserIcon,
  RotateCcw,
  Eye,
  AlertTriangle,
} from "lucide-react";
import CreateProjectDialog from "./CreateProjectDialog";
import ConfirmDialog from "./ConfirmDialog";
import { useProjects, type Project } from "@/contexts/ProjectContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { notifyStatsChanged } from "@/hooks/useAdminStats";
import { normalizeSectorPackId, SECTOR_PACKS } from "@/lib/sectorPacks";

interface ProjectMetrics {
  totalTasks: number;
  completedTasks: number;
  membersCount: number;
}

const PRIORITY_WEIGHT: Record<string, number> = {
  haute: 3,
  moyenne: 2,
  basse: 1,
};

const ProjectsOverview = () => {
  const { user, users } = useAuth();
  const isRoot = user?.role === "root";

  const [searchTerm, setSearchTerm] = useState("");
  // Combo A + B : "Mes projets" par défaut pour un chef, "Tous les projets" pour root
  const [scope, setScope] = useState<"mine" | "all">(isRoot ? "all" : "mine");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [locationFilter, setLocationFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<"recent" | "deadline" | "priority">("recent");

  const [showCreateProject, setShowCreateProject] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [metricsByProject, setMetricsByProject] = useState<Record<string, ProjectMetrics>>({});

  const navigate = useNavigate();
  const { projects, isLoading, deleteProject } = useProjects();
  const { toast } = useToast();

  // Charger les métriques (progression tâches + effectif) en 2 requêtes groupées
  useEffect(() => {
    if (projects.length === 0) {
      setMetricsByProject({});
      return;
    }

    let cancelled = false;
    const loadMetrics = async () => {
      const projectIds = projects.map((p) => p.id);
      const [tasksRes, assignsRes] = await Promise.all([
        supabase
          .from("project_tasks")
          .select("project_id, status")
          .in("project_id", projectIds),
        supabase
          .from("project_assignments")
          .select("project_id, employee_id")
          .in("project_id", projectIds),
      ]);

      if (cancelled) return;

      const map: Record<string, ProjectMetrics> = {};
      for (const id of projectIds) {
        map[id] = { totalTasks: 0, completedTasks: 0, membersCount: 0 };
      }

      for (const t of tasksRes.data ?? []) {
        const entry = map[t.project_id];
        if (!entry) continue;
        entry.totalTasks += 1;
        if (t.status === "Terminé") entry.completedTasks += 1;
      }

      const memberSets: Record<string, Set<string>> = {};
      for (const a of assignsRes.data ?? []) {
        if (!memberSets[a.project_id]) memberSets[a.project_id] = new Set();
        memberSets[a.project_id].add(a.employee_id);
      }
      for (const id of projectIds) {
        map[id].membersCount = memberSets[id]?.size ?? 0;
      }

      setMetricsByProject(map);
    };

    loadMetrics();
    return () => {
      cancelled = true;
    };
  }, [projects]);

  const ownerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      const name = u.firstName && u.lastName ? `${u.firstName} ${u.lastName}` : u.username;
      map.set(u.id, name);
    }
    return map;
  }, [users]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) {
      if (p.location && p.location.trim()) set.add(p.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [projects]);

  const myProjectsCount = useMemo(
    () => projects.filter((p) => p.created_by === user?.id).length,
    [projects, user?.id]
  );

  const filteredProjects = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = projects.filter((project) => {
      if (scope === "mine" && project.created_by !== user?.id) return false;
      if (priorityFilter !== "ALL" && project.priority !== priorityFilter) return false;
      if (locationFilter !== "ALL" && (project.location || "").trim() !== locationFilter) return false;
      if (!q) return true;
      const ownerName = (project.created_by ? ownerMap.get(project.created_by) : "") || "";
      return (
        project.name.toLowerCase().includes(q) ||
        project.description.toLowerCase().includes(q) ||
        (project.location?.toLowerCase().includes(q) ?? false) ||
        (project.client_name?.toLowerCase().includes(q) ?? false) ||
        (project.po_number?.toLowerCase().includes(q) ?? false) ||
        ownerName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "deadline") {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortBy === "priority") {
        return (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [projects, scope, user?.id, priorityFilter, locationFilter, searchTerm, ownerMap, sortBy]);

  const hasActiveFilters =
    priorityFilter !== "ALL" || locationFilter !== "ALL" || searchTerm.trim() !== "" || sortBy !== "recent";

  const resetFilters = () => {
    setSearchTerm("");
    setPriorityFilter("ALL");
    setLocationFilter("ALL");
    setSortBy("recent");
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case "haute":
        return "border border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      case "moyenne":
        return "border border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      case "basse":
        return "border border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      default:
        return "border border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  const handleConfirmDelete = async () => {
    if (!projectToDelete) return;
    setIsDeleting(true);
    const success = await deleteProject(projectToDelete.id);
    setIsDeleting(false);

    if (success) {
      notifyStatsChanged();
      toast({
        title: "Projet supprimé",
        description: `Le projet « ${projectToDelete.name} » a été supprimé avec succès.`,
      });
      setProjectToDelete(null);
    } else {
      toast({
        title: "Erreur",
        description: "Une erreur est survenue lors de la suppression du projet.",
        variant: "destructive",
      });
    }
  };

  if (isLoading && projects.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 font-mono text-xs uppercase tracking-[0.14em] text-[#6E6963]">
        Chargement des projets...
      </div>
    );
  }

  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);

  return (
    <div className="space-y-6">
      {/* Barre Périmètre + Création */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        {/* Sélecteur Mes projets / Tous les projets */}
        <div className="inline-flex rounded-[5px] border border-[#DDD8CE] bg-[#EFECE6] p-1">
          <button
            type="button"
            onClick={() => setScope("mine")}
            className={`rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
              scope === "mine"
                ? "bg-white text-[#181715]"
                : "text-[#6E6963] hover:text-[#181715]"
            }`}
          >
            Mes projets ({myProjectsCount})
          </button>
          <button
            type="button"
            onClick={() => setScope("all")}
            className={`rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
              scope === "all"
                ? "bg-white text-[#181715]"
                : "text-[#6E6963] hover:text-[#181715]"
            }`}
          >
            Tous les projets ({projects.length})
          </button>
        </div>

        <Button
          className="h-10 rounded-[5px] bg-[#181715] px-4 text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
          onClick={() => setShowCreateProject(true)}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Nouveau projet
        </Button>
      </div>

      {/* Barre de filtres fonctionnels */}
      <div className="rounded-[6px] border border-[#DDD8CE] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
            <Input
              placeholder="Rechercher un projet, site, responsable..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 rounded-[5px] border-[#D6D1C7] pl-9 text-xs text-[#181715] placeholder:text-[#9A948C]"
            />
          </div>

          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] text-xs">
              <SelectValue placeholder="Priorité" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Toutes les priorités</SelectItem>
              <SelectItem value="haute">Haute</SelectItem>
              <SelectItem value="moyenne">Moyenne</SelectItem>
              <SelectItem value="basse">Basse</SelectItem>
            </SelectContent>
          </Select>

          <Select value={locationFilter} onValueChange={setLocationFilter}>
            <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] text-xs">
              <SelectValue placeholder="Site / Localisation" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous les sites</SelectItem>
              {locationOptions.map((loc) => (
                <SelectItem key={loc} value={loc}>
                  {loc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
            <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] text-xs">
              <SelectValue placeholder="Trier par" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Plus récents</SelectItem>
              <SelectItem value="deadline">Échéance la plus proche</SelectItem>
              <SelectItem value="priority">Priorité décroissante</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-[#EFECE6] pt-3">
            <span className="font-mono text-[11px] text-[#6E6963]">
              {filteredProjects.length} projet(s) trouvé(s)
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={resetFilters}
              className="h-7 rounded-[4px] border-[#D6D1C7] text-xs"
            >
              <RotateCcw className="mr-1.5 h-3 w-3" />
              Réinitialiser
            </Button>
          </div>
        )}
      </div>

      {/* Grille des projets */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        {filteredProjects.map((project) => {
          const canManage = isRoot || project.created_by === user?.id;
          const ownerName = project.created_by
            ? ownerMap.get(project.created_by) || "Direction"
            : "Direction";
          const metrics = metricsByProject[project.id] || {
            totalTasks: 0,
            completedTasks: 0,
            membersCount: 0,
          };
          const progress =
            metrics.totalTasks > 0
              ? Math.round((metrics.completedTasks / metrics.totalTasks) * 100)
              : 0;
          const isOverdue =
            new Date(project.deadline) < todayMidnight &&
            (metrics.totalTasks === 0 || metrics.completedTasks < metrics.totalTasks);

          return (
            <Card
              key={project.id}
              className="group relative flex flex-col justify-between overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white shadow-none transition-colors hover:border-[#181715]"
            >
              <div
                className={`h-[3px] w-full transition-colors ${
                  isOverdue
                    ? "bg-[#B43622]"
                    : progress === 100 && metrics.totalTasks > 0
                    ? "bg-[#1E5641]"
                    : "bg-[#EFECE6] group-hover:bg-[#C84B31]"
                }`}
              />

              <CardHeader className="pb-3 pt-5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/project/${project.id}`)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <CardTitle className="line-clamp-1 font-display text-lg font-semibold text-[#181715] transition-colors group-hover:text-[#C84B31]">
                      {project.name}
                    </CardTitle>
                    {(project.client_name || project.po_number || project.sector_pack) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#44403B]">
                        {project.sector_pack && normalizeSectorPackId(project.sector_pack) !== "standard" && (
                          <span className="rounded-[3px] border border-[#CBE1D5] bg-[#EAF3EE] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#1E5641]">
                            {SECTOR_PACKS[normalizeSectorPackId(project.sector_pack)].shortLabel}
                          </span>
                        )}
                        {project.client_name && (
                          <span className="font-medium text-[#181715]">{project.client_name}</span>
                        )}
                        {project.po_number && (
                          <span className="rounded-[3px] border border-[#DDD8CE] bg-[#FAF9F6] px-1.5 py-0.5 font-mono text-[10px] text-[#6E6963]">
                            {project.po_number}
                          </span>
                        )}
                      </div>
                    )}
                    <CardDescription className="mt-1.5 line-clamp-2 text-sm text-[#6E6963]">
                      {project.description}
                    </CardDescription>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge
                      className={`rounded-[4px] text-[11px] font-medium hover:bg-transparent ${getPriorityBadge(project.priority)}`}
                    >
                      {project.priority}
                    </Badge>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setProjectToDelete(project)}
                        className="h-7 w-7 rounded-[4px] p-0 text-[#8E8982] hover:bg-[#FCECE9] hover:text-[#B43622]"
                        title="Supprimer ce projet"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Barre de progression réelle */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#6E6963]">
                      {metrics.completedTasks} / {metrics.totalTasks} tâche(s) terminée(s)
                    </span>
                    <span className="font-mono-num font-semibold text-[#181715]">
                      {progress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[#EFECE6]">
                    <div
                      className={`h-full transition-all duration-300 ${
                        progress === 100 && metrics.totalTasks > 0
                          ? "bg-[#1E5641]"
                          : "bg-[#C84B31]"
                      }`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                {/* Métadonnées */}
                <div className="grid grid-cols-2 gap-2.5 border-t border-[#EFECE6] pt-3.5 text-xs text-[#6E6963]">
                  <div className={`flex items-center font-mono-num ${isOverdue ? "font-medium text-[#B43622]" : ""}`}>
                    {isOverdue ? (
                      <AlertTriangle className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#B43622]" />
                    ) : (
                      <Calendar className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#8E8982]" />
                    )}
                    <span className="truncate">
                      {new Date(project.deadline).toLocaleDateString("fr-FR")}
                    </span>
                  </div>

                  <div className="flex items-center">
                    <Users className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#8E8982]" />
                    <span className="font-mono-num truncate">
                      {metrics.membersCount} membre{metrics.membersCount > 1 ? "s" : ""}
                    </span>
                  </div>

                  <div className="flex items-center">
                    <UserIcon className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#8E8982]" />
                    <span className="truncate">
                      {project.created_by === user?.id ? "Vous" : ownerName}
                    </span>
                  </div>

                  {project.location && (
                    <div className="flex items-center">
                      <MapPin className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#8E8982]" />
                      <span className="truncate">{project.location}</span>
                    </div>
                  )}
                </div>

                <Button
                  variant="outline"
                  className="flex h-9 w-full items-center justify-between rounded-[5px] border-[#DDD8CE] bg-[#F6F4EF] px-3.5 text-xs font-medium text-[#181715] transition-colors hover:border-[#181715] hover:bg-[#181715] hover:text-[#F6F4EF]"
                  onClick={() => navigate(`/project/${project.id}`)}
                >
                  <span className="flex items-center gap-1.5">
                    {!canManage && <Eye className="h-3.5 w-3.5 text-[#8E8982]" />}
                    {canManage ? "Ouvrir le dossier" : "Consulter (lecture seule)"}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <CreateProjectDialog open={showCreateProject} onOpenChange={setShowCreateProject} />

      <ConfirmDialog
        open={!!projectToDelete}
        onOpenChange={(o) => !o && setProjectToDelete(null)}
        title="Supprimer ce projet ?"
        description={
          projectToDelete
            ? `Êtes-vous sûr de vouloir supprimer définitivement le projet « ${projectToDelete.name} » ainsi que ses tâches et affectations ? Cette action est irréversible.`
            : ""
        }
        confirmLabel="Supprimer le projet"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />

      {filteredProjects.length === 0 && !isLoading && (
        <div className="rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-14 text-center">
          <Search className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
          <h3 className="font-display text-base font-semibold text-[#181715]">
            Aucun projet trouvé
          </h3>
          <p className="mt-1 text-sm text-[#6E6963]">
            {scope === "mine" && projects.length > 0
              ? "Vous n'avez pas encore de projet correspondant à ces filtres. Consultez « Tous les projets » ou créez-en un nouveau."
              : "Commencez par créer votre premier projet dans Quantro."}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {scope === "mine" && projects.length > 0 && (
              <Button
                variant="outline"
                onClick={() => setScope("all")}
                className="rounded-[5px] border-[#D6D1C7] text-xs"
              >
                Voir tous les projets
              </Button>
            )}
            <Button
              className="rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
              onClick={() => setShowCreateProject(true)}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Créer un projet
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectsOverview;
