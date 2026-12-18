import { expect, test } from '@playwright/test';

// Le backend Supabase est simulé : on vérifie le parcours du client sur son lien de réception.
const TOKEN = 'ab'.repeat(32);

const reception = {
  purpose: 'pv',
  expires_at: '2030-01-01T00:00:00Z',
  already_answered: false,
  answer: null,
  organization: { name: 'Atlas Services', legal_name: null, brand_color: '#C84B31' },
  project: { name: 'Mise en conformité électrique', client_name: 'Groupe Atlas', location: 'Casablanca', po_number: 'BC-1' },
  task_title: 'Essais et recette',
  report: {
    reference_code: 'PV-2026-0001',
    summary: 'Installation conforme.',
    delivery_status: 'conforme',
    difficulties: null,
    recommendations: null,
    completed_at: '2026-12-10T10:00:00Z',
    validated_at: '2026-12-11T10:00:00Z',
    integrity_sha256: 'f'.repeat(64),
    sealed_at: '2026-12-11T10:00:00Z',
    reserve_lifted_at: null,
    reserve_lift_note: null,
    technician: 'Karim B',
  },
};

test('le client consulte le PV et enregistre sa réponse une seule fois', async ({ page }) => {
  const submitted: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/get_reception', (route) => route.fulfill({ json: reception }));
  await page.route('**/rest/v1/rpc/submit_reception', async (route) => {
    submitted.push(route.request().postDataJSON());
    await route.fulfill({ json: { decision: 'refuse', received_at: '2026-12-18T09:00:00Z' } });
  });

  await page.goto(`/reception/${TOKEN}`);
  await expect(page.getByRole('heading', { name: 'Mise en conformité électrique' })).toBeVisible();
  await expect(page.getByText('PV-2026-0001')).toBeVisible();
  await expect(page.getByText('f'.repeat(64), { exact: false })).toBeVisible();

  // Refus sans motif : bloqué côté interface (la base le refuse aussi)
  await page.getByLabel('Réception refusée').check();
  await page.getByLabel('Nom et prénom *').fill('Amina Client');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Envoyer ma réponse' }).click();
  await expect(page.getByRole('alert')).toContainText('Précisez');
  expect(submitted).toHaveLength(0);

  await page.getByLabel(/Commentaire/).fill('Étiquetage manquant');
  await page.getByRole('button', { name: 'Envoyer ma réponse' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Réponse enregistrée' })).toBeVisible();
  expect(submitted).toEqual([
    expect.objectContaining({
      p_token: TOKEN,
      p_decision: 'refuse',
      p_signer_name: 'Amina Client',
      p_comment: 'Étiquetage manquant',
      p_consent: true,
    }),
  ]);
  await expect(page.getByRole('button', { name: 'Envoyer ma réponse' })).toHaveCount(0);
});

test('un lien invalide ou expiré affiche un message clair', async ({ page }) => {
  await page.route('**/rest/v1/rpc/get_reception', (route) =>
    route.fulfill({ status: 401, json: { code: '42501', message: 'Lien invalide ou expiré' } })
  );
  await page.goto(`/reception/${TOKEN}`);
  await expect(page.getByRole('heading', { name: 'Lien indisponible' })).toBeVisible();
  await expect(page).toHaveTitle('Réception client · Quantro');
});
