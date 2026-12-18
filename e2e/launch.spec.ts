import { expect, test, type Page } from '@playwright/test';

/** Collecte les violations de la Content-Security-Policy (appliquée comme en production). */
function watchCsp(page: Page) {
  const violations: string[] = [];
  page.on('console', (msg) => {
    if (/Content Security Policy|Refused to/i.test(msg.text())) violations.push(msg.text());
  });
  return violations;
}

test('la politique de sécurité (CSP) est appliquée et ne bloque rien', async ({ page }) => {
  const violations = watchCsp(page);
  const response = await page.goto('/');
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(response?.headers()['x-frame-options']).toBe('DENY');
  await expect(page.getByRole('button', { name: /accéder à l’espace/i })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(violations).toEqual([]);
});

test('aucune requête vers Google Fonts ni autre domaine tiers au chargement', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.hostname !== '127.0.0.1') external.push(url.hostname);
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(external.filter((h) => !h.endsWith('supabase.co'))).toEqual([]);
});

test('les pages légales sont publiques et liées depuis la connexion', async ({ page }) => {
  const violations = watchCsp(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Politique de confidentialité' }).click();
  await expect(page).toHaveURL(/\/confidentialite$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Politique de confidentialité' })).toBeVisible();
  await expect(page.getByText(/loi n° 09-08/)).toBeVisible();
  await expect(page).toHaveTitle('Politique de confidentialité · Quantro');

  for (const [path, title] of [
    ['/mentions-legales', 'Mentions légales'],
    ['/cgu', "Conditions générales d'utilisation"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
  expect(violations).toEqual([]);
});

test('une adresse inconnue affiche une page 404, même sans session', async ({ page }) => {
  await page.goto('/cette-page-n-existe-pas');
  await expect(page.getByRole('heading', { name: 'Page introuvable' })).toBeVisible();
  await expect(page).toHaveTitle('Page introuvable · Quantro');
});

test('une adresse de l’espace connecté renvoie vers la connexion', async ({ page }) => {
  await page.goto('/project/123');
  await expect(page.getByRole('button', { name: /accéder à l’espace/i })).toBeVisible();
  await expect(page).toHaveTitle('Connexion · Quantro');
});

test('l’application n’est pas indexée et les icônes PNG sont servies', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /');
  for (const icon of ['/apple-touch-icon.png', '/pwa-192.png', '/pwa-512.png', '/pwa-maskable-512.png']) {
    const res = await request.get(icon);
    expect(res.ok(), icon).toBeTruthy();
    expect(res.headers()['content-type']).toBe('image/png');
  }
});
