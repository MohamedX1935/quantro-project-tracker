import { column, Schema, Table } from '@powersync/web';

/**
 * Tables locales (SQLite dans le navigateur) alimentées par powersync/sync-config.yaml.
 * Seules les colonnes utilisées hors ligne sont déclarées ; les identifiants
 * sont des UUID en texte, les dates des chaînes ISO, les JSON des chaînes.
 */
const organizations = new Table({
  name: column.text,
  legal_name: column.text,
  brand_color: column.text,
  logo_path: column.text,
  reception_mode: column.text,
  offline_enabled: column.integer,
  is_active: column.integer,
  updated_at: column.text,
});

const app_users = new Table({
  organization_id: column.text,
  username: column.text,
  first_name: column.text,
  last_name: column.text,
  role: column.text,
  specialty: column.text,
});

const projects = new Table({
  organization_id: column.text,
  name: column.text,
  description: column.text,
  location: column.text,
  deadline: column.text,
  priority: column.text,
  sector_pack: column.text,
  client_name: column.text,
  created_by: column.text,
  created_at: column.text,
});

const project_assignments = new Table({
  organization_id: column.text,
  project_id: column.text,
  employee_id: column.text,
  assigned_at: column.text,
});

const project_tasks = new Table({
  organization_id: column.text,
  project_id: column.text,
  title: column.text,
  description: column.text,
  status: column.text,
  priority: column.text,
  deadline: column.text,
  assignee_id: column.text,
  assigned_by: column.text,
  closed_by_admin: column.integer,
  created_at: column.text,
  updated_at: column.text,
});

const task_reports = new Table({
  organization_id: column.text,
  task_id: column.text,
  employee_id: column.text,
  summary: column.text,
  review_status: column.text,
  reference_code: column.text,
  integrity_sha256: column.text,
  sealed_at: column.text,
  created_at: column.text,
  updated_at: column.text,
});

const extension_requests = new Table({
  organization_id: column.text,
  task_id: column.text,
  employee_id: column.text,
  reason: column.text,
  requested_extension: column.text,
  status: column.text,
  admin_response: column.text,
  created_at: column.text,
  updated_at: column.text,
});

export const offlineSchema = new Schema({
  organizations,
  app_users,
  projects,
  project_assignments,
  project_tasks,
  task_reports,
  extension_requests,
});
