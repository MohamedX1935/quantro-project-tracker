-- Restreindre la visibilité et le traitement des demandes de prolongation
-- au chef de projet créateur du projet parent (en plus de l'employé auteur et du compte root)
create or replace function private.is_root()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.app_users
    where id = (select auth.uid()) and role = 'root'
  );
$$;

create or replace function private.is_task_project_owner(p_task_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.project_tasks t
    join public.projects p on p.id = t.project_id
    where t.id = p_task_id
      and p.created_by = (select auth.uid())
  );
$$;

revoke all on function private.is_root() from public;
revoke all on function private.is_task_project_owner(uuid) from public;
grant execute on function private.is_root() to authenticated;
grant execute on function private.is_task_project_owner(uuid) to authenticated;

alter policy "Admins or owner can read extension requests" on public.extension_requests
  using (
    employee_id = (select auth.uid())
    or (select private.is_root())
    or private.is_task_project_owner(task_id)
  );

alter policy "Admins can update extension requests" on public.extension_requests
  using (
    (select private.is_root())
    or private.is_task_project_owner(task_id)
  )
  with check (
    (select private.is_root())
    or private.is_task_project_owner(task_id)
  );

alter policy "Admins can delete extension requests" on public.extension_requests
  using (
    (select private.is_root())
    or private.is_task_project_owner(task_id)
  );
