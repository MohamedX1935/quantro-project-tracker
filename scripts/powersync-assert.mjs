// Interroge le service PowerSync comme le ferait l'application et vérifie
// l'isolation : chaque compte ne reçoit que ce que la RLS lui montre en ligne.
import crypto from 'node:crypto';

const URL_BASE = process.env.PS_URL;
const SECRET = process.env.PS_TEST_SECRET;
const IDS = {
  rootUser: '00000000-0000-0000-0000-00000000000f',
  adminA: 'a0000000-0000-0000-0000-0000000000a1',
  empA: 'a0000000-0000-0000-0000-0000000000e1',
  empA2: 'a0000000-0000-0000-0000-0000000000e2',
  adminB: 'b0000000-0000-0000-0000-0000000000b1',
  empB: 'b0000000-0000-0000-0000-0000000000e1',
};

function token(sub) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'HS256', typ: 'JWT', kid: 'test' });
  const body = b64({ sub, aud: 'authenticated', iat: now, exp: now + 600 });
  const sig = crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

async function syncFor(sub) {
  const ctrl = new AbortController();
  const res = await fetch(`${URL_BASE}/sync/stream`, {
    method: 'POST',
    headers: { Authorization: `Token ${token(sub)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ buckets: [], include_checksum: true, raw_data: true, client_id: 'ci' }),
    signal: ctrl.signal,
  });
  if (!res.ok) throw new Error(`sync ${sub} : HTTP ${res.status}`);
  const rows = {};
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    let complete = false;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      for (const op of msg.data?.data ?? []) {
        if (op.op !== 'PUT') continue;
        (rows[op.object_type] ??= new Set()).add(op.object_id);
      }
      if (msg.checkpoint_complete) complete = true;
    }
    if (complete) break;
  }
  ctrl.abort();
  return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, [...v].sort()]));
}

// Attendre la fin de la réplication initiale
let ready = false;
for (let i = 0; i < 30 && !ready; i++) {
  const r = await syncFor(IDS.empA).catch(() => ({}));
  ready = (r.project_tasks ?? []).length > 0;
  if (!ready) await new Promise((r2) => setTimeout(r2, 2000));
}
if (!ready) throw new Error('réplication initiale non terminée');

const failures = [];
const expect = (cond, msg) => { if (!cond) failures.push(msg); else console.log(`✓ ${msg}`); };
const onlyPrefix = (ids = [], prefix) => ids.length > 0 && ids.every((id) => id.startsWith(prefix));

const empA = await syncFor(IDS.empA);
expect(onlyPrefix(empA.project_tasks, 'a2'), 'collaborateur A : uniquement ses tâches');
expect(onlyPrefix(empA.task_reports, 'a3'), 'collaborateur A : uniquement ses PV');
expect(onlyPrefix(empA.projects, 'a1'), 'collaborateur A : uniquement ses projets');
expect((empA.extension_requests ?? []).length === 1, 'collaborateur A : uniquement ses demandes de prolongation');
expect(onlyPrefix(empA.app_users, 'a0'), 'collaborateur A : annuaire de sa seule entreprise');
expect(!JSON.stringify(empA).includes('bbbbbbbb') && !JSON.stringify(empA).includes('b1000000'), 'collaborateur A : aucune donnée de la PME B');

const empA2 = await syncFor(IDS.empA2);
expect(!empA2.projects && !empA2.project_tasks && !empA2.task_reports, 'collaborateur A2 non affecté : ni projet, ni tâche, ni PV');

const adminA = await syncFor(IDS.adminA);
expect(onlyPrefix(adminA.projects, 'a1') && onlyPrefix(adminA.project_tasks, 'a2'), 'admin A : données de sa seule entreprise');
expect(!adminA.extension_requests, 'admin A : demandes de prolongation restées en ligne');

for (const [name, id] of [['admin B (option coupée)', IDS.adminB], ['collaborateur B', IDS.empB], ['root', IDS.rootUser]]) {
  const r = await syncFor(id);
  expect(Object.keys(r).length === 0, `${name} : rien n'est synchronisé`);
}

if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'));
  process.exit(1);
}
console.log('Isolation hors ligne vérifiée avec le vrai service PowerSync.');
