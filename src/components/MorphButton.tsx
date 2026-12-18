import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type MorphState = "idle" | "loading" | "success";

interface MorphButtonProps extends ButtonProps {
  state: MorphState;
  /** Libellé pendant l'envoi (garder l'ellipse : « Envoi… »). */
  loadingLabel?: string;
  successLabel?: string;
  idleIcon?: React.ReactNode;
}

/** Coche tracée au moment du succès, plutôt qu'une icône qui apparaît d'un coup. */
const DrawnCheck = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
    <path
      d="M5 12.5l4.5 4.5L19 7.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ strokeDasharray: 24, animation: "check-draw 320ms var(--ease-out-quart) forwards" }}
    />
  </svg>
);

/**
 * Bouton d'envoi qui change de forme selon l'état : libellé → chargement → validé.
 * Le contenu glisse d'un état à l'autre au lieu d'être remplacé brutalement.
 */
export const MorphButton = React.forwardRef<HTMLButtonElement, MorphButtonProps>(
  ({ state, loadingLabel = "Envoi…", successLabel = "Enregistré", idleIcon, children, className, disabled, ...props }, ref) => {
    const content =
      state === "loading" ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {loadingLabel}
        </>
      ) : state === "success" ? (
        <>
          <DrawnCheck />
          {successLabel}
        </>
      ) : (
        <>
          {idleIcon}
          {children}
        </>
      );

    return (
      <Button
        ref={ref}
        disabled={disabled || state !== "idle"}
        aria-live="polite"
        className={cn(
          "transition-[color,background-color,transform] duration-300",
          state === "success" && "!bg-[#1E5641] !text-[#F6F4EF] disabled:opacity-100",
          state === "loading" && "disabled:opacity-90",
          className
        )}
        {...props}
      >
        <span
          key={state}
          className="inline-flex items-center gap-1.5 animate-in fade-in-0 slide-in-from-bottom-1 duration-200"
        >
          {content}
        </span>
      </Button>
    );
  }
);
MorphButton.displayName = "MorphButton";

export default MorphButton;
