import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Users } from "lucide-react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProjectProvider } from "@/contexts/ProjectContext";
import { AppShell } from "@/components/AppShell";
import Index from "./pages/Index";
import ProjectDetails from "./pages/ProjectDetails";
import NotFound from "./pages/NotFound";
import LoginPage from "./components/LoginPage";
import UserManagement from "./components/UserManagement";

const queryClient = new QueryClient();

const AppContent = () => {
  const { isAuthenticated, user, logout } = useAuth();

  if (!isAuthenticated || !user) {
    return <LoginPage />;
  }

  // Si l'utilisateur est root, afficher uniquement la gestion des utilisateurs dans le shell
  if (user.role === 'root') {
    return (
      <AppShell
        user={user}
        onLogout={logout}
        navItems={[{ id: 'users', label: 'Utilisateurs', icon: Users }]}
        activeNavId="users"
        onSelectNav={() => {}}
        pageTitle="Administration des comptes"
        pageSubtitle="Création, import CSV et révocation des accès administrateurs et employés"
      >
        <UserManagement />
      </AppShell>
    );
  }

  return (
    <ProjectProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/project/:projectId" element={<ProjectDetails />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ProjectProvider>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <AppContent />
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
