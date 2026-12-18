#!/usr/bin/env node
// Valide powersync/sync-config.yaml avec le parseur officiel PowerSync et
// vérifie que chaque requête filtre bien sur public.sync_grants (la RLS ne
// s'applique pas à la réplication logique). Nécessite Node >= 24.
// Usage : node scripts/validate-sync-config.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { validateSyncConfig } from '@powersync/service-sync-rules';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'powersync/sync-config.yaml');
const source = fs.readFileSync(file, 'utf8');

const problems = [];

const errors = validateSyncConfig(source, { defaultSchema: 'public' });
for (const e of errors) {
  if (e.type === 'warning') console.warn(`avertissement : ${e.message}`);
  else problems.push(`PowerSync : ${e.message}`);
}

const doc = parse(source);
if (doc?.config?.edition !== 3) problems.push('config.edition doit valoir 3 (Sync Streams).');
const ALLOWED_TABLES = new Set([
  'organizations', 'app_users', 'projects', 'project_assignments',
  'project_tasks', 'task_reports', 'extension_requests',
]);
for (const [name, stream] of Object.entries(doc?.streams ?? {})) {
  const queries = stream.queries ?? (stream.query ? [stream.query] : []);
  if (queries.length === 0) problems.push(`flux ${name} : aucune requête.`);
  for (const q of queries) {
    const sql = String(q).replace(/\s+/g, ' ');
    const table = /FROM\s+([a-z_]+)/i.exec(sql)?.[1];
    if (!table || !ALLOWED_TABLES.has(table)) problems.push(`flux ${name} : table non autorisée (${table}).`);
    if (!/IN \(SELECT scope_id FROM sync_grants WHERE user_id = auth\.user_id\(\) AND scope = '[a-z_]+'\)/.test(sql)) {
      problems.push(`flux ${name} : la requête sur ${table} ne filtre pas par sync_grants + auth.user_id().`);
    }
    if (/\b(email|token_hash|password)\b/i.test(sql)) problems.push(`flux ${name} : colonne sensible synchronisée.`);
  }
  if (selectsAllAppUsers(stream)) problems.push(`flux ${name} : app_users doit lister ses colonnes (pas d'email).`);
}

function selectsAllAppUsers(stream) {
  const queries = stream.queries ?? (stream.query ? [stream.query] : []);
  return queries.some((q) => /SELECT\s+\*\s+FROM\s+app_users/i.test(String(q)));
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join('\n'));
  process.exit(1);
}
console.log(`✓ ${path.relative(root, file)} valide (${Object.keys(doc.streams).length} flux).`);
