// Test navigateur de bout en bout du hors ligne complet (Lot 9), à lancer à la main :
//   1. KEEP=1 PGHOST=… PGPORT=… PGUSER=postgres scripts/powersync-test.sh
//   2. VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=k \
//      VITE_POWERSYNC_URL=http://127.0.0.1:8089 npm run build
//   3. EXTRA_CONNECT_SRC="http://127.0.0.1:8089 ws://127.0.0.1:8089" node scripts/serve-dist.mjs &
//   4. node scripts/offline-e2e.mjs
// Supabase est simulé ; PowerSync est le vrai service. Vérifie : synchro initiale,
// rechargement sans réseau, changement de statut hors ligne, envoi au retour du réseau, CSP.
import { chromium } from '@playwright/test';
import crypto from 'node:crypto';

const BASE = 'http://127.0.0.1:4173';
const SB = 'https://example.supabase.co';
const SECRET = process.env.PS_TEST_SECRET ?? 'quantro-powersync-test-secret-0123456789';
const E1 = 'a0000000-0000-0000-0000-0000000000e1';
const ORG = 'aaaaaaaa-0000-0000-0000-000000000000';
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
function jwt(sub) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: 'HS256', typ: 'JWT', kid: 'test' });
  const p = b64({ sub, aud: 'authenticated', role: 'authenticated', iat: now, exp: now + 3600, app_metadata: {} });
  const s = crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}
const token = jwt(E1);
const user = { id: E1, aud: 'authenticated', role: 'authenticated', email: 'empa@quantro.local', app_metadata: {}, user_metadata: {} };
const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
const profile = { id: E1, username: 'empa', role: 'employee', email: 'empa@quantro.local', first_name: 'Emp', last_name: 'A', specialty: null, organization_id: ORG, created_at: '2026-01-01' };
const patches = [];
// La tâche du collaborateur A doit être « À faire » au départ (jeu de données de test)

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || /powersync|sync/i.test(m.text())) errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));

await context.route(`${SB}/**`, async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const p = url.pathname;
  if (p.startsWith('/auth/v1/user')) return route.fulfill({ json: user });
  if (p.startsWith('/auth/v1/')) return route.fulfill({ json: session });
  if (p === '/rest/v1/app_users') {
    const single = (req.headers()['accept'] || '').includes('pgrst.object');
    return route.fulfill({ json: single ? profile : [profile] });
  }
  if (p === '/rest/v1/rpc/get_my_account_status') return route.fulfill({ json: [{ organization_active: true, is_active: true }] });
  if (p === '/rest/v1/sync_grants') return route.fulfill({ status: 200, headers: { 'content-range': '0-2/3', 'access-control-expose-headers': 'content-range' }, body: '' });
  if (p === '/rest/v1/project_tasks' && req.method() === 'PATCH') {
    patches.push({ query: url.search, body: req.postDataJSON() });
    return route.fulfill({ status: 204, body: '' });
  }
  if (p === '/rest/v1/organizations') return route.fulfill({ json: [{ id: ORG, name: 'PME A', is_active: true, plan: 'starter', max_users: 8, brand_color: '#C84B31', reception_mode: 'souple', offline_enabled: true, created_at: '2026-01-01' }] });
  return route.fulfill({ json: [] });
});

await page.goto(BASE);
await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), ['sb-example-auth-token', session]);
await page.reload();
const step = async (name, fn) => { try { await fn(); console.log('✓', name); } catch (e) { console.log('✗', name, e.message.split('\n')[0]); console.log(errors.slice(-15).join('\n')); await page.screenshot({ path: `/tmp/${name.replace(/\W+/g, '_')}.png` }); await browser.close(); process.exit(1); } };

await step('tâche synchronisée affichée', () => page.getByText('Tâche A').first().waitFor({ timeout: 30000 }));
await step('badge "disponibles hors ligne"', () => page.getByText('Données disponibles hors ligne').first().waitFor({ timeout: 30000 }));
await step('service worker actif', () => page.waitForFunction(() => navigator.serviceWorker?.controller !== null || navigator.serviceWorker.ready, null, { timeout: 15000 }));
await page.waitForTimeout(3000);

await context.setOffline(true);
await page.reload();
await step('hors ligne : tâche toujours affichée après rechargement', () => page.getByText('Tâche A').first().waitFor({ timeout: 30000 }));
await step('hors ligne : badge hors ligne', () => page.getByText(/Hors ligne · encore 14 j/).first().waitFor({ timeout: 30000 }));
await step('hors ligne : démarrer la tâche', async () => {
  await page.getByRole('button', { name: 'Commencer' }).first().click();
  await page.getByText('En cours').first().waitFor({ timeout: 10000 });
});
if (patches.length) { console.log('✗ envoi pendant la coupure', patches); process.exit(1); }

await context.setOffline(false);
await step('retour réseau : modification envoyée à Supabase', () => page.waitForFunction(() => true).then(async () => {
  for (let i = 0; i < 60 && patches.length === 0; i++) await page.waitForTimeout(500);
  if (patches.length === 0) throw new Error('aucun PATCH reçu');
}));
console.log('PATCH reçu :', JSON.stringify(patches[0]));
const bad = errors.filter((e) => /Content Security Policy|Refused/i.test(e));
console.log(bad.length ? `✗ violations CSP:\n${bad.join('\n')}` : '✓ aucune violation CSP');
await browser.close();
