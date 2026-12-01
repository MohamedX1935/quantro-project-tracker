import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Users, Search, Download, Plus, Eye, Grid, List, Mail } from "lucide-react";
import FilterDialog from "./FilterDialog";
import AssignEmployeeDialog from "./AssignEmployeeDialog";
import EmployeeDetailsDialog from "./EmployeeDetailsDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAllEmployeesStats } from "@/hooks/useEmployeeStats";
import { useAdminStats } from "@/hooks/useAdminStats";

const TeamDashboard = () => {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchTerm, setSearchTerm] = useState("");
  const [showAssignEmployee, setShowAssignEmployee] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [showEmployeeDetails, setShowEmployeeDetails] = useState(false);

  const { users } = useAuth();
  const { employeesStats, isLoading: employeesLoading } = useAllEmployeesStats();
  const { stats: adminStats, isLoading: adminLoading } = useAdminStats();

  const employees = users.filter((user) => user.role === "employee");
  const activeEmployeesCount = Object.values(employeesStats).filter((stats) => stats.isActive).length;

  const filteredEmployees = employees.filter((employee) => {
    const q = searchTerm.toLowerCase();
    return (
      employee.username.toLowerCase().includes(q) ||
      (employee.firstName && employee.firstName.toLowerCase().includes(q)) ||
      (employee.lastName && employee.lastName.toLowerCase().includes(q)) ||
      (employee.email && employee.email.toLowerCase().includes(q))
    );
  });

  const handleExport = () => {
    const rows = [
      ["username", "firstName", "lastName", "email", "active"],
      ...filteredEmployees.map((emp) => [
        emp.username,
        emp.firstName ?? "",
        emp.lastName ?? "",
        emp.email ?? "",
        employeesStats[emp.id]?.isActive ? "Actif" : "Inactif",
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quantro-equipe-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleViewEmployeeDetails = (employee: any) => {
    setSelectedEmployee(employee);
    setShowEmployeeDetails(true);
  };

  return (
    <div className="space-y-6">
      {/* Unified Hairline Metric Strip */}
      <section className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
        <div className="grid grid-cols-2 divide-y divide-[#E7E3DB] md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              Total collaborateurs
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#181715]">
              {employees.length}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">Inscrits</p>
          </div>

          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6E6963]">
              En mission
            </p>
            <p className="mt-2 font-mono-num text-3xl font-semibold text-[#1E5641]">
              {employeesLoading ? "—" : activeEmployeesCount}
            </p>
            <p className="mt-0.5 text-xs text-[#8E8982]">Avec tâches en cours</p>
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
            <p className="mt-0.5 text-xs text-[#8E8982]">Avec équipes</p>
          </div>
        </div>
      </section>

      {/* Controls */}
      <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
        <div className="relative w-full max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8982]" />
          <Input
            placeholder="Rechercher un collaborateur..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-10 rounded-[5px] border-[#D6D1C7] bg-white pl-10 text-sm text-[#181715] placeholder:text-[#9A948C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <FilterDialog type="team" />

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

      {/* Team Directory */}
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="border-b border-[#EFECE6] pb-4">
          <CardTitle className="font-display text-lg font-semibold text-[#181715]">
            Annuaire équipe ({filteredEmployees.length})
          </CardTitle>
          <CardDescription className="text-xs text-[#6E6963]">
            Collaborateurs enregistrés par le super-administrateur
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          {filteredEmployees.length > 0 ? (
            viewMode === "grid" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredEmployees.map((employee) => (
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
                            {employee.firstName && employee.lastName
                              ? `${employee.firstName} ${employee.lastName}`
                              : employee.username}
                          </h4>
                          {employeesStats[employee.id]?.isActive && (
                            <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10.5px] font-medium text-[#1E5641] hover:bg-[#EAF3EE]">
                              Actif
                            </Badge>
                          )}
                        </div>

                        <p className="font-mono text-xs text-[#6E6963]">@{employee.username}</p>

                        {employee.specialty && (
                          <Badge className="mt-1.5 rounded-[4px] border border-[#DDD8CE] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#C84B31] hover:bg-white">
                            {employee.specialty}
                          </Badge>
                        )}

                        {employee.email && (
                          <div className="mt-1.5 mb-3 flex items-center text-xs text-[#6E6963]">
                            <Mail className="mr-1.5 h-3 w-3 shrink-0 text-[#8E8982]" />
                            <span className="truncate">{employee.email}</span>
                          </div>
                        )}

                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-2 h-8 w-full rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:bg-[#EFECE6]"
                          onClick={() => handleViewEmployeeDetails(employee)}
                        >
                          <Eye className="mr-1.5 h-3.5 w-3.5" />
                          Voir le profil
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-[#EFECE6] rounded-[6px] border border-[#E3DFD7]">
                {filteredEmployees.map((employee) => (
                  <div
                    key={employee.id}
                    className="flex items-center justify-between bg-white px-4 py-3 transition-colors hover:bg-[#FAF9F6]"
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
                        <div className="flex items-center gap-2">
                          <h4 className="truncate text-sm font-medium text-[#181715]">
                            {employee.firstName && employee.lastName
                              ? `${employee.firstName} ${employee.lastName}`
                              : employee.username}
                          </h4>
                          {employeesStats[employee.id]?.isActive && (
                            <Badge className="rounded-[4px] border border-[#CBE1D5] bg-[#EAF3EE] text-[10.5px] font-medium text-[#1E5641] hover:bg-[#EAF3EE]">
                              Actif
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E6963]">
                          <span className="font-mono">@{employee.username}</span>
                          {employee.specialty && (
                            <span className="rounded-[4px] border border-[#DDD8CE] bg-[#F6F4EF] px-1.5 py-0.5 font-mono text-[10.5px] text-[#C84B31]">
                              {employee.specialty}
                            </span>
                          )}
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
                      className="rounded-[5px] border-[#D6D1C7] bg-white text-xs text-[#181715] hover:bg-[#EFECE6]"
                      onClick={() => handleViewEmployeeDetails(employee)}
                    >
                      <Eye className="mr-1.5 h-3.5 w-3.5" />
                      Profil
                    </Button>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="py-12 text-center">
              <Users className="mx-auto mb-3 h-7 w-7 text-[#9A948C]" />
              <h3 className="font-display text-base font-semibold text-[#181715]">
                Aucun collaborateur trouvé
              </h3>
              <p className="mt-1 text-sm text-[#6E6963]">
                Les comptes collaborateurs sont créés depuis l’espace super-administrateur.
              </p>
              <Button
                className="mt-4 rounded-[5px] bg-[#181715] text-xs font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
                onClick={() => setShowAssignEmployee(true)}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Assigner un employé
              </Button>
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
