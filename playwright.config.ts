import { defineConfig, devices } from '@playwright/test';

// Tests de fumée sans backend réel : l'application est construite avec une URL Supabase
// factice, ce qui suffit à vérifier le démarrage, l'écran de connexion et l'absence d'erreur JS.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // Build de production servi avec les en-têtes de vercel.json (CSP, sécurité)
    command: 'npm run build && node scripts/serve-dist.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'public-anon-key-for-tests',
    },
  },
});
