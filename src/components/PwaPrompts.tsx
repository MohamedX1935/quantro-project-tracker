import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  applyUpdate,
  canInstall,
  isUpdateAvailable,
  onInstallChange,
  onUpdateAvailable,
  promptInstall,
} from '@/lib/pwa';

/** Bandeau « Nouvelle version disponible » (la mise à jour n'interrompt jamais une saisie). */
export const UpdateBanner = () => {
  const [available, setAvailable] = useState(isUpdateAvailable());
  useEffect(() => onUpdateAvailable(() => setAvailable(isUpdateAvailable())), []);
  if (!available) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-[6px] border border-[#262421] bg-[#161513] px-4 py-2.5 text-sm text-[#F6F4EF] shadow-lg"
    >
      <span>Une nouvelle version de Quantro est disponible.</span>
      <button
        type="button"
        onClick={applyUpdate}
        className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#C84B31] px-3 py-1 text-xs font-medium hover:bg-[#B43622]"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Mettre à jour
      </button>
    </div>
  );
};

/** Bouton « Installer l'application » (Chrome/Edge desktop et Android), masqué une fois installée. */
export const InstallAppButton = ({ className }: { className?: string }) => {
  const [available, setAvailable] = useState(canInstall());
  // beforeinstallprompt n'existe pas dans l'application mobile : rien à afficher
  useEffect(() => onInstallChange(() => setAvailable(canInstall())), []);
  if (!available) return null;
  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className={className}
      title="Installer Quantro comme une application (fenêtre dédiée, raccourci bureau)"
    >
      <Download className="h-4 w-4" />
      Installer l’application
    </button>
  );
};
