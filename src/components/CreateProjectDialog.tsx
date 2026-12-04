import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { X, Users } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useProjects } from "@/contexts/ProjectContext";
import { useAuth, type User } from "@/contexts/AuthContext";
import { EmployeeSpecialtyPicker } from "@/components/EmployeeSpecialtyPicker";

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CreateProjectDialog = ({ open, onOpenChange }: CreateProjectDialogProps) => {
  const [projectName, setProjectName] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [priority, setPriority] = useState("moyenne");
  const [location, setLocation] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientIce, setClientIce] = useState("");
  const [poNumber, setPoNumber] = useState("");
  const [selectedEmployees, setSelectedEmployees] = useState<User[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  const { createProject } = useProjects();
  const { users } = useAuth();
  const employees = users.filter((u) => u.role === "employee");

  const handleToggleEmployee = (emp: User) => {
    setSelectedEmployees((prev) =>
      prev.some((e) => e.id === emp.id)
        ? prev.filter((e) => e.id !== emp.id)
        : [...prev, emp]
    );
  };

  const handleCreateProject = async () => {
    if (!projectName || !description || !deadline) {
      toast({
        title: "Champs manquants",
        description: "Veuillez remplir le nom, la description et la date limite.",
        variant: "destructive",
      });
      return;
    }

    setIsCreating(true);

    const success = await createProject({
      name: projectName,
      description,
      deadline,
      priority,
      location,
      client_name: clientName,
      client_ice: clientIce,
      po_number: poNumber,
      employeeIds: selectedEmployees.map((e) => e.id),
    });

    if (success) {
      toast({
        title: "Projet créé",
        description:
          selectedEmployees.length > 0
            ? `Le projet "${projectName}" a été créé avec ${selectedEmployees.length} membre(s).`
            : `Le projet "${projectName}" a été créé avec succès.`,
      });

      setProjectName("");
      setDescription("");
      setDeadline("");
      setPriority("moyenne");
      setLocation("");
      setClientName("");
      setClientIce("");
      setPoNumber("");
      setSelectedEmployees([]);
      onOpenChange(false);
    } else {
      toast({
        title: "Erreur",
        description: "Impossible de créer le projet. Veuillez réessayer.",
        variant: "destructive",
      });
    }

    setIsCreating(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-2xl">
        <DialogHeader className="border-b border-[#EFECE6] pb-3">
          <DialogTitle className="font-display text-xl text-[#181715]">
            Créer un nouveau projet
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6963]">
            Renseignez les informations du projet et constituez l’équipe par spécialité (survolez un profil pour voir sa disponibilité).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="projectName" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Nom du projet *
              </Label>
              <Input
                id="projectName"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Ex. Déploiement Fibre & Wi-Fi 7"
                className="rounded-[5px] border-[#D6D1C7]"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Description *
              </Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Décrivez le périmètre et les livrables..."
                rows={3}
                className="rounded-[5px] border-[#D6D1C7]"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="deadline" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Date limite *
              </Label>
              <Input
                id="deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="rounded-[5px] border-[#D6D1C7]"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Priorité
              </Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                  <SelectValue placeholder="Sélectionner une priorité" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="basse">Basse</SelectItem>
                  <SelectItem value="moyenne">Moyenne</SelectItem>
                  <SelectItem value="haute">Haute</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="location" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                Localisation / Site
              </Label>
              <Input
                id="location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ex. Casablanca — Technopark, Bâtiment B"
                className="rounded-[5px] border-[#D6D1C7]"
              />
            </div>

            {/* Bloc Contractuel & Rapprochement DAF (Loi 69-21) */}
            <div className="space-y-3 rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-3.5 sm:col-span-2">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6963]">
                Références Client & Commande (Rapprochement DAF / Loi 69-21)
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-[#44403B]">
                    Client / Maître d’ouvrage
                  </Label>
                  <Input
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Ex. Groupe Atlas SA"
                    className="h-9 rounded-[5px] border-[#D6D1C7] bg-white text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-[#44403B]">
                    N° BC / Marché / Contrat
                  </Label>
                  <Input
                    value={poNumber}
                    onChange={(e) => setPoNumber(e.target.value)}
                    placeholder="Ex. BC-2026-1048"
                    className="h-9 rounded-[5px] border-[#D6D1C7] bg-white font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-[#44403B]">
                    ICE du Client
                  </Label>
                  <Input
                    value={clientIce}
                    onChange={(e) => setClientIce(e.target.value)}
                    placeholder="0015..."
                    className="h-9 rounded-[5px] border-[#D6D1C7] bg-white font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section Équipe par spécialité */}
          <div className="space-y-3 border-t border-[#EFECE6] pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#C84B31]" />
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#181715]">
                  Constituer l’équipe par spécialité
                </Label>
              </div>
              <span className="font-mono text-[11px] text-[#6E6963]">
                {selectedEmployees.length} sélectionné{selectedEmployees.length > 1 ? "s" : ""}
              </span>
            </div>

            {selectedEmployees.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedEmployees.map((emp) => (
                  <Badge
                    key={emp.id}
                    className="flex items-center gap-1.5 rounded-[4px] border border-[#ECC6BC] bg-[#FBF1EE] px-2 py-0.5 text-xs font-medium text-[#181715] hover:bg-[#FBF1EE]"
                  >
                    <span>
                      {emp.firstName && emp.lastName
                        ? `${emp.firstName} ${emp.lastName}`
                        : emp.username}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleEmployee(emp)}
                      className="text-[#8F2816] hover:text-[#181715]"
                      aria-label="Retirer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}

            <EmployeeSpecialtyPicker
              employees={employees}
              selectedIds={selectedEmployees.map((e) => e.id)}
              onToggleEmployee={handleToggleEmployee}
              maxHeightClass="max-h-[240px]"
            />
          </div>
        </div>

        <DialogFooter className="border-t border-[#EFECE6] pt-4">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-[5px] border-[#D6D1C7]"
          >
            Annuler
          </Button>
          <Button
            onClick={handleCreateProject}
            disabled={isCreating}
            className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
          >
            {isCreating ? "Création..." : "Créer le projet"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CreateProjectDialog;
