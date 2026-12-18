import { expect, test } from '@playwright/test';

test('l’application installée fonctionne hors ligne, écrans chargés à la demande compris', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /accéder à l’espace/i })).toBeVisible();

  // Attendre que le service worker contrôle la page et ait mis en cache tous les fichiers du build
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const cache = await caches.open(keys.find((k) => k.startsWith('quantro-shell-'))!);
    return (await cache.keys()).length;
  });
  expect(cached).toBeGreaterThan(20);

  await context.setOffline(true);
  // Écran jamais visité avant la coupure : son fichier doit venir du cache
  await page.goto('/cgu');
  await expect(page.getByRole('heading', { level: 1, name: "Conditions générales d'utilisation" })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('button', { name: /accéder à l’espace/i })).toBeVisible();
  await context.setOffline(false);
});

test('le manifeste permet l’installation desktop avec raccourcis', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.orientation).toBe('any');
  expect(manifest.display).toBe('standalone');
  expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toEqual([
    '/?tab=projects',
    '/?tab=reports',
    '/?tab=planning',
  ]);
  expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
});
