import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Eraser, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface SignaturePadHandle {
  clear: () => void;
  isEmpty: () => boolean;
  toPngBlob: () => Promise<Blob | null>;
}

interface SignaturePadProps {
  onChange?: (hasSignature: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Pavé de signature tactile client sur smartphone / tablette / souris.
 * Conformité CNDP (Loi 09-08) : AUCUNE donnée biométrique dynamique (vitesse, pression,
 * accélération ou chronométrie du tracé) n'est capturée ni stockée — seul le rendu
 * graphique statique uniforme (PNG) est produit.
 */
const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(
  ({ onChange, disabled = false, className }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const isDrawingRef = useRef(false);
    const lastPointRef = useRef<{ x: number; y: number } | null>(null);
    const hasDrawnRef = useRef(false);
    const [hasSignature, setHasSignature] = useState(false);

    const setupCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, rect.width, rect.height);

      // Trait d'encre uniforme (aucune modulation par pression biométrique)
      ctx.strokeStyle = "#181715";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      hasDrawnRef.current = false;
      setHasSignature(false);
      onChange?.(false);
    }, [onChange]);

    useEffect(() => {
      setupCanvas();
    }, [setupCanvas]);

    const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (disabled) return;
      e.preventDefault();
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);

      const pt = getCanvasCoords(e);
      isDrawingRef.current = true;
      lastPointRef.current = pt;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = "#181715";
      ctx.fill();

      if (!hasDrawnRef.current) {
        hasDrawnRef.current = true;
        setHasSignature(true);
        onChange?.(true);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (disabled || !isDrawingRef.current) return;
      e.preventDefault();
      const canvas = canvasRef.current;
      const prev = lastPointRef.current;
      if (!canvas || !prev) return;

      const next = getCanvasCoords(e);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.strokeStyle = "#181715";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(next.x, next.y);
      ctx.stroke();

      lastPointRef.current = next;
    };

    const stopDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      lastPointRef.current = null;
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignorer si déjà relâché
      }
    };

    const clear = useCallback(() => {
      setupCanvas();
    }, [setupCanvas]);

    const toPngBlob = useCallback(async (): Promise<Blob | null> => {
      const canvas = canvasRef.current;
      if (!canvas || !hasDrawnRef.current) return null;
      return new Promise<Blob | null>((resolve) => {
        canvas.toBlob((blob) => resolve(blob), "image/png", 0.92);
      });
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        clear,
        isEmpty: () => !hasDrawnRef.current,
        toPngBlob,
      }),
      [clear, toPngBlob]
    );

    return (
      <div className={cn("space-y-2", className)}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
            <PenLine className="h-3.5 w-3.5 text-[#C84B31]" />
            Signature manuscrite au doigt ou stylet
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={clear}
            disabled={disabled || !hasSignature}
            className="h-7 rounded-[4px] border-[#D6D1C7] bg-white px-2.5 text-[11px] text-[#44403B] hover:border-[#181715]"
          >
            <Eraser className="mr-1 h-3 w-3" />
            Effacer
          </Button>
        </div>

        <div
          className={cn(
            "relative overflow-hidden rounded-[5px] border bg-white",
            hasSignature ? "border-[#181715]" : "border-[#D6D1C7]",
            disabled && "opacity-60"
          )}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stopDrawing}
            onPointerCancel={stopDrawing}
            className="block h-36 w-full cursor-crosshair touch-none select-none bg-white"
          />

          {/* Ligne guide de signature non capturée dans le canvas */}
          <div className="pointer-events-none absolute inset-x-5 bottom-6 border-b border-dashed border-[#D6D1C7]">
            <span className="absolute -top-4 left-0 font-mono text-[11px] text-[#9A948C]">
              ×
            </span>
          </div>

          {!hasSignature && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="text-xs text-[#9A948C]">
                Signez ici dans le cadre blanc
              </span>
            </div>
          )}
        </div>

        <p className="font-mono text-[10px] leading-relaxed text-[#8E8982]">
          Protection CNDP (Loi 09-08) : seule une image PNG statique est enregistrée — aucune donnée biométrique (vitesse ou pression) n’est collectée.
        </p>
      </div>
    );
  }
);

SignaturePad.displayName = "SignaturePad";

export default SignaturePad;
