/**
 * Suivi des erreurs (Sentry, offre gratuite) et mesure d'audience sans cookie (PostHog, offre gratuite).
 * Les deux sont désactivés tant que les variables d'environnement ne sont pas renseignées,
 * et leurs bibliothèques ne sont téléchargées que dans ce cas.
 */
type SentryModule = typeof import('@sentry/react');
type PosthogClient = (typeof import('posthog-js'))['default'];

let sentry: SentryModule | null = null;
let posthog: PosthogClient | null = null;
const pendingErrors: unknown[] = [];

// Retire des URL les jetons éventuels (liens de réinitialisation, partage)
const scrubUrl = (url?: string) => url?.replace(/([?&#](?:access_token|refresh_token|token|code)=)[^&#]+/gi, '$1[filtré]');

export async function initMonitoring(): Promise<void> {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (dsn) {
    try {
      sentry = await import('@sentry/react');
      sentry.init({
        dsn,
        environment: import.meta.env.MODE,
        release: import.meta.env.VITE_APP_VERSION as string | undefined,
        // Aucune donnée personnelle collectée automatiquement (loi 09-08)
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
        },
        tracesSampleRate: 0,
        beforeSend(event) {
          if (event.request?.url) event.request.url = scrubUrl(event.request.url);
          if (event.user) event.user = { id: event.user.id };
          return event;
        },
      });
      pendingErrors.splice(0).forEach((e) => sentry?.captureException(e));
    } catch (err) {
      console.warn('Suivi des erreurs indisponible :', err);
    }
  }

  const posthogKey = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
  if (posthogKey) {
    try {
      posthog = (await import('posthog-js')).default;
      posthog.init(posthogKey, {
        api_host: (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ?? 'https://eu.i.posthog.com',
        persistence: 'memory', // aucun cookie ni stockage local : pas de bandeau de consentement requis
        autocapture: false,
        capture_pageview: true,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_decide: true,
        mask_all_text: true,
        sanitize_properties: (props) => ({ ...props, $current_url: scrubUrl(props.$current_url as string) }),
      });
    } catch (err) {
      console.warn('Mesure d’audience indisponible :', err);
    }
  }
}

export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (sentry) {
    sentry.captureException(error, context ? { extra: context } : undefined);
  } else if (import.meta.env.VITE_SENTRY_DSN) {
    pendingErrors.push(error);
  }
}

/** Associe les erreurs à un compte par son identifiant technique seulement (pas de nom ni d'e-mail). */
export function setMonitoringUser(userId: string | null, organizationId?: string | null): void {
  sentry?.setUser(userId ? { id: userId } : null);
  sentry?.setTag('organization_id', organizationId ?? 'none');
}

export function trackEvent(name: string, properties?: Record<string, string | number | boolean>): void {
  posthog?.capture(name, properties);
}
