import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface HoldToConfirmButtonProps {
  label: string;
  onConfirm: () => void | Promise<void>;
  isLoading?: boolean;
  disabled?: boolean;
  /** Durée d'appui nécessaire, en millisecondes. */
  holdMs?: number;
  className?: string;
}

/**
 * Bouton « maintenir pour confirmer » pour les suppressions irréversibles :
 * un clic accidentel ne supprime rien, il faut garder le doigt (ou Espace / Entrée)
 * appuyé pendant que la jauge se remplit.
 */
export const HoldToConfirmButton = ({
  label,
  onConfirm,
  isLoading = false,
  disabled = false,
  holdMs = 1100,
  className,
}: HoldToConfirmButtonProps) => {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef<number>();
  const completed = useRef(false);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    setHolding(false);
  }, []);

  const start = useCallback(() => {
    if (disabled || isLoading) return;
    setHint(false);
    completed.current = false;
    setHolding(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      completed.current = true;
      setHolding(false);
      void onConfirm();
    }, holdMs);
  }, [disabled, isLoading, holdMs, onConfirm]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      start();
    }
  };
  const onKeyUp = (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "Enter") cancel();
  };

  return (
    <div className="flex flex-col items-stretch gap-1 sm:items-end">
      <button
        type="button"
        disabled={disabled || isLoading}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          start();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={cancel}
        onClick={() => {
          // Un simple clic ne suffit pas : on explique le geste attendu
          if (!completed.current) setHint(true);
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`Maintenir pour ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
        aria-describedby="hold-to-confirm-hint"
        className={cn(
          "relative inline-flex h-10 w-full select-none sm:w-auto items-center justify-center gap-1.5 overflow-hidden rounded-[5px] border border-[#B43622] bg-[#FCECE9] px-4 text-xs font-medium text-[#8F2816] transition-transform duration-150 ease-[var(--ease-out-quart)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60",
          holding && "scale-[0.98]",
          className
        )}
      >
        {/* Jauge qui se remplit de gauche à droite pendant l'appui */}
        <span
          aria-hidden="true"
          className="absolute inset-0 origin-left bg-[#B43622]"
          style={{
            transform: `scaleX(${holding ? 1 : 0})`,
            transition: holding
              ? `transform ${holdMs}ms linear`
              : "transform 220ms var(--ease-out-quart)",
          }}
        />
        <span
          className={cn(
            "relative inline-flex items-center gap-1.5 transition-colors duration-300",
            holding && "text-[#F6F4EF]"
          )}
        >
          {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {isLoading ? "Suppression…" : label}
        </span>
      </button>
      <span
        id="hold-to-confirm-hint"
        className={cn(
          "font-mono text-[10px] uppercase tracking-[0.12em] transition-colors",
          hint ? "text-center text-[#B43622] sm:text-right" : "text-center text-[#9A948C] sm:text-right"
        )}
      >
        Maintenir appuyé pour confirmer
      </span>
    </div>
  );
};

export default HoldToConfirmButton;
