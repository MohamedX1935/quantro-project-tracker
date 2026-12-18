import { useEffect } from 'react';

const APP_NAME = 'Quantro';

/** Titre de l'onglet du navigateur pour l'écran affiché (accessibilité, historique, favoris). */
export function usePageTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : `${APP_NAME} — Suivi de projets et opérations`;
  }, [title]);
}
