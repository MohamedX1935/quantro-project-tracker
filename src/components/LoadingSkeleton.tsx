import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

interface LoadingSkeletonProps {
  /** Texte lu par les lecteurs d'écran (ex. « Chargement des projets… »). */
  label: string;
  /** Cartes en grille (projets) ou lignes empilées (tâches, rapports, demandes). */
  variant?: "cards" | "rows";
  count?: number;
}

/**
 * Squelettes qui reprennent la forme du contenu attendu, au lieu d'un simple
 * texte « Chargement… ». Affichés après un court délai pour éviter le
 * clignotement quand la réponse est quasi instantanée.
 */
export const LoadingSkeleton = ({ label, variant = "rows", count = 3 }: LoadingSkeletonProps) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setVisible(true), 180);
    return () => window.clearTimeout(t);
  }, []);

  const items = Array.from({ length: count });

  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {visible && variant === "cards" && (
        <div aria-hidden="true" className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {items.map((_, i) => (
            <div key={i} className="overflow-hidden rounded-[6px] border border-[#DDD8CE] bg-white">
              <div className="h-[3px] w-full bg-[#EFECE6]" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <div className="pt-2">
                  <Skeleton className="h-1.5 w-full" />
                </div>
                <div className="flex gap-2 pt-1">
                  <Skeleton className="h-6 w-16" />
                  <Skeleton className="h-6 w-24" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {visible && variant === "rows" && (
        <div aria-hidden="true" className="space-y-3">
          {items.map((_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-[6px] border border-[#DDD8CE] bg-white p-4">
              <Skeleton className="h-9 w-9 shrink-0 rounded-[5px]" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
              <Skeleton className="hidden h-6 w-20 sm:block" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default LoadingSkeleton;
