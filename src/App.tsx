import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { OrganizationProvider } from "@/contexts/OrganizationContext";
import { ProjectProvider } from "@/contexts/ProjectContext";
import { lazy, Suspense } from "react";
import { SectionFallback } from "./components/SectionFallback";

// Pages chargées à la demande (l'écran de connexion reste dans le paquet initial)
const Index = lazy(() => import("./pages/Index"));
const ProjectDetails = lazy(() => import("./pages/ProjectDetails"));
const NotFound = lazy(() => import("./pages/NotFound"));
import LoginPage from "./components/LoginPage";
import { ForcePasswordChange } from "./components/ForcePasswordChange";

const queryClient = new QueryClient();

const AppContent = () => {
  const { isAuthenticated, user, mustChangePassword } = useAuth();

  if (!isAuthenticated || !user) {
    return <LoginPage />;
  }

  if (mustChangePassword) {
    return <ForcePasswordChange />;
  }

  // Super-Admin (root), Direction (admin) et Collaborateur (employee) partagent le routeur complet ;
  // root accède à tous les modules + l'onglet exclusif Utilisateurs.
  return (
    <OrganizationProvider>
      <ProjectProvider>
        <BrowserRouter>
          <Suspense fallback={<SectionFallback />}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/project/:projectId" element={<ProjectDetails />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ProjectProvider>
    </OrganizationProvider>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <AppContent />
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
