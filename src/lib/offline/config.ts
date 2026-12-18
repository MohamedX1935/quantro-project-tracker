/** URL publique du serveur PowerSync auto-hébergé (ex. https://sync.example.ma). */
export const POWERSYNC_URL: string | undefined = (import.meta.env.VITE_POWERSYNC_URL as string | undefined)?.trim() || undefined;

export const isOfflineSyncConfigured = () => Boolean(POWERSYNC_URL) && typeof window !== 'undefined';
