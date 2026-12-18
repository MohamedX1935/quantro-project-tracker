import { useCallback, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Users,
  Search,
  Download,
  Plus,
  Eye,
  Grid,
  List,
  Mail,
  Filter,
  Layers,
  RotateCcw,
  Pencil,
  Check,
  X,
} from "lucide-react";
import AssignEmployeeDialog from "./AssignEmployeeDialog";
import EmployeeDetailsDialog from "./EmployeeDetailsDialog";
import { useAuth, type User } from "@/contexts/AuthContext";
import { useAdminStats } from "@/hooks/useAdminStats";
import {
  useEmployeeAvailability,
  type AvailabilityLevel,
} from "@/hooks/useEmployeeAvailability";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const UNASSIGNED_SPECIALTY = "Spécialité non renseignée";

const AVAILABILITY_BADGE: Record<
  AvailabilityLevel,
  { label: string; dot: string; className: string }
> = {
  available: {
    label: "Disponible",
    dot: "bg-[#1E5641]",
    className: "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]",
  },
  moderate: {
    label: "En projet",
    dot: "bg-[#B87314]",
    className: "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]",
  },
  busy: {
    label: "Chargé",
    dot: "bg-[#C84B31]",
    className: "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]",
  },
};

const TeamDashboard = () => {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [groupBySpecialty, setGroupBySpecialty] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>("ALL");
  const [selectedAvailability, setSelectedAvailability] = useState<string>("ALL");

  const [showAssignEmployee, setShowAssignEmployee] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<User | null>(null);
  const [showEmployeeDetails, setShowEmployeeDetails] = useState(false);

  // Édition rapide de la spécialité d'un collaborateur
  const [editingSpecialtyId, setEditingSpecialtyId] = useState<string | null>(null);
  const [editingSpecialtyValue, setEditingSpecialtyValue] = useState("");
  const [isUpdatingSpecialty, setIsUpdatingSpecialty] = useState(false);

  const { users, refreshUsers } = useAuth();
  const { stats: adminStats, isLoading: adminLoading } = useAdminStats();
  const { availabilityMap, isLoading: availabilityLoading } = useEmployeeAvailability(true);

  const employees = useMemo(
    () => users.filter((user) => user.role === "employee"),
    [users]
  );

  const getEmpAvailability = useCallback(
    (empId: string) =>
      availabilityMap[empId] ?? {
        employeeId: empId,
        availability: "available" as AvailabilityLevel,
        activeProjects: [],
        activeTasksCount: 0,
        completedTasksCount: 0,
        nextDeadline: null,
      },
    [availabilityMap]
  );

  const activeEmployeesCount = useMemo(
    () =>
      employees.filter((e) => {
        const info = getEmpAvailability(e.id);
        return info.activeProjects.length > 0 || info.activeTasksCount > 0;
      }).length,
    [employees, getEmpAvailability]
  );

  // Répartition des spécialités avec compteurs
  const specialtyStats = useMemo(() => {
    const map = new Map<string, { total: number; available: number }>();
    for (const emp of employees) {
      const spec = emp.specialty?.trim() || UNASSIGNED_SPECIALTY;
      const cur = map.get(spec) ?? { total: 0, available: 0 };
      cur.total += 1;
      if (getEmpAvailability(emp.id).availability === "available") {
        cur.available += 1;
      }
      map.set(spec, cur);
    }
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === UNASSIGNED_SPECIALTY) return 1;
      if (b[0] === UNASSIGNED_SPECIALTY) return -1;
      return a[0].localeCompare(b[0], "fr");
    });
  }, [employees, getEmpAvailability]);

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return employees.filter((employee) => {
      const spec = employee.specialty?.trim() || UNASSIGNED_SPECIALTY;
      if (selectedSpecialty !== "ALL" && spec !== selectedSpecialty) return false;

      const avail = getEmpAvailability(employee.id).availability;
      if (selectedAvailability !== "ALL" && avail !== selectedAvailability) return false;

      if (!q) return true;
      return (
        employee.username.toLowerCase().includes(q) ||
        spec.toLowerCase().includes(q) ||
        (employee.firstName && employee.firstName.toLowerCase().includes(q)) ||
        (employee.lastName && employee.lastName.toLowerCase().includes(q)) ||
        (employee.email && employee.email.toLowerCase().includes(q))
      );
    });
  }, [employees, searchTerm, selectedSpecialty, selectedAvailability, getEmpAvailability]);

  const groupedEmployees = useMemo(() => {
    const map = new Map<string, User[]>();
    for (const emp of filteredEmployees) {
      const spec = emp.specialty?.trim() || UNASSIGNED_SPECIALTY;
      if (!map.has(spec)) map.set(spec, []);
      map.get(spec)!.push(emp);
    }
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === UNASSIGNED_SPECIALTY) return 1;
      if (b[0] === UNASSIGNED_SPECIALTY) return -1;
      return a[0].localeCompare(b[0], "fr");
    });
  }, [filteredEmployees]);

  const activeFiltersCount = [
    selectedSpecialty !== "ALL",
    selectedAvailability !== "ALL",
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSelectedSpecialty("ALL");
    setSelectedAvailability("ALL");
    setSearchTerm("");
  };

  const handleSaveSpecialty = async (employeeId: string) => {
    setIsUpdatingSpecialty(true);
    try {
      const nextVal = editingSpecialtyValue.trim() || null;
      const { error } = await supabase
        .from("app_users")
        .update({ specialty: nextVal })
        .eq("id", employeeId);

      if (error) throw error;

      await refreshUsers();
      setEditingSpecialtyId(null);
      toast({
        title: "Spécialité mise à jour",
        description: nextVal
          ? `Spécialité définie sur « ${nextVal} ».`
          : "Spécialité retirée.",
      });
    } catch (err) {
      console.error("Error updating specialty:", err);
      toast({
        title: "Erreur",
        description: "Impossible de mettre à jour la spécialité.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingSpecialty(false);
    }
  };

  const handleExport = () => {
    const rows = [
      ["username", "firstName", "lastName", "specialty", "email", "disponibilite", "projets_actifs", "taches_en_cours"],
      ...filteredEmployees.map((emp) => {
        const info = getEmpAvailability(emp.id);
        return [
          emp.username,
          emp.firstName ?? "",
          emp.lastName ?? "",
          emp.specialty ?? "",
          emp.email ?? "",
          AVAILABILITY_BADGE[info.availability].label,
          String(info.activeProjects.length),
          String(info.activeTasksCount),
        ];
      }),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quantro-equipe-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleViewEmployeeDetails = (employee: User) => {
    setSelectedEmployee(employee);
    setShowEmployeeDetails(true);
  };

  const renderEmployeeCard = (employee: User) => {
    const info = getEmpAvailability(employee.id);
    const availMeta = AVAILABILITY_BADGE[info.availability];
    const fullName =
      employee.firstName && employee.lastName
        ? `${employee.firstName} ${employee.lastName}`
        : employee.username;
    const isEditing = editingSpecialtyId === employee.id;

    return (
      <div
        key={employee.id}
        className="rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-4 transition-colors hover:border-[#181715]"
      >
        <div className="flex items-start gap-3">
          <Avatar className="h-11 w-11 rounded-[5px]">
            <AvatarFallback className="rounded-[5px] bg-[#181715] font-mono text-xs font-semibold text-[#F6F4EF]">
              {employee.firstName && employee.lastName
                ? `${employee.firstName[0]}${employee.lastName[0]}`
                : employee.username.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h4 className="truncate font-display text-sm font-semibold text-[#181715]">
                {fullName}
              </h4>
              <Badge
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-[4px] border text-[10px] font-medium hover:bg-transparent",
                  availMeta.className
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", availMeta.dot)} />
                {availMeta.label}
              </Badge>
            </div>

            <p className="font-mono text-xs text-[#6E6963]">@{employee.username}</p>

            {/* Spécialité avec édition rapide */}
            <div className="mt-2">
              {isEditing ? (
                <div className="flex items-center gap-1">
                  <Input
                    value={editingSpecialtyValue}
                    onChange={(e) => setEditingSpecialtyValue(e.target.value)}
                    list="team-specialties-list"
                    placeholder="Spécialité..."
                    className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2 text-xs"
                    disabled={isUpdatingSpecialty}
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleSaveSpecialty(employee.id)}
                    disabled={isUpdatingSpecialty}
                    className="h-7 w-7 rounded-[4px] bg-[#181715] p-0 text-[#F6F4EF] hover:bg-[#1E5641]"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setEditingSpecialtyId(null)}
                    className="h-7 w-7 rounded-[4px] border-[#D6D1C7] p-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Badge className="rounded-[4px] border border-[#DDD8CE] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#C84B31] hover:bg-white">
                    {employee.specialty?.trim() || UNASSIGNED_SPECIALTY}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSpecialtyId(employee.id);
                      setEditingSpecialtyValue(employee.specialty || "");
                    }}
                    className="rounded p-0.5 text-[#8E8982] hover:bg-[#EFECE6] hover:text-[#181715]"
                    title="Modifier la spécialité"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Charge actuelle */}
            <p className="mt-2 font-mono text-[11px] text-[#6E6963]">
              {info.activeProjects.length} projet{info.activeProjects.length > 1 ? "s" : ""} ·{" "}
              {info.activeTasksCount} tâche{info.activeTasksCount > 1 ? "s" : ""} en cours
            </p>

            {employee.email && (
              <div className="mt-1.5 mb-3 flex items-center text-xs text-[#6E6963]">
                <Mail className="mr-1.5 h-3 w-3 shrink-0 text-[#8E8982]" />
                <span className="truncate">{employee.email}</span>
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              className="mt-1 h-8 w-full rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:bg-[#EFECE6]"
              onClick={() => handleViewEmployeeDetails(employee)}
            >
              <Eye className="mr-1.5 h-3.5 w-3.5" />
              Voir le profil
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderEmployeeRow = (employee: User) => {
    const info = getEmpAvailability(employee.id);
    const availMeta = AVAILABILITY_BADGE[info.availability];
    const fullName =
      employee.firstName && employee.lastName
        ? `${employee.firstName} ${employee.lastName}`
        : employee.username;

    return (
      <div
        key={employee.id}
        className="flex flex-col justify-between gap-3 bg-white px-4 py-3 transition-colors hover:bg-[#FAF9F6] sm:flex-row sm:items-center"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="h-9 w-9 rounded-[5px]">
            <AvatarFallback className="rounded-[5px] bg-[#181715] font-mono text-xs font-semibold text-[#F6F4EF]">
              {employee.firstName && employee.lastName
                ? `${employee.firstName[0]}${employee.lastName[0]}`
                : employee.username.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="truncate text-sm font-medium text-[#181715]">{fullName}</h4>
              <Badge
                className={cn(
                  "inline-flex items-center gap-1 rounded-[4px] border text-[10px] font-medium hover:bg-transparent",
                  availMeta.className
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", availMeta.dot)} />
                {availMeta.label}
              </Badge>
              <span className="rounded-[4px] border border-[#DDD8CE] bg-[#F6F4EF] px-1.5 py-0.5 font-mono text-[10.5px] text-[#C84B31]">
                {employee.specialty?.trim() || UNASSIGNED_SPECIALTY}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-[#6E6963]">
              <span className="font-mono">@{employee.username}</span>
              <span className="font-mono">
                {info.activeProjects.length} projet(s) · {info.activeTasksCount} tâche(s)
              </span>
              {employee.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3 text-[#8E8982]" />
                  {employee.email}
                </span>
              )}
            </div>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="shrink-0 rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:bg-[#EFECE6]"
          onClick={() => handleViewEmployeeDetails(employee)}
        >
          <Eye className="mr-1.5 h-3.5 w-3.5" />
          Profil
        </Button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <datalist id="team-specialties-list">
        <option value="Réseau & Infrastructure" />
        <option value="Énergie & Audit" />
        <option value="Développement & Produit" />
        <option value="Maintenance & Logistique" />
      </datalist>

      {/* Unified Hairline Metric Strip */}
      <section className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
        <div className="grid grid-cols-2 divide-y divide-[#E7E3DB] md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Collaborateurs
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {employees.length}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">
              {specialtyStats.length} spécialité{specialtyStats.length > 1 ? "s" : ""}
            </p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              En mission
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#1E5641]">
              {availabilityLoading ? "—" : activeEmployeesCount}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">
              {employees.length - activeEmployeesCount} disponible(s)
            </p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Administrateurs
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {users.filter((user) => user.role === "admin").length}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">Chefs de projet</p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Projets actifs
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#C84B31]">
              {adminLoading ? "—" : adminStats.activeProjects}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">En cours</p>
          </div>
        </div>
      </section>

      {/* Répartition rapide par spécialité (chips cliquables) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedSpecialty("ALL")}
          className={cn(
            "rounded-[5px] border px-3 py-1.5 text-xs font-medium transition-colors",
            selectedSpecialty === "ALL"
              ? "border-[#181715] bg-[#181715] text-[#F6F4EF]"
              : "border-[#DDD8CE] bg-white text-[#44403B] hover:border-[#181715]"
          )}
        >
          Toutes les spécialités{" "}
          <span className="ml-1 font-mono opacity-80">({employees.length})</span>
        </button>
        {specialtyStats.map(([spec, counts]) => (
          <button
            key={spec}
            type="button"
            onClick={() => setSelectedSpecialty(selectedSpecialty === spec ? "ALL" : spec)}
            className={cn(
              "rounded-[5px] border px-3 py-1.5 text-xs font-medium transition-colors",
              selectedSpecialty === spec
                ? "border-[#C84B31] bg-[#C84B31] text-[#F6F4EF]"
                : "border-[#DDD8CE] bg-white text-[#44403B] hover:border-[#181715]"
            )}
          >
            {spec}{" "}
            <span className="ml-1 font-mono opacity-80">
              ({counts.total} · {counts.available} disp.)
            </span>
          </button>
        ))}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col items-start justify-between gap-3 lg:flex-row lg:items-center">
        <div className="relative w-full max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
          <Input
            placeholder="Rechercher par nom, email ou spécialité..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-10 rounded-[5px] border-[#D6D1C7] bg-white pl-10 text-sm text-[#181715] placeholder:text-[#9A948C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Group by specialty toggle */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setGroupBySpecialty((v) => !v)}
            className={cn(
              "h-9 rounded-[5px] px-3 text-xs font-medium",
              groupBySpecialty
                ? "border-[#181715] bg-[#181715] text-[#F6F4EF] hover:bg-[#181715] hover:text-[#F6F4EF]"
                : "border-[#D6D1C7] bg-white text-[#181715] hover:bg-[#EFECE6]"
            )}
          >
            <Layers className="mr-1.5 h-3.5 w-3.5" />
            Par spécialité
          </Button>

          {/* Grid / List toggle */}
          <div className="flex items-center rounded-[5px] border border-[#DDD8CE] bg-white p-0.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setViewMode("grid")}
              className={`h-8 rounded-[4px] px-2.5 ${
                viewMode === "grid"
                  ? "bg-[#181715] text-[#F6F4EF] hover:bg-[#181715] hover:text-[#F6F4EF]"
                  : "text-[#6E6963] hover:bg-[#EFECE6]"
              }`}
            >
              <Grid className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setViewMode("list")}
              className={`h-8 rounded-[4px] px-2.5 ${
                viewMode === "list"
                  ? "bg-[#181715] text-[#F6F4EF] hover:bg-[#181715] hover:text-[#F6F4EF]"
                  : "text-[#6E6963] hover:bg-[#EFECE6]"
              }`}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>

          {/* Working Filters toggle */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowFilters((v) => !v)}
            className={cn(
              "h-9 rounded-[5px] px-3 text-xs font-medium",
              showFilters || activeFiltersCount > 0
                ? "border-[#C84B31] bg-[#FBF1EE] text-[#C84B31] hover:bg-[#FBF1EE]"
                : "border-[#D6D1C7] bg-white text-[#181715] hover:bg-[#EFECE6]"
            )}
          >
            <Filter className="mr-1.5 h-3.5 w-3.5" />
            Filtres
            {activeFiltersCount > 0 && (
              <span className="ml-1.5 rounded bg-[#C84B31] px-1.5 py-0.5 font-mono text-[10px] text-[#F6F4EF]">
                {activeFiltersCount}
              </span>
            )}
          </Button>

          <Button
            variant="outline"
            onClick={handleExport}
            className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Exporter CSV
          </Button>

          <Button
            className="h-9 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
            onClick={() => setShowAssignEmployee(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Assigner un employé
          </Button>
        </div>
      </div>

      {/* Real Filter Panel */}
      {showFilters && (
        <div className="grid grid-cols-1 gap-4 rounded-[6px] border border-[#DDD8CE] bg-white p-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
              Spécialité
            </label>
            <Select value={selectedSpecialty} onValueChange={setSelectedSpecialty}>
              <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs">
                <SelectValue placeholder="Toutes les spécialités" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Toutes les spécialités</SelectItem>
                {specialtyStats.map(([spec]) => (
                  <SelectItem key={spec} value={spec}>
                    {spec}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
              Disponibilité
            </label>
            <Select value={selectedAvailability} onValueChange={setSelectedAvailability}>
              <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs">
                <SelectValue placeholder="Toutes les disponibilités" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Toutes les disponibilités</SelectItem>
                <SelectItem value="available">Disponible uniquement</SelectItem>
                <SelectItem value="moderate">En projet (1 projet)</SelectItem>
                <SelectItem value="busy">Chargé (multi-projets)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearFilters}
              disabled={activeFiltersCount === 0 && !searchTerm}
              className="h-9 w-full rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:bg-[#EFECE6]"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Réinitialiser
            </Button>
          </div>
        </div>
      )}

      {/* Team Directory (grouped by specialty OR flat) */}
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="border-b border-[#EFECE6] pb-4">
          <CardTitle className="font-display text-lg font-semibold text-[#181715]">
            Annuaire équipe ({filteredEmployees.length})
          </CardTitle>
          <CardDescription className="text-xs text-[#6E6963]">
            {groupBySpecialty
              ? "Répartition par spécialité métier et charge actuelle — cliquez sur le crayon pour modifier une spécialité."
              : "Vue complète des collaborateurs et de leur disponibilité."}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          {filteredEmployees.length > 0 ? (
            groupBySpecialty ? (
              <div className="space-y-7">
                {groupedEmployees.map(([specialty, list]) => (
                  <div key={specialty} className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#EFECE6] pb-2">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-[#C84B31]" />
                        <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-[#181715]">
                          {specialty}
                        </h3>
                      </div>
                      <span className="font-mono text-xs text-[#6E6963]">
                        {list.length} collaborateur{list.length > 1 ? "s" : ""}
                      </span>
                    </div>

                    {viewMode === "grid" ? (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {list.map(renderEmployeeCard)}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#EFECE6] rounded-[6px] border border-[#E3DFD7]">
                        {list.map(renderEmployeeRow)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredEmployees.map(renderEmployeeCard)}
              </div>
            ) : (
              <div className="divide-y divide-[#EFECE6] rounded-[6px] border border-[#E3DFD7]">
                {filteredEmployees.map(renderEmployeeRow)}
              </div>
            )
          ) : (
            <div className="py-12 text-center">
              <Users className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
              <h3 className="font-display text-base font-semibold text-[#181715]">
                Aucun collaborateur trouvé
              </h3>
              <p className="mt-1 text-sm text-[#6E6963]">
                Essayez d’élargir vos filtres de spécialité ou de disponibilité.
              </p>
              {activeFiltersCount > 0 && (
                <Button
                  variant="outline"
                  className="mt-4 rounded-[5px] border-[#D6D1C7]"
                  onClick={clearFilters}
                >
                  Réinitialiser les filtres
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <AssignEmployeeDialog open={showAssignEmployee} onOpenChange={setShowAssignEmployee} />

      <EmployeeDetailsDialog
        employee={selectedEmployee}
        open={showEmployeeDetails}
        onOpenChange={setShowEmployeeDetails}
      />
    </div>
  );
};

export default TeamDashboard;
