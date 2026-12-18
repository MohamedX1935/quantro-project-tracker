import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureError } from '@/lib/monitoring';

interface State {
  hasError: boolean;
}

/** Évite l'écran blanc : affiche un message et remonte l'erreur au suivi (si activé). */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur d’affichage :', error, info.componentStack);
    captureError(error, { componentStack: info.componentStack });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main role="alert" className="flex min-h-screen items-center justify-center bg-[#F6F4EF] p-6 text-center">
        <div className="max-w-md rounded-[6px] border border-[#DDD8CE] bg-white p-8">
          <h1 className="font-display text-xl font-semibold text-[#181715]">Une erreur est survenue</h1>
          <p className="mt-2 text-sm text-[#6E6963]">
            L’écran n’a pas pu s’afficher. Vos brouillons hors ligne sont conservés sur cet appareil.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-[5px] bg-[#181715] px-4 py-2.5 text-sm font-medium text-[#F6F4EF] hover:bg-[#C84B31]"
          >
            Recharger la page
          </button>
        </div>
      </main>
    );
  }
}
