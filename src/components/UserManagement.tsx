import { useState, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Users,
  Plus,
  Trash2,
  UserPlus,
  Shield,
  User as UserIcon,
  Upload,
  FileText,
  Search,
  KeyRound,
} from "lucide-react";
import { passwordProblem, PASSWORD_MIN_LENGTH } from "@/lib/validators";
import { useAuth, type User } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import ConfirmDialog from "@/components/ConfirmDialog";

type CsvUserRecord = {
  username: string;
  role: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  specialty?: string;
};

const UserManagement = () => {
  const { user: currentUser, users, createUserDetailed, deleteUser, resetUserPassword } = useAuth();
  // Mots de passe temporaires générés par le serveur : affichés une seule fois, jamais stockés.
  const [issuedPasswords, setIssuedPasswords] = useState<{ username: string; password: string }[]>([]);
  const [userToReset, setUserToReset] = useState<User | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const isRoot = currentUser?.role === "root";
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "root" | "admin" | "employee">("ALL");
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [successorId, setSuccessorId] = useState<string>("");

  const [newUser, setNewUser] = useState({
    username: "",
    password: "",
    role: "employee" as "admin" | "employee",
    email: "",
    firstName: "",
    lastName: "",
    specialty: "",
  });
  const [error, setError] = useState("");
  const [importError, setImportError] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (!q) return true;
      const fullName = `${u.firstName || ""} ${u.lastName || ""}`.toLowerCase();
      return (
        u.username.toLowerCase().includes(q) ||
        fullName.includes(q) ||
        (u.email?.toLowerCase().includes(q) ?? false) ||
        (u.specialty?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [users, searchTerm, roleFilter]);

  const handleCreateUser = async () => {
    setError("");

    if (!newUser.username) {
      setError("L'identifiant est obligatoire.");
      return;
    }

    const pwdProblem = newUser.password ? passwordProblem(newUser.password) : null;
    if (pwdProblem) {
      setError(pwdProblem);
      return;
    }

    setIsCreating(true);
    const res = await createUserDetailed(newUser);
    setIsCreating(false);

    if (res.success) {
      if (res.temporaryPassword) {
        setIssuedPasswords([{ username: newUser.username, password: res.temporaryPassword }]);
      }
      toast({
        title: "Utilisateur créé",
        description: `Le compte ${newUser.username} a été créé avec succès.`,
      });
      setNewUser({
        username: "",
        password: "",
        role: "employee",
        email: "",
        firstName: "",
        lastName: "",
        specialty: "",
      });
      setIsCreateDialogOpen(false);
    } else {
      setError(res.error || "Impossible de créer cet utilisateur (identifiant ou email déjà utilisé).");
    }
  };

  // Administrateurs de la même entreprise pouvant reprendre les projets d'un chef de projet supprimé
  const successorCandidates = userToDelete
    ? users.filter(
        (u) =>
          u.role === "admin" &&
          u.id !== userToDelete.id &&
          u.organizationId === userToDelete.organizationId
      )
    : [];

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    const res = await deleteUser(userToDelete.id, successorId || undefined);
    setIsDeletingUser(false);

    if (res.success) {
      toast({
        title: "Utilisateur supprimé",
        description: `Le compte ${userToDelete.username} a été révoqué et supprimé.`,
      });
      setUserToDelete(null);
      setSuccessorId("");
    } else {
      toast({
        title: "Erreur",
        description:
          res.error || `Impossible de supprimer l'utilisateur ${userToDelete.username}.`,
        variant: "destructive",
      });
    }
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case "root":
        return <Shield className="h-4 w-4" />;
      case "admin":
        return <UserPlus className="h-4 w-4" />;
      default:
        return <UserIcon className="h-4 w-4" />;
    }
  };

  const getRoleBadgeClass = (role: string) => {
    switch (role) {
      case "root":
        return "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      case "admin":
        return "border-[#181715] bg-[#181715] text-[#F6F4EF]";
      default:
        return "border-[#DDD8CE] bg-white text-[#44403B]";
    }
  };

  const handleConfirmResetPassword = async () => {
    if (!userToReset) return;
    setIsResetting(true);
    const res = await resetUserPassword(userToReset.id);
    setIsResetting(false);
    if (res.success && res.temporaryPassword) {
      setIssuedPasswords([{ username: userToReset.username, password: res.temporaryPassword }]);
      setUserToReset(null);
    } else {
      toast({
        title: "Réinitialisation impossible",
        description: res.error || "Réessayez dans un instant.",
        variant: "destructive",
      });
    }
  };

  const parseCSVFile = (file: File): Promise<CsvUserRecord[]> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const csvText = e.target?.result as string;
          const lines = csvText.trim().split("\n");
          const headers = lines[0].split(",").map((h) => h.trim());

          const expectedHeaders = ["username", "role", "firstName", "lastName", "email"];
          const missingHeaders = expectedHeaders.filter((h) => !headers.includes(h));
          if (missingHeaders.length > 0) {
            reject(new Error(`Colonnes manquantes : ${missingHeaders.join(", ")}`));
            return;
          }

          const parsed: CsvUserRecord[] = [];
          for (let i = 1; i < lines.length; i++) {
            const values = lines[i].split(",").map((v) => v.trim());
            if (values.length !== headers.length) continue;

            const record: Record<string, string> = {};
            headers.forEach((header, index) => {
              record[header] = values[index];
            });

            if (record.username && record.role) {
              parsed.push(record as CsvUserRecord);
            }
          }

          resolve(parsed);
        } catch {
          reject(new Error("Erreur lors de la lecture du fichier CSV."));
        }
      };
      reader.onerror = () => reject(new Error("Erreur lors de la lecture du fichier."));
      reader.readAsText(file);
    });
  };

  const handleImportCSV = async () => {
    if (!fileInputRef.current?.files?.[0]) {
      setImportError("Veuillez sélectionner un fichier CSV.");
      return;
    }

    setIsImporting(true);
    setImportError("");

    try {
      const file = fileInputRef.current.files[0];
      const imported = await parseCSVFile(file);

      if (imported.length === 0) {
        setImportError("Aucun utilisateur valide trouvé dans le fichier.");
        return;
      }

      let successCount = 0;
      let errorCount = 0;
      const errors: string[] = [];
      const generated: { username: string; password: string }[] = [];

      for (const userData of imported) {
        if (!["admin", "employee"].includes(userData.role)) {
          errors.push(`Rôle invalide pour ${userData.username} : ${userData.role}`);
          errorCount++;
          continue;
        }

        const csvPwdProblem = userData.password ? passwordProblem(userData.password) : null;
        if (csvPwdProblem) {
          errors.push(`${userData.username} : ${csvPwdProblem}`);
          errorCount++;
          continue;
        }

        const res = await createUserDetailed({
          username: userData.username,
          password: userData.password || undefined,
          role: userData.role as "admin" | "employee",
          email: userData.email || "",
          firstName: userData.firstName || "",
          lastName: userData.lastName || "",
          specialty: userData.specialty || "",
        });

        if (res.success) {
          successCount++;
          if (res.temporaryPassword) {
            generated.push({ username: userData.username, password: res.temporaryPassword });
          }
        } else {
          errors.push(`${userData.username} : ${res.error || "échec"}`);
          errorCount++;
        }
      }

      if (generated.length > 0) setIssuedPasswords(generated);

      toast({
        title: "Import terminé",
        description: `${successCount} utilisateur(s) créé(s)${errorCount > 0 ? `, ${errorCount} erreur(s)` : "."}`,
      });

      if (errors.length > 0) {
        setImportError(`Erreurs : ${errors.slice(0, 3).join(", ")}${errors.length > 3 ? "…" : ""}`);
      } else {
        setIsImportDialogOpen(false);
      }

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Erreur lors de l'import.");
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Barre de recherche, filtres et actions */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Rechercher par nom, identifiant, email, spécialité…"
              className="h-10 rounded-[5px] border-[#D6D1C7] bg-white pl-10 text-sm text-[#181715]"
            />
          </div>

          <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as typeof roleFilter)}>
            <SelectTrigger className="h-10 w-full rounded-[5px] border-[#D6D1C7] bg-white text-xs sm:w-44">
              <SelectValue placeholder="Tous les rôles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous les rôles ({users.length})</SelectItem>
              <SelectItem value="root">Super-Admin</SelectItem>
              <SelectItem value="admin">Direction / Chefs</SelectItem>
              <SelectItem value="employee">Collaborateurs</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Dialog open={isImportDialogOpen} onOpenChange={setIsImportDialogOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                className="h-10 rounded-[5px] border-[#D6D1C7] bg-white px-3.5 text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
              >
                <Upload className="mr-1.5 h-4 w-4 text-[#C84B31]" />
                Importer CSV
              </Button>
            </DialogTrigger>

            <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-lg">
              <DialogHeader className="border-b border-[#EFECE6] pb-3">
                <DialogTitle className="font-display text-lg text-[#181715]">
                  Importer des utilisateurs
                </DialogTitle>
                <DialogDescription className="text-xs text-[#6E6963]">
                  Créez plusieurs comptes simultanément depuis un fichier CSV.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label htmlFor="csvFile" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Fichier CSV
                  </Label>
                  <Input
                    id="csvFile"
                    type="file"
                    accept=".csv"
                    ref={fileInputRef}
                    onChange={() => setImportError("")}
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="rounded-[5px] border border-[#DDD8CE] bg-[#F6F4EF] p-4">
                  <div className="flex items-start gap-2.5">
                    <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#C84B31]" />
                    <div>
                      <h4 className="text-sm font-medium text-[#181715]">Format CSV requis :</h4>
                      <code className="mt-1.5 block rounded-[4px] border border-[#DDD8CE] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#181715]">
                        username,password,role,firstName,lastName,email,specialty
                      </code>
                      <p className="mt-2 text-xs leading-relaxed text-[#6E6963]">
                        • <strong>username</strong> et <strong>role</strong> (`admin` ou `employee`) sont obligatoires. <strong>password</strong> est facultatif ({PASSWORD_MIN_LENGTH} car. min., lettres et chiffres) : laissé vide, un mot de passe temporaire est généré et devra être changé à la première connexion.
                        <br />• <strong>firstName</strong>, <strong>lastName</strong>, <strong>email</strong> et <strong>specialty</strong> sont optionnels.
                      </p>
                    </div>
                  </div>
                </div>

                {importError && (
                  <Alert variant="destructive" className="rounded-[5px] border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]">
                    <AlertDescription className="text-xs">{importError}</AlertDescription>
                  </Alert>
                )}
              </div>

              <DialogFooter className="border-t border-[#EFECE6] pt-3">
                <Button
                  variant="outline"
                  onClick={() => setIsImportDialogOpen(false)}
                  className="rounded-[5px] border-[#D6D1C7]"
                >
                  Annuler
                </Button>
                <Button
                  onClick={handleImportCSV}
                  disabled={isImporting}
                  className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  {isImporting ? "Import en cours…" : "Lancer l’import"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button className="h-10 rounded-[5px] bg-[#181715] px-4 text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]">
                <Plus className="mr-1.5 h-4 w-4" />
                Nouvel utilisateur
              </Button>
            </DialogTrigger>

            <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
              <DialogHeader className="border-b border-[#EFECE6] pb-3">
                <DialogTitle className="font-display text-lg text-[#181715]">
                  Créer un nouvel utilisateur
                </DialogTitle>
                <DialogDescription className="text-xs text-[#6E6963]">
                  Provisionnez un compte chef de projet ou collaborateur.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="firstName" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                      Prénom
                    </Label>
                    <Input
                      id="firstName"
                      value={newUser.firstName}
                      onChange={(e) => setNewUser((prev) => ({ ...prev, firstName: e.target.value }))}
                      placeholder="Prénom"
                      className="rounded-[5px] border-[#D6D1C7]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lastName" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                      Nom
                    </Label>
                    <Input
                      id="lastName"
                      value={newUser.lastName}
                      onChange={(e) => setNewUser((prev) => ({ ...prev, lastName: e.target.value }))}
                      placeholder="Nom"
                      className="rounded-[5px] border-[#D6D1C7]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="username" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Identifiant *
                  </Label>
                  <Input
                    id="username"
                    value={newUser.username}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, username: e.target.value }))}
                    placeholder="prenom.nom"
                    required
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Mot de passe (facultatif)
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={newUser.password}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, password: e.target.value }))}
                    placeholder={`Vide = temporaire généré · ${PASSWORD_MIN_LENGTH} car. min.`}
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="adresse@entreprise.com"
                    className="rounded-[5px] border-[#D6D1C7]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="role" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                    Rôle *
                  </Label>
                  <Select
                    value={newUser.role}
                    onValueChange={(value) =>
                      setNewUser((prev) => ({ ...prev, role: value as "admin" | "employee" }))
                    }
                  >
                    <SelectTrigger className="rounded-[5px] border-[#D6D1C7]">
                      <SelectValue placeholder="Sélectionner un rôle" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Direction / Chef de projet</SelectItem>
                      <SelectItem value="employee">Collaborateur</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {newUser.role === "employee" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="specialty" className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
                      Spécialité
                    </Label>
                    <Input
                      id="specialty"
                      list="quantro-specialties"
                      value={newUser.specialty}
                      onChange={(e) => setNewUser((prev) => ({ ...prev, specialty: e.target.value }))}
                      placeholder="Ex. Réseau & Infrastructure, Énergie & Audit…"
                      className="rounded-[5px] border-[#D6D1C7]"
                    />
                    <datalist id="quantro-specialties">
                      <option value="Réseau & Infrastructure" />
                      <option value="Énergie & Audit" />
                      <option value="Développement & Produit" />
                      <option value="Maintenance & Logistique" />
                    </datalist>
                  </div>
                )}

                {error && (
                  <Alert variant="destructive" className="rounded-[5px] border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]">
                    <AlertDescription className="text-xs">{error}</AlertDescription>
                  </Alert>
                )}
              </div>

              <DialogFooter className="border-t border-[#EFECE6] pt-3">
                <Button
                  variant="outline"
                  onClick={() => setIsCreateDialogOpen(false)}
                  className="rounded-[5px] border-[#D6D1C7]"
                >
                  Annuler
                </Button>
                <Button
                  onClick={handleCreateUser}
                  disabled={isCreating}
                  className="rounded-[5px] bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]"
                >
                  {isCreating ? "Création…" : "Créer l’utilisateur"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Liste des utilisateurs */}
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="border-b border-[#EFECE6]">
          <CardTitle className="flex items-center gap-2 font-display text-lg text-[#181715]">
            <Users className="h-5 w-5 text-[#C84B31]" />
            Comptes de l’organisation ({filteredUsers.length})
          </CardTitle>
          <CardDescription className="text-xs text-[#6E6963]">
            Gérez les accès Super-Admin, Direction et Collaborateurs
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          {filteredUsers.length > 0 ? (
            <div className="space-y-2.5">
              {filteredUsers.map((account) => {
                const displayName =
                  account.firstName && account.lastName
                    ? `${account.firstName} ${account.lastName}`
                    : account.username;

                return (
                  <div
                    key={account.id}
                    className="flex items-center justify-between gap-4 rounded-[6px] border border-[#E3DFD7] bg-[#FAF9F6] p-4 transition-colors hover:border-[#BDB6AA]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[5px] bg-[#181715] text-[#F6F4EF]">
                        {getRoleIcon(account.role)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="truncate font-display text-sm font-semibold text-[#181715]">
                            {displayName}
                          </h4>
                          <Badge
                            className={`rounded-[4px] border text-[10.5px] font-medium hover:bg-transparent ${getRoleBadgeClass(account.role)}`}
                          >
                            {account.role === "root"
                              ? "Super-Admin"
                              : account.role === "admin"
                              ? "Direction"
                              : "Collaborateur"}
                          </Badge>
                          {account.specialty && (
                            <Badge className="rounded-[4px] border border-[#ECC6BC] bg-[#FBF1EE] font-mono text-[10px] font-medium text-[#C84B31] hover:bg-[#FBF1EE]">
                              {account.specialty}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#6E6963]">
                          @{account.username}
                          {account.email ? ` · ${account.email}` : ""}
                        </p>
                      </div>
                    </div>

                    {account.role !== "root" &&
                      (isRoot || account.role === "employee") &&
                      account.id !== currentUser?.id && (
                      <div className="flex shrink-0 gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setUserToReset(account)}
                        className="h-8 shrink-0 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-[#44403B] hover:bg-[#F1EEE8]"
                        title="Réinitialiser le mot de passe"
                        aria-label={`Réinitialiser le mot de passe de ${account.username}`}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Supprimer le compte ${account.username}`}
                        onClick={() => setUserToDelete(account)}
                        className="h-8 shrink-0 rounded-[5px] border-[#E8B4A8] bg-white px-2.5 text-[#8F2816] hover:bg-[#FCECE9]"
                        title="Supprimer ce compte"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-[#6E6963]">
              Aucun compte ne correspond à votre recherche.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modale de confirmation de suppression sécurisée */}
      <ConfirmDialog
        open={!!userToDelete}
        onOpenChange={(o) => {
          if (!o) {
            setUserToDelete(null);
            setSuccessorId("");
          }
        }}
        title="Supprimer ce compte utilisateur ?"
        description={
          userToDelete
            ? `Vous êtes sur le point de révoquer et supprimer définitivement le compte de ${
                userToDelete.firstName && userToDelete.lastName
                  ? `${userToDelete.firstName} ${userToDelete.lastName} (@${userToDelete.username})`
                  : `@${userToDelete.username}`
              }. Cette action est irréversible.`
            : ""
        }
        confirmLabel="Supprimer le compte"
        variant="destructive"
        holdToConfirm
        isLoading={isDeletingUser}
        onConfirm={handleConfirmDeleteUser}
      >
        {userToDelete?.role === "admin" && (
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-[#44403B]">
              Successeur sur ses projets
            </Label>
            <Select value={successorId} onValueChange={setSuccessorId}>
              <SelectTrigger className="rounded-[5px] border-[#D6D1C7] text-sm">
                <SelectValue placeholder="Requis s'il est responsable de projets" />
              </SelectTrigger>
              <SelectContent>
                {successorCandidates.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.firstName && u.lastName ? `${u.firstName} ${u.lastName}` : `@${u.username}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!userToReset}
        onOpenChange={(o) => {
          if (!o) setUserToReset(null);
        }}
        title="Réinitialiser le mot de passe ?"
        description={
          userToReset
            ? `Un mot de passe temporaire sera généré pour @${userToReset.username}. Son mot de passe actuel cessera de fonctionner et il devra en choisir un nouveau à la prochaine connexion.`
            : ""
        }
        confirmLabel="Réinitialiser"
        isLoading={isResetting}
        onConfirm={handleConfirmResetPassword}
      />

      <Dialog
        open={issuedPasswords.length > 0}
        onOpenChange={(o) => {
          if (!o) setIssuedPasswords([]);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mot(s) de passe temporaire(s)</DialogTitle>
            <DialogDescription>
              Transmettez-les par un canal sûr. Ils ne seront plus affichés après fermeture, et
              chaque personne devra choisir son propre mot de passe à la première connexion.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {issuedPasswords.map((p) => (
              <li
                key={p.username}
                className="flex items-center justify-between gap-3 rounded-[5px] border border-[#E3DFD7] bg-[#FAF9F6] px-3 py-2"
              >
                <span className="truncate text-sm">@{p.username}</span>
                <code className="select-all font-mono text-sm">{p.password}</code>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(issuedPasswords.map((p) => `${p.username};${p.password}`).join("\n"))
                  .then(() => toast({ title: "Copié dans le presse-papiers" }))
              }
            >
              Copier
            </Button>
            <Button onClick={() => setIssuedPasswords([])}>J’ai noté</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default UserManagement;
