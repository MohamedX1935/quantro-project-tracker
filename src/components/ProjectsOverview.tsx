import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Search, Plus, Calendar, MapPin, Trash2, ArrowUpRight } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import FilterDialog from "./FilterDialog";
import CreateProjectDialog from "./CreateProjectDialog";
import { useProjects } from "@/contexts/ProjectContext";
import { useToast } from "@/hooks/use-toast";

const ProjectsOverview = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateProject, setShowCreateProject] = useState(false);
  const navigate = useNavigate();

  const { projects, isLoading, deleteProject } = useProjects();
  const { toast } = useToast();

  const filteredProjects = projects.filter(
    (project) =>
      project.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      project.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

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

  const handleViewDetails = (project: any) => {
    navigate(`/project/${project.id}`);
  };

  const handleDeleteProject = async (projectId: string, projectName: string) => {
    const success = await deleteProject(projectId);
    if (success) {
      toast({
        title: "Projet supprimé",
        description: `Le projet "${projectName}" a été supprimé avec succès.`,
      });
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

  return (
    <div className="space-y-6">
      {/* Search and Actions Bar */}
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
          <Input
            placeholder="Rechercher un projet ou une description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-10 rounded-[5px] border-[#D6D1C7] bg-white pl-10 text-sm text-[#181715] placeholder:text-[#9A948C]"
          />
        </div>

        <div className="flex items-center gap-2">
          <FilterDialog type="projects" />
          <Button
            className="h-10 rounded-[5px] bg-[#181715] px-4 text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
            onClick={() => setShowCreateProject(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Nouveau projet
          </Button>
        </div>
      </div>

      {/* Projects Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        {filteredProjects.map((project) => (
          <Card
            key={project.id}
            className="group relative flex flex-col justify-between overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white shadow-none transition-colors hover:border-[#181715]"
          >
            <div className="h-[3px] w-full bg-[#EFECE6] transition-colors group-hover:bg-[#C84B31]" />
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <CardTitle className="line-clamp-1 font-display text-lg font-semibold text-[#181715] transition-colors group-hover:text-[#C84B31]">
                    {project.name}
                  </CardTitle>
                  <CardDescription className="mt-1.5 line-clamp-2 text-sm text-[#6E6963]">
                    {project.description}
                  </CardDescription>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge className={`rounded-[4px] text-[11px] font-medium hover:bg-transparent ${getPriorityBadge(project.priority)}`}>
                    {project.priority}
                  </Badge>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 rounded-[4px] p-0 text-[#8E8982] hover:bg-[#FCECE9] hover:text-[#B43622]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="rounded-[6px] border-[#DDD8CE] bg-white">
                      <AlertDialogHeader>
                        <AlertDialogTitle className="font-display text-[#181715]">
                          Supprimer le projet
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-[#6E6963]">
                          Êtes-vous sûr de vouloir supprimer le projet « {project.name} » ? Cette action est irréversible.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-[5px] border-[#D6D1C7]">
                          Annuler
                        </AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => handleDeleteProject(project.id, project.name)}
                          className="rounded-[5px] bg-[#B43622] text-white hover:bg-[#8F2816]"
                        >
                          Supprimer
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 border-t border-[#EFECE6] pt-3.5 text-xs text-[#6E6963]">
                <div className="flex items-center font-mono-num">
                  <Calendar className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#8E8982]" />
                  <span className="truncate">
                    {new Date(project.deadline).toLocaleDateString("fr-FR")}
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
                onClick={() => handleViewDetails(project)}
              >
                <span>Ouvrir le dossier</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <CreateProjectDialog open={showCreateProject} onOpenChange={setShowCreateProject} />

      {filteredProjects.length === 0 && !isLoading && (
        <div className="rounded-[6px] border border-dashed border-[#D6D1C7] bg-white py-14 text-center">
          <Search className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
          <h3 className="font-display text-base font-semibold text-[#181715]">
            Aucun projet trouvé
          </h3>
          <p className="mt-1 text-sm text-[#6E6963]">
            Commencez par créer votre premier projet dans Quantro.
          </p>
          <Button
            className="mt-5 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
            onClick={() => setShowCreateProject(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Créer un projet
          </Button>
        </div>
      )}
    </div>
  );
};

export default ProjectsOverview;
