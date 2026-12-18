-- Jeu de données de test : deux PME (A et B), un root, des admins et des collaborateurs.
insert into public.organizations (id, name, plan, max_users) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'PME A', 'starter', 8),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'PME B', 'pro', 25);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000f', 'root@quantro.local'),
  ('a0000000-0000-0000-0000-0000000000a1', 'admina@quantro.local'),
  ('a0000000-0000-0000-0000-0000000000a2', 'admina2@quantro.local'),
  ('a0000000-0000-0000-0000-0000000000e1', 'empa@quantro.local'),
  ('a0000000-0000-0000-0000-0000000000e2', 'empa2@quantro.local'),
  ('b0000000-0000-0000-0000-0000000000b1', 'adminb@quantro.local'),
  ('b0000000-0000-0000-0000-0000000000e1', 'empb@quantro.local');

insert into public.app_users (id, username, role, organization_id) values
  ('00000000-0000-0000-0000-00000000000f', 'root', 'root', null),
  ('a0000000-0000-0000-0000-0000000000a1', 'admina', 'admin', 'aaaaaaaa-0000-0000-0000-000000000000'),
  ('a0000000-0000-0000-0000-0000000000a2', 'admina2', 'admin', 'aaaaaaaa-0000-0000-0000-000000000000'),
  ('a0000000-0000-0000-0000-0000000000e1', 'empa', 'employee', 'aaaaaaaa-0000-0000-0000-000000000000'),
  ('a0000000-0000-0000-0000-0000000000e2', 'empa2', 'employee', 'aaaaaaaa-0000-0000-0000-000000000000'),
  ('b0000000-0000-0000-0000-0000000000b1', 'adminb', 'admin', 'bbbbbbbb-0000-0000-0000-000000000000'),
  ('b0000000-0000-0000-0000-0000000000e1', 'empb', 'employee', 'bbbbbbbb-0000-0000-0000-000000000000');

insert into public.projects (id, name, description, deadline, created_by, organization_id) values
  ('a1000000-0000-0000-0000-000000000000', 'Projet A', 'desc', '2030-01-01', 'a0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000000'),
  ('b1000000-0000-0000-0000-000000000000', 'Projet B', 'desc', '2030-01-01', 'b0000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000000');

insert into public.project_assignments (project_id, employee_id) values
  ('a1000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1'),
  ('b1000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-0000000000e1');

insert into public.project_tasks (id, project_id, title, assignee_id, deadline) values
  ('a2000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', 'Tâche A', 'a0000000-0000-0000-0000-0000000000e1', '2029-12-01'),
  ('b2000000-0000-0000-0000-000000000000', 'b1000000-0000-0000-0000-000000000000', 'Tâche B', 'b0000000-0000-0000-0000-0000000000e1', '2029-12-01');

insert into public.task_reports (id, task_id, employee_id, summary) values
  ('a3000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'PV A'),
  ('b3000000-0000-0000-0000-000000000000', 'b2000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-0000000000e1', 'PV B');

insert into public.extension_requests (task_id, employee_id, reason) values
  ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'Pluie'),
  ('b2000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-0000000000e1', 'Pluie');

insert into storage.objects (bucket_id, name, owner) values
  ('task-reports', 'a0000000-0000-0000-0000-0000000000e1/a2/photo.jpg', 'a0000000-0000-0000-0000-0000000000e1'),
  ('task-reports', 'b0000000-0000-0000-0000-0000000000e1/b2/photo.jpg', 'b0000000-0000-0000-0000-0000000000e1'),
  ('org-assets', 'aaaaaaaa-0000-0000-0000-000000000000/logo.png', null),
  ('org-assets', 'bbbbbbbb-0000-0000-0000-000000000000/logo.png', null);

-- Le trigger d'affectation du tenant a bien propagé l'organisation aux tables filles
do $$ begin
  if (select count(*) from public.task_reports where organization_id is null) > 0
     or (select count(*) from public.project_tasks where organization_id is null) > 0
     or (select count(*) from public.extension_requests where organization_id is null) > 0
     or (select count(*) from public.project_assignments where organization_id is null) > 0 then
    raise exception 'ÉCHEC : organization_id non propagé aux tables filles';
  end if;
end $$;
