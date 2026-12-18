import { createRoot } from 'react-dom/client';
import App from './App.tsx';
// Polices hébergées avec l'application (aucune requête vers Google Fonts : RGPD / loi 09-08, CSP stricte)
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './index.css';
import { initMonitoring } from './lib/monitoring';
import { registerServiceWorker } from './lib/pwa';
import { Capacitor } from '@capacitor/core';

void initMonitoring();

// Dans l'application mobile (Capacitor), le code est déjà embarqué : pas de service worker
if (import.meta.env.PROD && !Capacitor.isNativePlatform()) {
  registerServiceWorker();
}

createRoot(document.getElementById('root')!).render(<App />);
