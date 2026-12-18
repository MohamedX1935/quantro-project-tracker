import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Mode hors ligne de bout en bout, backend Supabase simulé :
 *  1. le collaborateur se connecte et voit ses tâches (réponses gardées sur l'appareil) ;
 *  2. coupure réseau + relance de l'application : les tâches restent visibles, avec leur date ;
 *  3. changement de statut sans réseau : enregistré sur l'appareil, toujours visible après relance ;
 *  4. retour du réseau : la modification part toute seule vers la base.
 */
const USER_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const TASK_ID = '33333333-3333-4333-8333-333333333333';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ACCESS_TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
  sub: USER_ID,
  role: 'authenticated',
  exp: Math.floor(Date.now() / 1000) + 3600 * 24,
})}.signature`;

const profile = {
  id: USER_ID,
  username: 'karim',
  role: 'employee',
  email: null,
  first_name: 'Karim',
  last_name: 'Benali',
  specialty: null,
  organization_id: ORG_ID,
  created_at: '2026-12-01T10:00:00Z',
};

function serverState() {
  return {
    online: true,
    task: {
      id: TASK_ID,
      title: 'Pose des panneaux',
      description: 'Toiture bâtiment B',
      status: 'À faire',
      priority: 'Haute',
      deadline: '2026-12-30',
      project_id: '44444444-4444-4444-8444-444444444444',
      assignee_id: USER_ID,
      assigned_by: null,
      closed_by_admin: false,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:00.000000+00:00',
      projects: { name: 'Centrale solaire Atlas', location: 'Settat', sector_pack: 'standard' },
      assigned_by_user: null,
    } as Record<string, unknown>,
    patches: [] as Record<string, unknown>[],
  };
}

async function mockSupabase(page: Page, state: ReturnType<typeof serverState>) {
  await page.route('https://example.supabase.co/**', async (route: Route) => {
    if (!state.online) return route.abort('internetdisconnected');
    const req = route.request();
    const url = new URL(req.url());
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
        body: JSON.stringify(body),
      });
    if (req.method() === 'OPTIONS') return json({});

    if (url.pathname === '/auth/v1/token') {
      return json({
        access_token: ACCESS_TOKEN,
        token_type: 'bearer',
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        refresh_token: 'refresh',
        user: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'karim@quantro.local', app_metadata: {}, user_metadata: {} },
      });
    }
    if (url.pathname.startsWith('/auth/v1/')) return json({});
    if (url.pathname === '/rest/v1/rpc/get_my_account_status') return json([{ organization_active: true }]);

    const table = url.pathname.replace('/rest/v1/', '');
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (req.method() === 'PATCH' && table === 'project_tasks') {
      const patch = req.postDataJSON() as Record<string, unknown>;
      state.patches.push(patch);
      Object.assign(state.task, patch, { updated_at: '2026-12-18T12:00:00.000000+00:00' });
      return json([{ id: TASK_ID }]);
    }
    if (table === 'app_users') return json(single ? profile : [profile]);
    if (table === 'project_tasks') return json(single ? state.task : [state.task]);
    if (table === 'organizations') {
      const org = { id: ORG_ID, name: 'Atlas Solaire', brand_color: '#C84B31', is_active: true, created_at: '2026-01-01', updated_at: '2026-01-01' };
      return json(single ? org : [org]);
    }
    return json(single ? null : []);
  });
}

test('sans réseau, le collaborateur revoit ses données et ses saisies partent au retour du réseau', async ({ page, context }) => {
  const state = serverState();
  await mockSupabase(page, state);

  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
  await page.locator('#identifier').fill('karim');
  await page.locator('#password').fill('MotDePasse!2026');
  await page.getByRole('button', { name: /accéder à l’espace/i }).click();
  await expect(page.getByText('Pose des panneaux').first()).toBeVisible();

  // 2. Coupure réseau et relance : dernières données connues, avec leur date.
  state.online = false;
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Pose des panneaux').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /Hors ligne · données aujourd’hui à/ })).toBeVisible();

  // 3. Changement de statut sans réseau.
  await page.getByRole('button', { name: /Commencer/ }).first().click();
  await expect(page.getByText('Statut enregistré sur l’appareil').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '1 modification en attente d’envoi' })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Pose des panneaux').first()).toBeVisible();
  await expect(page.getByText('En cours', { exact: true }).locator('visible=true').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Commencer/ })).toHaveCount(0);
  expect(state.patches).toHaveLength(0);

  // 4. Retour du réseau : envoi automatique.
  state.online = true;
  await context.setOffline(false);
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches[0]).toMatchObject({ status: 'En cours' });
  await expect(page.getByText('Synchronisation terminée').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /Hors ligne|en attente/ })).toHaveCount(0);
});
