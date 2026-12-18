import type { CapacitorConfig } from '@capacitor/cli';

// Application mobile (Android / iOS) : le même code React, embarqué dans l'application native.
const config: CapacitorConfig = {
  appId: 'ma.quantro.app',
  appName: 'Quantro',
  webDir: 'dist',
  android: {
    // Pas de contenu HTTP en clair dans la WebView
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
