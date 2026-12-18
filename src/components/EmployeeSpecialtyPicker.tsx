import { useCallback, useMemo, useState } from 'react';
import {
  Search,
  Check,
  Briefcase,
  Calendar,
  CheckSquare,
  Clock,
  Mail,
  Layers,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import type { User } from '@/contexts/AuthContext';
import {
  useEmployeeAvailability,
  type AvailabilityLevel,
  type EmployeeAvailability,
} from '@/hooks/useEmployeeAvailability';

const UNASSIGNED_SPECIALTY = 'Spécialité non renseignée';

const AVAILABILITY_META: Record<
  AvailabilityLevel,
  { label: string; shortLabel: string; dot: string; badge: string }
> = {
  available: {
    label: 'Disponible immédiatement',
    shortLabel: 'Disponible',
    dot: 'bg-[#1E5641]',
    badge: 'border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]',
  },
  moderate: {
    label: 'Partiellement engagé',
    shortLabel: 'En projet',
    dot: 'bg-[#B87314]',
    badge: 'border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]',
  },
  busy: {
    label: 'Charge élevée (multi-projets)',
    shortLabel: 'Chargé',
    dot: 'bg-[#C84B31]',
    badge: 'border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]',
  },
};

interface EmployeeSpecialtyPickerProps {
  employees: User[];
  selectedIds: string[];
  onToggleEmployee: (employee: User) => void;
  excludeProjectId?: string;
  maxHeightClass?: string;
}

export const EmployeeSpecialtyPicker = ({
  employees,
  selectedIds,
  onToggleEmployee,
  excludeProjectId,
  maxHeightClass = 'max-h-[360px]',
}: EmployeeSpecialtyPickerProps) => {
  const [search, setSearch] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const { availabilityMap, isLoading } = useEmployeeAvailability(true);

  const getEmployeeInfo = useCallback((empId: string): EmployeeAvailability => {
    const raw = availabilityMap[empId];
    if (!raw) {
      return {
        employeeId: empId,
        availability: 'available',
        activeProjects: [],
        activeTasksCount: 0,
        completedTasksCount: 0,
        nextDeadline: null,
      };
    }

    if (!excludeProjectId) return raw;

    const otherProjects = raw.activeProjects.filter((p) => p.id !== excludeProjectId);
    let availability: AvailabilityLevel = 'available';
    if (otherProjects.length >= 2 || raw.activeTasksCount >= 3) {
      availability = 'busy';
    } else if (otherProjects.length === 1 || raw.activeTasksCount >= 1) {
      availability = 'moderate';
    }
    return { ...raw, activeProjects: otherProjects, availability };
  }, [availabilityMap, excludeProjectId]);

  // Liste des spécialités disponibles avec compteur
  const specialtyCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const emp of employees) {
      const spec = emp.specialty?.trim() || UNASSIGNED_SPECIALTY;
      map.set(spec, (map.get(spec) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === UNASSIGNED_SPECIALTY) return 1;
      if (b[0] === UNASSIGNED_SPECIALTY) return -1;
      return a[0].localeCompare(b[0], 'fr');
    });
  }, [employees]);

  // Filtrage + groupement par spécialité
  const groupedEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups = new Map<string, User[]>();

    for (const emp of employees) {
      const spec = emp.specialty?.trim() || UNASSIGNED_SPECIALTY;
      if (selectedSpecialty !== 'ALL' && spec !== selectedSpecialty) continue;

      if (onlyAvailable && getEmployeeInfo(emp.id).availability !== 'available') {
        continue;
      }

      if (q) {
        const fullName = `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.toLowerCase();
        const hit =
          fullName.includes(q) ||
          emp.username.toLowerCase().includes(q) ||
          spec.toLowerCase().includes(q) ||
          (emp.email?.toLowerCase().includes(q) ?? false);
        if (!hit) continue;
      }

      if (!groups.has(spec)) groups.set(spec, []);
      groups.get(spec)!.push(emp);
    }

    return Array.from(groups.entries()).sort((a, b) => {
      if (a[0] === UNASSIGNED_SPECIALTY) return 1;
      if (b[0] === UNASSIGNED_SPECIALTY) return -1;
      return a[0].localeCompare(b[0], 'fr');
    });
  }, [employees, search, selectedSpecialty, onlyAvailable, getEmployeeInfo]);

  return (
    <div className="space-y-3">
      {/* Search + Availability toggle */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8982]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou spécialité..."
            className="h-9 rounded-[5px] border-[#D6D1C7] bg-white pl-9 text-xs text-[#181715]"
          />
        </div>
        <button
          type="button"
          onClick={() => setOnlyAvailable((v) => !v)}
          className={`flex h-9 shrink-0 items-center gap-2 rounded-[5px] border px-3 text-xs font-medium transition-colors ${
            onlyAvailable
              ? 'border-[#1E5641] bg-[#EAF3EE] text-[#1E5641]'
              : 'border-[#D6D1C7] bg-white text-[#44403B] hover:bg-[#EFECE6]'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-[#1E5641]" />
          Disponibles uniquement
        </button>
      </div>

      {/* Specialty filter chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedSpecialty('ALL')}
          className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            selectedSpecialty === 'ALL'
              ? 'border-[#181715] bg-[#181715] text-[#F6F4EF]'
              : 'border-[#DDD8CE] bg-[#F6F4EF] text-[#44403B] hover:border-[#181715]'
          }`}
        >
          Toutes ({employees.length})
        </button>
        {specialtyCounts.map(([spec, count]) => (
          <button
            key={spec}
            type="button"
            onClick={() => setSelectedSpecialty(spec)}
            className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              selectedSpecialty === spec
                ? 'border-[#C84B31] bg-[#C84B31] text-[#F6F4EF]'
                : 'border-[#DDD8CE] bg-white text-[#44403B] hover:border-[#181715]'
            }`}
          >
            {spec} <span className="ml-0.5 font-mono opacity-80">({count})</span>
          </button>
        ))}
      </div>

      {/* Grouped Employee List with HoverCard */}
      <div
        className={`${maxHeightClass} space-y-4 overflow-y-auto rounded-[6px] border border-[#DDD8CE] bg-[#FAF9F6] p-3`}
      >
        {isLoading && employees.length > 0 && (
          <div className="font-mono text-[11px] text-[#8E8982]">
            Mise à jour des disponibilités...
          </div>
        )}

        {groupedEmployees.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#6E6963]">
            Aucun collaborateur ne correspond à ces filtres.
          </div>
        ) : (
          groupedEmployees.map(([specialty, list]) => (
            <div key={specialty} className="space-y-2">
              <div className="flex items-center justify-between border-b border-[#E7E3DB] pb-1.5">
                <div className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[#C84B31]" />
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#44403B]">
                    {specialty}
                  </span>
                </div>
                <span className="font-mono text-[10.5px] text-[#8E8982]">
                  {list.length} profil{list.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {list.map((emp) => {
                  const isSelected = selectedIds.includes(emp.id);
                  const info = getEmployeeInfo(emp.id);
                  const meta = AVAILABILITY_META[info.availability];
                  const fullName =
                    emp.firstName && emp.lastName
                      ? `${emp.firstName} ${emp.lastName}`
                      : emp.username;
                  const initials =
                    emp.firstName && emp.lastName
                      ? `${emp.firstName[0]}${emp.lastName[0]}`.toUpperCase()
                      : emp.username.slice(0, 2).toUpperCase();

                  return (
                    <HoverCard key={emp.id} openDelay={120} closeDelay={80}>
                      <HoverCardTrigger asChild>
                        <button
                          type="button"
                          onClick={() => onToggleEmployee(emp)}
                          className={`group flex w-full items-center justify-between gap-2.5 rounded-[5px] border p-2.5 text-left transition-colors ${
                            isSelected
                              ? 'border-[#C84B31] bg-[#FBF1EE]'
                              : 'border-[#E3DFD7] bg-white hover:border-[#181715]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] font-mono text-[11px] font-semibold ${
                                isSelected
                                  ? 'bg-[#C84B31] text-[#F6F4EF]'
                                  : 'bg-[#181715] text-[#F6F4EF]'
                              }`}
                            >
                              {isSelected ? <Check className="h-4 w-4" /> : initials}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-[#181715]">
                                {fullName}
                              </p>
                              <p className="truncate font-mono text-[10.5px] text-[#8E8982]">
                                {info.activeProjects.length === 0
                                  ? 'Aucun projet actif'
                                  : `${info.activeProjects.length} projet${info.activeProjects.length > 1 ? 's' : ''} · ${info.activeTasksCount} tâche${info.activeTasksCount > 1 ? 's' : ''}`}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                            {meta.shortLabel}
                          </span>
                        </button>
                      </HoverCardTrigger>

                      <HoverCardContent
                        side="top"
                        align="start"
                        className="z-[70] w-80 rounded-[6px] border border-[#DDD8CE] bg-white p-4 text-[#181715] shadow-lg"
                      >
                        <div className="space-y-3">
                          {/* Header */}
                          <div className="flex items-start justify-between gap-2 border-b border-[#EFECE6] pb-2.5">
                            <div className="min-w-0">
                              <p className="truncate font-display text-sm font-semibold text-[#181715]">
                                {fullName}
                              </p>
                              <p className="font-mono text-[11px] text-[#C84B31]">
                                {emp.specialty?.trim() || UNASSIGNED_SPECIALTY}
                              </p>
                              {emp.email && (
                                <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-[#6E6963]">
                                  <Mail className="h-3 w-3 shrink-0 text-[#8E8982]" />
                                  {emp.email}
                                </p>
                              )}
                            </div>
                            <Badge
                              className={`shrink-0 rounded-[4px] border text-[10px] font-medium hover:bg-transparent ${meta.badge}`}
                            >
                              {meta.shortLabel}
                            </Badge>
                          </div>

                          {/* Availability summary */}
                          <div className="flex items-center gap-2 rounded-[4px] bg-[#F6F4EF] px-2.5 py-1.5 text-xs">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                            <span className="font-medium text-[#181715]">{meta.label}</span>
                          </div>

                          {/* Counters */}
                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-[4px] border border-[#EFECE6] bg-[#FAF9F6] p-2">
                              <p className="font-mono-num text-sm font-semibold text-[#181715]">
                                {info.activeProjects.length}
                              </p>
                              <p className="text-[10px] text-[#6E6963]">Projets</p>
                            </div>
                            <div className="rounded-[4px] border border-[#EFECE6] bg-[#FAF9F6] p-2">
                              <p className="font-mono-num text-sm font-semibold text-[#C84B31]">
                                {info.activeTasksCount}
                              </p>
                              <p className="text-[10px] text-[#6E6963]">En cours</p>
                            </div>
                            <div className="rounded-[4px] border border-[#EFECE6] bg-[#FAF9F6] p-2">
                              <p className="font-mono-num text-sm font-semibold text-[#1E5641]">
                                {info.completedTasksCount}
                              </p>
                              <p className="text-[10px] text-[#6E6963]">Terminées</p>
                            </div>
                          </div>

                          {/* Active projects list */}
                          <div>
                            <p className="mb-1.5 flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#6E6963]">
                              <Briefcase className="h-3 w-3" />
                              Projets en cours
                            </p>
                            {info.activeProjects.length === 0 ? (
                              <p className="text-xs italic text-[#8E8982]">
                                Aucune affectation active actuellement.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {info.activeProjects.slice(0, 4).map((proj) => (
                                  <li
                                    key={proj.id}
                                    className="flex items-center justify-between gap-2 rounded-[4px] border border-[#EFECE6] bg-white px-2 py-1 text-xs"
                                  >
                                    <span className="truncate font-medium text-[#181715]">
                                      {proj.name}
                                    </span>
                                    <span className="shrink-0 font-mono-num text-[10.5px] text-[#6E6963]">
                                      {new Date(proj.deadline).toLocaleDateString('fr-FR')}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          {/* Next deadline */}
                          {info.nextDeadline && (
                            <div className="flex items-center justify-between border-t border-[#EFECE6] pt-2 text-[11px] text-[#6E6963]">
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3 text-[#8E8982]" />
                                Prochaine échéance
                              </span>
                              <span className="flex items-center gap-1 font-mono-num font-medium text-[#181715]">
                                <Calendar className="h-3 w-3 text-[#C84B31]" />
                                {new Date(info.nextDeadline).toLocaleDateString('fr-FR')}
                              </span>
                            </div>
                          )}

                          {info.activeProjects.length === 0 && info.completedTasksCount > 0 && (
                            <div className="flex items-center gap-1.5 border-t border-[#EFECE6] pt-2 text-[11px] text-[#1E5641]">
                              <CheckSquare className="h-3.5 w-3.5" />
                              Prêt pour une nouvelle affectation
                            </div>
                          )}
                        </div>
                      </HoverCardContent>
                    </HoverCard>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
