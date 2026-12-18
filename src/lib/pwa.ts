/**
 * PWA : enregistrement du service worker, mise à jour proposée à l'utilisateur
 * et invitation à installer l'application (desktop des managers, Android).
 */
type Listener = () => void;

let waitingWorker: ServiceWorker | null = null;
const updateListeners = new Set<Listener>();

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let installEvent: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<Listener>();

const notify = (set: Set<Listener>) => set.forEach((l) => l());

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // on affiche notre propre bouton « Installer »
    installEvent = e as BeforeInstallPromptEvent;
    notify(installListeners);
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    notify(installListeners);
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        const track = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            // Nouvelle version prête alors qu'une version tourne déjà : on la propose
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = worker;
              notify(updateListeners);
            }
          });
        };
        if (reg.waiting && navigator.serviceWorker.controller) {
          waitingWorker = reg.waiting;
          notify(updateListeners);
        }
        reg.addEventListener('updatefound', () => track(reg.installing));
        // Vérifier les mises à jour toutes les heures pour les onglets restés ouverts (desktop)
        setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
      })
      .catch((err) => console.warn('Service Worker non enregistré :', err));

    // Première installation : le service worker prend la main sans recharger la page.
    // Mise à jour acceptée par l'utilisateur : on recharge pour charger la nouvelle version.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || !hadController) return;
      reloading = true;
      window.location.reload();
    });
  });
}

export const isUpdateAvailable = () => waitingWorker !== null;
export function onUpdateAvailable(listener: Listener): () => void {
  updateListeners.add(listener);
  return () => updateListeners.delete(listener);
}
/** Active la nouvelle version ; la page se recharge quand elle a pris la main. */
export function applyUpdate(): void {
  waitingWorker?.postMessage('SKIP_WAITING');
}

export const canInstall = () => installEvent !== null;
export function onInstallChange(listener: Listener): () => void {
  installListeners.add(listener);
  return () => installListeners.delete(listener);
}
export async function promptInstall(): Promise<boolean> {
  if (!installEvent) return false;
  await installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  notify(installListeners);
  return outcome === 'accepted';
}

/** L'application tourne-t-elle installée (fenêtre dédiée) ? */
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  window.matchMedia?.('(display-mode: window-controls-overlay)').matches;

/**
 * Chargement à la demande résistant aux déploiements : si un fichier d'écran n'existe plus
 * (nouvelle version publiée pendant que l'onglet était ouvert), on recharge une seule fois.
 */
export function importWithReload<T>(factory: () => Promise<T>): () => Promise<T> {
  const key = 'quantro_chunk_reload';
  return () =>
    factory()
      .then((mod) => {
        sessionStorage.removeItem(key);
        return mod;
      })
      .catch((err: unknown) => {
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          window.location.reload();
          return new Promise<T>(() => undefined);
        }
        sessionStorage.removeItem(key);
        throw err;
      });
}
