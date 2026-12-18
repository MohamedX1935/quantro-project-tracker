import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, matchPath } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { OrganizationProvider } from "@/contexts/OrganizationContext";
import { ProjectProvider } from "@/contexts/ProjectContext";
import { lazy, Suspense } from "react";
import { SectionFallback } from "./components/SectionFallback";
import { UpdateBanner } from "./components/PwaPrompts";
import { importWithReload } from "./lib/pwa";

// Pages chargées à la demande (l'écran de connexion reste dans le paquet initial)
const Index = lazy(importWithReload(() => import("./pages/Index")));
const ProjectDetails = lazy(importWithReload(() => import("./pages/ProjectDetails")));
const NotFound = lazy(importWithReload(() => import("./pages/NotFound")));
const LegalPage = lazy(importWithReload(() => import("./pages/legal/LegalPage")));
const ReceptionPage = lazy(importWithReload(() => import("./pages/ReceptionPage")));
import LoginPage from "./components/LoginPage";
import { ForcePasswordChange } from "./components/ForcePasswordChange";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { setMonitoringUser } from "./lib/monitoring";
import { useEffect } from "react";

// Adresses de l'espace connecté : sans session, elles mènent à l'écran de connexion
const APP_ROUTES = ["/", "/project/:projectId"];

const queryClient = new QueryClient();

const PrivateApp = () => {
  const { isAuthenticated, user, mustChangePassword } = useAuth();
  const location = useLocation();

  useEffect(() => {
    setMonitoringUser(user?.id ?? null, user?.organizationId);
  }, [user?.id, user?.organizationId]);

  if (!isAuthenticated || !user) {
    // Adresse inconnue sans session : vraie page 404 plutôt qu'un formulaire de connexion
    const isAppRoute = APP_ROUTES.some((pattern) => matchPath(pattern, location.pathname));
    return isAppRoute ? <LoginPage /> : <NotFound />;
  }

  if (mustChangePassword) {
    return <ForcePasswordChange />;
  }

  // Super-Admin (root), Direction (admin) et Collaborateur (employee) partagent le routeur complet ;
  // root accède à tous les modules + l'onglet exclusif Utilisateurs.
  return (
    <OrganizationProvider>
      <ProjectProvider>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/project/:projectId" element={<ProjectDetails />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </ProjectProvider>
    </OrganizationProvider>
  );
};

const AppContent = () => (
  <BrowserRouter>
    <Suspense fallback={<SectionFallback />}>
      <Routes>
        {/* Pages publiques, accessibles sans compte */}
        <Route path="/mentions-legales" element={<LegalPage slug="mentions-legales" />} />
        <Route path="/confidentialite" element={<LegalPage slug="confidentialite" />} />
        <Route path="/cgu" element={<LegalPage slug="cgu" />} />
        {/* Lien de réception envoyé au client (sans compte) */}
        <Route path="/reception/:token" element={<ReceptionPage />} />
        <Route path="*" element={<PrivateApp />} />
      </Routes>
    </Suspense>
  </BrowserRouter>
);

const App = () => (
  <AppErrorBoundary>
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <UpdateBanner />
        <AppContent />
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
  </AppErrorBoundary>
);

export default App;
