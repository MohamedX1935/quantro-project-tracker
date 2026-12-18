import { expect, test } from '@playwright/test';

test('l’application démarre sur l’écran de connexion sans erreur JavaScript', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await expect(page).toHaveTitle(/Quantro/);
  await expect(page.getByRole('button', { name: /accéder à l’espace/i })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  expect(errors).toEqual([]);
});

test('le manifeste PWA et le service worker sont servis', async ({ request }) => {
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.ok()).toBeTruthy();
  const sw = await request.get('/sw.js');
  expect(sw.ok()).toBeTruthy();
});
