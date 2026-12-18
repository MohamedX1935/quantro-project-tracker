import type React from "react";
import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive" | "success";
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  children?: React.ReactNode;
  /** Suppressions irréversibles : il faut maintenir le bouton appuyé pour confirmer. */
  holdToConfirm?: boolean;
}

export const ConfirmDialog = ({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  variant = "default",
  isLoading = false,
  onConfirm,
  children,
  holdToConfirm = false,
}: ConfirmDialogProps) => {
  const confirmClasses =
    variant === "destructive"
      ? "bg-[#B43622] text-[#F6F4EF] hover:bg-[#8F2816]"
      : variant === "success"
      ? "bg-[#1E5641] text-[#F6F4EF] hover:bg-[#174332]"
      : "bg-[#181715] text-[#F6F4EF] hover:bg-[#C84B31]";

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isLoading && onOpenChange(next)}>
      <AlertDialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-lg font-semibold text-[#181715]">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed text-[#6E6963]">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className="mt-2 border-t border-[#EFECE6] pt-4 sm:items-start">
          <AlertDialogCancel
            disabled={isLoading}
            className="rounded-[5px] border-[#D6D1C7] bg-white text-xs font-medium text-[#181715] hover:bg-[#EFECE6]"
          >
            {cancelLabel}
          </AlertDialogCancel>
          {holdToConfirm ? (
            <HoldToConfirmButton label={confirmLabel} onConfirm={onConfirm} isLoading={isLoading} />
          ) : (
          <AlertDialogAction
            disabled={isLoading}
            onClick={(e) => {
              e.preventDefault();
              void onConfirm();
            }}
            className={cn("rounded-[5px] text-xs font-medium", confirmClasses)}
          >
            {isLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {confirmLabel}
          </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default ConfirmDialog;
