import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  User,
  FolderOpen,
  Filter,
  RotateCcw,
  Loader2,
  AlertCircle,
  ArrowUpRight,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import {
  useWeeklyPlanning,
  type PlanningTask,
  type PlanningViewMode,
} from '@/hooks/useWeeklyPlanning';
import { cn } from '@/lib/utils';

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const getStatusBadgeClass = (status: string) => {
  switch (status) {
    case 'Terminé':
      return 'border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]';
    case 'En cours':
      return 'border-[#ECC6BC] bg-[#FBF1EE] text-[#B43622]';
    case 'À faire':
    case 'En attente':
      return 'border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]';
    case 'En retard':
    case 'Reporté':
      return 'border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]';
    default:
      return 'border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]';
  }
};

const getPriorityDotClass = (priority: string) => {
  switch (priority) {
    case 'haute':
      return 'bg-[#C84B31]';
    case 'moyenne':
      return 'bg-[#B87314]';
    case 'basse':
      return 'bg-[#1E5641]';
    default:
      return 'bg-[#8E8982]';
  }
};

const formatAssignee = (task: PlanningTask) => {
  if (!task.assignee) return 'Non assigné';
  if (task.assignee.first_name && task.assignee.last_name) {
    return `${task.assignee.first_name} ${task.assignee.last_name}`;
  }
  return task.assignee.username;
};

const WeeklyPlanning = () => {
  const navigate = useNavigate();
  const [showFilters, setShowFilters] = useState(false);

  const {
    viewMode,
    setViewMode,
    anchorDate,
    rangeStart,
    rangeEnd,
    daysInRange,
    tasksByDay,
    isLoading,
    error,
    employees,
    projects,
    selectedEmployee,
    selectedProject,
    selectedPriority,
    setSelectedEmployee,
    setSelectedProject,
    setSelectedPriority,
    goToPrevious,
    goToNext,
    goToToday,
    openDayView,
    isCurrentPeriod,
    isToday,
    isInActiveMonth,
    refreshPlanning,
  } = useWeeklyPlanning();

  const activeFiltersCount = [
    selectedEmployee !== 'ALL',
    selectedProject !== 'ALL',
    selectedPriority !== 'ALL',
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSelectedEmployee('ALL');
    setSelectedProject('ALL');
    setSelectedPriority('ALL');
  };

  const handleTaskClick = (taskId: string, projectId: string) => {
    navigate(`/project/${projectId}?tab=tasks&taskId=${taskId}`);
  };

  const totalTasks = useMemo(
    () =>
      daysInRange.reduce(
        (sum, day) => sum + (tasksByDay[format(day, 'yyyy-MM-dd')]?.length ?? 0),
        0
      ),
    [daysInRange, tasksByDay]
  );

  const periodTitle = useMemo(() => {
    if (viewMode === 'day') {
      return format(anchorDate, 'EEEE dd MMMM yyyy', { locale: fr });
    }
    if (viewMode === 'week') {
      return `Du ${format(rangeStart, 'dd MMM', { locale: fr })} au ${format(
        rangeEnd,
        'dd MMM yyyy',
        { locale: fr }
      )}`;
    }
    return format(anchorDate, 'MMMM yyyy', { locale: fr });
  }, [viewMode, anchorDate, rangeStart, rangeEnd]);

  if (error) {
    return (
      <Card className="rounded-[6px] border border-[#E8B4A8] bg-[#FCECE9] shadow-none">
        <CardContent className="p-6 text-center">
          <AlertCircle className="mx-auto mb-2 h-7 w-7 text-[#8F2816]" />
          <h3 className="font-display text-base font-semibold text-[#8F2816]">
            Erreur de chargement
          </h3>
          <p className="mt-1 text-sm text-[#6E6963]">{error}</p>
          <Button
            onClick={refreshPlanning}
            variant="outline"
            size="sm"
            className="mt-4 rounded-[5px] border-[#D6D1C7] bg-white"
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Réessayer
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls: View Switcher + Period Navigation + Filters */}
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            {/* Period Title */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[5px] border border-[#DDD8CE] bg-[#F6F4EF]">
                <Calendar className="h-4 w-4 text-[#C84B31]" />
              </div>
              <div>
                <CardTitle className="font-display text-lg capitalize text-[#181715]">
                  {periodTitle}
                </CardTitle>
                <p className="font-mono text-[11px] text-[#6E6963]">
                  {totalTasks === 0
                    ? 'Aucune tâche sur cette période'
                    : `${totalTasks} tâche${totalTasks > 1 ? 's' : ''} planifiée${totalTasks > 1 ? 's' : ''}`}
                </p>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Day / Week / Month switcher */}
              <div className="inline-flex rounded-[5px] border border-[#DDD8CE] bg-[#EFECE6] p-0.5">
                {(
                  [
                    { id: 'day', label: 'Jour' },
                    { id: 'week', label: 'Semaine' },
                    { id: 'month', label: 'Mois' },
                  ] as { id: PlanningViewMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={cn(
                      'rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors',
                      viewMode === mode.id
                        ? 'bg-[#181715] text-[#F6F4EF]'
                        : 'text-[#6E6963] hover:text-[#181715]'
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {/* Prev / Today / Next */}
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={goToPrevious}
                  disabled={isLoading}
                  className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-[#181715] hover:bg-[#EFECE6]"
                  title="Période précédente"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>

                {!isCurrentPeriod() && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={goToToday}
                    disabled={isLoading}
                    className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-3 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
                  >
                    Aujourd’hui
                  </Button>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={goToNext}
                  disabled={isLoading}
                  className="h-8 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-[#181715] hover:bg-[#EFECE6]"
                  title="Période suivante"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              {/* Filters Toggle Button */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowFilters((v) => !v)}
                className={cn(
                  'h-8 rounded-[5px] px-3 text-xs font-medium',
                  showFilters || activeFiltersCount > 0
                    ? 'border-[#C84B31] bg-[#FBF1EE] text-[#C84B31] hover:bg-[#FBF1EE]'
                    : 'border-[#D6D1C7] bg-white text-[#181715] hover:bg-[#EFECE6]'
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
            </div>
          </div>

          {/* Expandable Filters Panel */}
          {showFilters && (
            <>
              <Separator className="my-4 bg-[#EFECE6]" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1.5 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Collaborateur
                  </label>
                  <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                    <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs">
                      <SelectValue placeholder="Tous les employés" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Tous les collaborateurs</SelectItem>
                      {employees.map((employee) => (
                        <SelectItem key={employee.id} value={employee.id}>
                          {employee.first_name && employee.last_name
                            ? `${employee.first_name} ${employee.last_name}`
                            : employee.username}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Projet
                  </label>
                  <Select value={selectedProject} onValueChange={setSelectedProject}>
                    <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs">
                      <SelectValue placeholder="Tous les projets" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Tous les projets</SelectItem>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={project.id}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                    Priorité
                  </label>
                  <Select value={selectedPriority} onValueChange={setSelectedPriority}>
                    <SelectTrigger className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs">
                      <SelectValue placeholder="Toutes les priorités" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Toutes les priorités</SelectItem>
                      <SelectItem value="haute">Haute</SelectItem>
                      <SelectItem value="moyenne">Moyenne</SelectItem>
                      <SelectItem value="basse">Basse</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearFilters}
                    disabled={activeFiltersCount === 0}
                    className="h-9 w-full rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:bg-[#EFECE6]"
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    Réinitialiser les filtres
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardHeader>
      </Card>

      {/* Main Calendar Canvas */}
      <div className="relative">
        {isLoading && (
          <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[6px] bg-[#F6F4EF]/80">
            <div className="flex items-center gap-2 rounded-[5px] border border-[#DDD8CE] bg-white px-4 py-2.5 text-xs text-[#6E6963]">
              <Loader2 className="h-4 w-4 animate-spin text-[#C84B31]" />
              Chargement du planning...
            </div>
          </div>
        )}

        {/* ===== VUE JOUR ===== */}
        {viewMode === 'day' && (() => {
          const dayKey = format(anchorDate, 'yyyy-MM-dd');
          const dayTasks = tasksByDay[dayKey] || [];
          return (
            <div className="rounded-[6px] border border-[#DDD8CE] bg-white p-6">
              {dayTasks.length === 0 ? (
                <div className="py-14 text-center">
                  <Calendar className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
                  <h3 className="font-display text-base font-semibold text-[#181715]">
                    Journée libre
                  </h3>
                  <p className="mt-1 text-sm text-[#6E6963]">
                    Aucune tâche n’arrive à échéance le {format(anchorDate, 'dd MMMM yyyy', { locale: fr })}.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6]">
                  {dayTasks.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => handleTaskClick(task.id, task.project_id)}
                      className="group flex cursor-pointer flex-col justify-between gap-4 py-4 transition-colors first:pt-0 last:pb-0 hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:px-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn('h-2.5 w-2.5 rounded-full', getPriorityDotClass(task.priority))} />
                          <h4 className="font-display text-base font-semibold text-[#181715] group-hover:text-[#C84B31]">
                            {task.title}
                          </h4>
                          <Badge className={cn('rounded-[4px] border text-[11px] hover:bg-transparent', getStatusBadgeClass(task.status))}>
                            {task.status}
                          </Badge>
                        </div>
                        {task.description && (
                          <p className="text-sm text-[#6E6963]">{task.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-4 text-xs text-[#6E6963]">
                          {task.project && (
                            <span className="flex items-center gap-1 font-medium text-[#181715]">
                              <FolderOpen className="h-3.5 w-3.5 text-[#C84B31]" />
                              {task.project.name}
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <User className="h-3.5 w-3.5 text-[#8E8982]" />
                            {formatAssignee(task)}
                          </span>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-[#9A948C] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#C84B31]" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* ===== VUE SEMAINE (agrandissement subtil au survol d'un jour) ===== */}
        {viewMode === 'week' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-7">
            {daysInRange.map((date) => {
              const dayKey = format(date, 'yyyy-MM-dd');
              const dayTasks = tasksByDay[dayKey] || [];
              const today = isToday(date);

              return (
                <div
                  key={dayKey}
                  className={cn(
                    'group/day relative flex min-h-[280px] flex-col rounded-[6px] border bg-white transition-all duration-200 ease-out hover:z-20 hover:scale-[1.03] hover:border-[#181715] hover:shadow-xl',
                    today ? 'border-[#C84B31]' : 'border-[#DDD8CE]'
                  )}
                >
                  {/* Day Header */}
                  <button
                    type="button"
                    onClick={() => openDayView(date)}
                    title="Ouvrir la vue Jour"
                    className={cn(
                      'flex items-center justify-between border-b px-3 py-2.5 text-left transition-colors',
                      today
                        ? 'border-[#ECC6BC] bg-[#FBF1EE]'
                        : 'border-[#EFECE6] bg-[#FAF9F6] group-hover/day:bg-[#EFECE6]'
                    )}
                  >
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#6E6963]">
                        {format(date, 'EEE', { locale: fr })}
                      </p>
                      <p
                        className={cn(
                          'font-display text-lg font-semibold leading-tight',
                          today ? 'text-[#C84B31]' : 'text-[#181715]'
                        )}
                      >
                        {format(date, 'dd')}
                      </p>
                    </div>
                    {dayTasks.length > 0 && (
                      <span
                        className={cn(
                          'rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold',
                          today
                            ? 'bg-[#C84B31] text-[#F6F4EF]'
                            : 'bg-[#181715] text-[#F6F4EF]'
                        )}
                      >
                        {dayTasks.length}
                      </span>
                    )}
                  </button>

                  {/* Tasks inside day */}
                  <div className="flex-1 space-y-2 p-2.5">
                    {dayTasks.length === 0 ? (
                      <div className="flex h-full items-center justify-center py-8 text-center font-mono text-[11px] text-[#B0AAA1]">
                        —
                      </div>
                    ) : (
                      dayTasks.map((task) => (
                        <div
                          key={task.id}
                          onClick={() => handleTaskClick(task.id, task.project_id)}
                          className="cursor-pointer rounded-[5px] border border-[#E7E3DB] bg-[#FAF9F6] p-2.5 transition-colors hover:border-[#C84B31] hover:bg-white"
                        >
                          <div className="flex items-start gap-1.5">
                            <span
                              className={cn(
                                'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                                getPriorityDotClass(task.priority)
                              )}
                            />
                            <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#181715] group-hover/day:line-clamp-none">
                              {task.title}
                            </p>
                          </div>

                          {task.description && (
                            <p className="mt-1 hidden text-[11px] leading-relaxed text-[#6E6963] group-hover/day:block">
                              {task.description}
                            </p>
                          )}

                          <div className="mt-2 space-y-1 text-[10.5px] text-[#6E6963]">
                            {task.project && (
                              <p className="flex items-center gap-1 truncate font-medium text-[#44403B]">
                                <FolderOpen className="h-3 w-3 shrink-0 text-[#C84B31]" />
                                <span className="truncate">{task.project.name}</span>
                              </p>
                            )}
                            <p className="flex items-center gap-1 truncate">
                              <User className="h-3 w-3 shrink-0 text-[#8E8982]" />
                              <span className="truncate">{formatAssignee(task)}</span>
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ===== VUE MOIS (grille 7 colonnes + agrandissement & aperçu complet au survol) ===== */}
        {viewMode === 'month' && (
          <div className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
            {/* Weekday headers */}
            <div className="grid grid-cols-7 border-b border-[#E3DFD7] bg-[#FAF9F6]">
              {WEEKDAY_HEADERS.map((label) => (
                <div
                  key={label}
                  className="py-2.5 text-center font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E6963]"
                >
                  {label}
                </div>
              ))}
            </div>

            {/* Month cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-[#EFECE6]">
              {daysInRange.map((date) => {
                const dayKey = format(date, 'yyyy-MM-dd');
                const dayTasks = tasksByDay[dayKey] || [];
                const today = isToday(date);
                const inMonth = isInActiveMonth(date);

                const cellContent = (
                  <div
                    onClick={() => openDayView(date)}
                    className={cn(
                      'group relative flex min-h-[118px] cursor-pointer flex-col p-2.5 transition-all duration-200 ease-out hover:z-20 hover:scale-[1.04] hover:rounded-[5px] hover:border hover:border-[#C84B31] hover:bg-white hover:shadow-xl',
                      !inMonth && 'bg-[#FAF9F6] opacity-55',
                      today && 'bg-[#FBF1EE]/60'
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={cn(
                          'inline-flex h-6 w-6 items-center justify-center rounded-[4px] font-mono text-xs font-semibold',
                          today
                            ? 'bg-[#C84B31] text-[#F6F4EF]'
                            : 'text-[#181715]'
                        )}
                      >
                        {format(date, 'd')}
                      </span>
                      {dayTasks.length > 0 && (
                        <span className="font-mono text-[10px] font-semibold text-[#6E6963]">
                          {dayTasks.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      {dayTasks.slice(0, 3).map((task) => (
                        <div
                          key={task.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTaskClick(task.id, task.project_id);
                          }}
                          className="flex items-center gap-1.5 truncate rounded-[3px] border border-[#E7E3DB] bg-[#FAF9F6] px-1.5 py-0.5 text-[11px] font-medium text-[#181715] hover:border-[#C84B31]"
                        >
                          <span
                            className={cn(
                              'h-1.5 w-1.5 shrink-0 rounded-full',
                              getPriorityDotClass(task.priority)
                            )}
                          />
                          <span className="truncate">{task.title}</span>
                        </div>
                      ))}
                      {dayTasks.length > 3 && (
                        <p className="pl-1 font-mono text-[10px] font-medium text-[#C84B31]">
                          + {dayTasks.length - 3} autre{dayTasks.length - 3 > 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                  </div>
                );

                if (dayTasks.length === 0) {
                  return <div key={dayKey}>{cellContent}</div>;
                }

                return (
                  <HoverCard key={dayKey} openDelay={140} closeDelay={90}>
                    <HoverCardTrigger asChild>{cellContent}</HoverCardTrigger>
                    <HoverCardContent
                      side="top"
                      align="center"
                      className="z-50 w-80 rounded-[6px] border border-[#DDD8CE] bg-white p-4 shadow-xl"
                    >
                      <div className="mb-3 flex items-center justify-between border-b border-[#EFECE6] pb-2">
                        <p className="font-display text-sm font-semibold capitalize text-[#181715]">
                          {format(date, 'EEEE dd MMMM', { locale: fr })}
                        </p>
                        <span className="rounded-[4px] bg-[#181715] px-1.5 py-0.5 font-mono text-[10px] text-[#F6F4EF]">
                          {dayTasks.length} tâche{dayTasks.length > 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="max-h-60 space-y-2 overflow-y-auto">
                        {dayTasks.map((task) => (
                          <div
                            key={task.id}
                            onClick={() => handleTaskClick(task.id, task.project_id)}
                            className="cursor-pointer rounded-[5px] border border-[#E7E3DB] bg-[#FAF9F6] p-2.5 transition-colors hover:border-[#C84B31] hover:bg-white"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-[#181715]">{task.title}</p>
                              <Badge
                                className={cn(
                                  'shrink-0 rounded-[3px] border px-1.5 py-0 text-[10px] hover:bg-transparent',
                                  getStatusBadgeClass(task.status)
                                )}
                              >
                                {task.status}
                              </Badge>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] text-[#6E6963]">
                              {task.project && (
                                <span className="flex items-center gap-1 font-medium text-[#44403B]">
                                  <FolderOpen className="h-3 w-3 text-[#C84B31]" />
                                  {task.project.name}
                                </span>
                              )}
                              <span className="flex items-center gap-1">
                                <User className="h-3 w-3 text-[#8E8982]" />
                                {formatAssignee(task)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </HoverCardContent>
                  </HoverCard>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default WeeklyPlanning;
