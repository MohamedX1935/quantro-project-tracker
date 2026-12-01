import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { QuantroBrand } from "@/components/QuantroMark";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="paper-grid flex min-h-screen flex-col items-center justify-center bg-[#F6F4EF] px-6 text-center">
      <div className="mb-8">
        <QuantroBrand variant="light" />
      </div>
      <div className="w-full max-w-md rounded-[6px] border border-[#DDD8CE] bg-white p-10">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#C84B31]">Erreur 404</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-[#181715]">
          Page introuvable
        </h1>
        <p className="mt-3 text-sm text-[#6E6963]">
          L’adresse <code className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-xs text-[#181715]">{location.pathname}</code> ne correspond à aucune ressource.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-2 rounded-[5px] bg-[#181715] px-4 py-2.5 text-sm font-medium text-[#F6F4EF] transition-colors hover:bg-[#C84B31]"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour au tableau de bord
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
