-- =====================================================================
-- Quantro - Schéma de base sécurisé (Supabase Auth + RLS par rôle)
-- Remplace les anciennes migrations (auth "maison" + politiques ouvertes).
--
-- Rôles applicatifs (colonne app_users.role) :
--   root     : gère les comptes (via l'Edge Function admin-users)
--   admin    : gère projets, tâches, prolongations, rapports
--   employee : voit et met à jour uniquement ses propres tâches
-- =====================================================================

-- ---------------------------------------------------------------------
-- Schéma privé pour les fonctions d'aide (non exposé via l'API)
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- Profils applicatifs (1-1 avec auth.users, sans mot de passe)
-- ---------------------------------------------------------------------
create table public.app_users (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[A-Za-z0-9._-]{2,50}$'),
  role text not null check (role in ('root', 'admin', 'employee')),
  email text,
  first_name text,
  last_name text,
  created_at timestamptz not null default now(),
  created_by uuid references public.app_users (id) on delete set null
);

create unique index app_users_username_lower_idx on public.app_users (lower(username));
create index app_users_created_by_idx on public.app_users (created_by);

-- ---------------------------------------------------------------------
-- Projets
-- ---------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null,
  deadline date not null,
  priority text not null default 'moyenne',
  location text default '',
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.app_users (id) on delete set null
);

create index projects_created_by_idx on public.projects (created_by);

-- ---------------------------------------------------------------------
-- Assignations employé <-> projet
-- ---------------------------------------------------------------------
create table public.project_assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  employee_id uuid not null references public.app_users (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique (project_id, employee_id)
);

create index project_assignments_employee_id_idx on public.project_assignments (employee_id);

-- ---------------------------------------------------------------------
-- Tâches
-- ---------------------------------------------------------------------
create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  description text,
  assignee_id uuid references public.app_users (id) on delete set null,
  assigned_by uuid references public.app_users (id) on delete set null,
  status text not null default 'En cours',
  priority text not null default 'moyenne',
  deadline date,
  closed_by_admin boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index project_tasks_project_id_idx on public.project_tasks (project_id);
create index project_tasks_assignee_id_idx on public.project_tasks (assignee_id);
create index project_tasks_assigned_by_idx on public.project_tasks (assigned_by);

-- ---------------------------------------------------------------------
-- Demandes de prolongation
-- ---------------------------------------------------------------------
create table public.extension_requests (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.project_tasks (id) on delete cascade,
  employee_id uuid default auth.uid() references public.app_users (id) on delete set null,
  reason text not null,
  requested_extension text,
  status text not null default 'En attente'
    check (status in ('En attente', 'Approuvée', 'Rejetée')),
  admin_response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index extension_requests_task_id_idx on public.extension_requests (task_id);
create index extension_requests_employee_id_idx on public.extension_requests (employee_id);

-- ---------------------------------------------------------------------
-- Rapports de fin de tâche
-- ---------------------------------------------------------------------
create table public.task_reports (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.project_tasks (id) on delete cascade,
  employee_id uuid default auth.uid() references public.app_users (id) on delete set null,
  summary text not null,
  difficulties text,
  solutions text,
  recommendations text,
  time_spent numeric,
  quality_rating text,
  location text,
  attachments jsonb default '[]'::jsonb,
  generated_report text,
  created_at timestamptz not null default now()
);

create index task_reports_task_id_idx on public.task_reports (task_id);
create index task_reports_employee_id_idx on public.task_reports (employee_id);

-- ---------------------------------------------------------------------
-- Fonctions d'aide (SECURITY DEFINER, schéma privé, search_path figé)
-- Elles évitent la récursion RLS entre tables.
-- ---------------------------------------------------------------------
create or replace function private.is_member()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.app_users where id = (select auth.uid())
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.app_users
    where id = (select auth.uid()) and role in ('admin', 'root')
  );
$$;

create or replace function private.is_project_member(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_assignments
    where project_id = p_project_id and employee_id = (select auth.uid())
  ) or exists (
    select 1 from public.project_tasks
    where project_id = p_project_id and assignee_id = (select auth.uid())
  );
$$;

create or replace function private.is_task_assignee(p_task_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_tasks
    where id = p_task_id and assignee_id = (select auth.uid())
  );
$$;

revoke all on all functions in schema private from public;
grant execute on function private.is_member() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_project_member(uuid) to authenticated;
grant execute on function private.is_task_assignee(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Triggers : updated_at + garde-fou sur les mises à jour des employés
-- ---------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger project_tasks_set_updated_at
  before update on public.project_tasks
  for each row execute function private.set_updated_at();

create trigger extension_requests_set_updated_at
  before update on public.extension_requests
  for each row execute function private.set_updated_at();

-- Un employé ne peut modifier que le statut de ses propres tâches.
create or replace function private.guard_task_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Pas d'utilisateur JWT (SQL direct / service_role) ou administrateur : tout est permis.
  if (select auth.uid()) is null or private.is_admin() then
    return new;
  end if;

  if new.project_id is distinct from old.project_id
     or new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.assignee_id is distinct from old.assignee_id
     or new.assigned_by is distinct from old.assigned_by
     or new.priority is distinct from old.priority
     or new.deadline is distinct from old.deadline
     or new.closed_by_admin is distinct from old.closed_by_admin
     or new.created_at is distinct from old.created_at then
    raise exception 'Seul un administrateur peut modifier ces champs de la tâche'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger project_tasks_guard_update
  before update on public.project_tasks
  for each row execute function private.guard_task_update();

-- ---------------------------------------------------------------------
-- Droits d'accès à l'API (anon n'a accès à rien)
-- ---------------------------------------------------------------------
revoke all on public.app_users, public.projects, public.project_assignments,
  public.project_tasks, public.extension_requests, public.task_reports from anon;

grant select on public.app_users to authenticated;
grant select, insert, update, delete on public.projects, public.project_assignments,
  public.project_tasks, public.extension_requests, public.task_reports to authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.app_users enable row level security;
alter table public.projects enable row level security;
alter table public.project_assignments enable row level security;
alter table public.project_tasks enable row level security;
alter table public.extension_requests enable row level security;
alter table public.task_reports enable row level security;

-- app_users : lecture pour tout membre ; écriture uniquement via l'Edge Function (service_role)
create policy "Members can read profiles" on public.app_users
  for select to authenticated
  using ((select private.is_member()));

-- projects
create policy "Admins or members can read projects" on public.projects
  for select to authenticated
  using ((select private.is_admin()) or private.is_project_member(id));

create policy "Admins can insert projects" on public.projects
  for insert to authenticated
  with check ((select private.is_admin()));

create policy "Admins can update projects" on public.projects
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Admins can delete projects" on public.projects
  for delete to authenticated
  using ((select private.is_admin()));

-- project_assignments
create policy "Admins or assignee can read assignments" on public.project_assignments
  for select to authenticated
  using ((select private.is_admin()) or employee_id = (select auth.uid()));

create policy "Admins can insert assignments" on public.project_assignments
  for insert to authenticated
  with check ((select private.is_admin()));

create policy "Admins can update assignments" on public.project_assignments
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Admins can delete assignments" on public.project_assignments
  for delete to authenticated
  using ((select private.is_admin()));

-- project_tasks
create policy "Admins or assignee can read tasks" on public.project_tasks
  for select to authenticated
  using ((select private.is_admin()) or assignee_id = (select auth.uid()));

create policy "Admins can insert tasks" on public.project_tasks
  for insert to authenticated
  with check ((select private.is_admin()));

create policy "Admins or assignee can update tasks" on public.project_tasks
  for update to authenticated
  using ((select private.is_admin()) or assignee_id = (select auth.uid()))
  with check ((select private.is_admin()) or assignee_id = (select auth.uid()));

create policy "Admins can delete tasks" on public.project_tasks
  for delete to authenticated
  using ((select private.is_admin()));

-- extension_requests
create policy "Admins or owner can read extension requests" on public.extension_requests
  for select to authenticated
  using ((select private.is_admin()) or employee_id = (select auth.uid()));

create policy "Assignee can request an extension" on public.extension_requests
  for insert to authenticated
  with check (employee_id = (select auth.uid()) and private.is_task_assignee(task_id));

create policy "Admins can update extension requests" on public.extension_requests
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Admins can delete extension requests" on public.extension_requests
  for delete to authenticated
  using ((select private.is_admin()));

-- task_reports
create policy "Admins or owner can read reports" on public.task_reports
  for select to authenticated
  using ((select private.is_admin()) or employee_id = (select auth.uid()));

create policy "Assignee can create a report" on public.task_reports
  for insert to authenticated
  with check (employee_id = (select auth.uid()) and private.is_task_assignee(task_id));

create policy "Admins or owner can update reports" on public.task_reports
  for update to authenticated
  using ((select private.is_admin()) or employee_id = (select auth.uid()))
  with check ((select private.is_admin()) or employee_id = (select auth.uid()));

create policy "Admins can delete reports" on public.task_reports
  for delete to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------
-- Stockage des pièces jointes (bucket privé, dossier = id de l'utilisateur)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('task-reports', 'task-reports', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "Users upload into their own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-reports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Owner or admins can read report files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-reports'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

create policy "Owner or admins can delete report files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-reports'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );
