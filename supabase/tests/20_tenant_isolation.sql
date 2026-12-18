-- Isolation entre PME : un utilisateur de la PME A ne voit ni ne modifie rien de la PME B.
-- Chaque bloc s'exécute dans une transaction annulée, avec le rôle et le JWT simulés.

-- ---- Admin de la PME A
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  if (select count(*) from public.organizations) <> 1 then raise exception 'ÉCHEC admin A : voit % organisations', (select count(*) from public.organizations); end if;
  if exists (select 1 from public.app_users where organization_id = 'bbbbbbbb-0000-0000-0000-000000000000') then raise exception 'ÉCHEC admin A : voit des utilisateurs de B'; end if;
  if exists (select 1 from public.projects where organization_id = 'bbbbbbbb-0000-0000-0000-000000000000') then raise exception 'ÉCHEC admin A : voit un projet de B'; end if;
  if exists (select 1 from public.project_tasks where organization_id = 'bbbbbbbb-0000-0000-0000-000000000000') then raise exception 'ÉCHEC admin A : voit une tâche de B'; end if;
  if exists (select 1 from public.task_reports where organization_id = 'bbbbbbbb-0000-0000-0000-000000000000') then raise exception 'ÉCHEC admin A : voit un PV de B'; end if;
  if exists (select 1 from public.project_assignments where organization_id = 'bbbbbbbb-0000-0000-0000-000000000000') then raise exception 'ÉCHEC admin A : voit une affectation de B'; end if;
  if exists (select 1 from storage.objects where name like 'b0000000%' or name like 'bbbbbbbb%') then raise exception 'ÉCHEC admin A : voit des fichiers de B'; end if;
  if (select count(*) from public.projects) <> 1 then raise exception 'ÉCHEC admin A : ne voit pas son projet'; end if;
  if (select count(*) from storage.objects) <> 2 then raise exception 'ÉCHEC admin A : devrait voir la photo et le logo de A'; end if;
end $$;
-- Tentatives d'écriture sur B : aucune ligne touchée
update public.projects set name = 'pirate' where id = 'b1000000-0000-0000-0000-000000000000';
update public.task_reports set summary = 'pirate' where id = 'b3000000-0000-0000-0000-000000000000';
update public.organizations set max_users = 999 where id = 'bbbbbbbb-0000-0000-0000-000000000000';
delete from public.project_tasks where id = 'b2000000-0000-0000-0000-000000000000';
rollback;

do $$ begin
  if (select name from public.projects where id = 'b1000000-0000-0000-0000-000000000000') <> 'Projet B'
     or (select summary from public.task_reports where id = 'b3000000-0000-0000-0000-000000000000') <> 'PV B'
     or (select max_users from public.organizations where id = 'bbbbbbbb-0000-0000-0000-000000000000') <> 25
     or not exists (select 1 from public.project_tasks where id = 'b2000000-0000-0000-0000-000000000000') then
    raise exception 'ÉCHEC : un admin de A a modifié des données de B';
  end if;
end $$;

-- ---- Admin A ne peut pas créer de projet dans la PME B (le tenant est forcé)
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
insert into public.projects (name, description, deadline, organization_id)
values ('Intrus', 'x', '2030-01-01', 'bbbbbbbb-0000-0000-0000-000000000000');
do $$ begin
  if (select organization_id from public.projects where name = 'Intrus') <> 'aaaaaaaa-0000-0000-0000-000000000000' then
    raise exception 'ÉCHEC : projet créé dans une autre PME';
  end if;
end $$;
rollback;

-- ---- Second admin de A : lecture de tout A, mais pas de modification du projet d'un autre chef
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a2', true);
do $$ begin
  if (select count(*) from public.projects) <> 1 then raise exception 'ÉCHEC admin A2 : visibilité transversale perdue'; end if;
end $$;
update public.projects set name = 'modifié par A2' where id = 'a1000000-0000-0000-0000-000000000000';
do $$ begin
  if (select name from public.projects where id = 'a1000000-0000-0000-0000-000000000000') <> 'Projet A' then
    raise exception 'ÉCHEC : un admin non responsable a modifié le projet';
  end if;
end $$;
rollback;

-- ---- Collaborateur de A : ne voit que ses tâches et ses rapports
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e2', true);
do $$ begin
  if exists (select 1 from public.project_tasks) then raise exception 'ÉCHEC empA2 : voit la tâche d''un collègue'; end if;
  if exists (select 1 from public.task_reports) then raise exception 'ÉCHEC empA2 : voit le PV d''un collègue'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'task-reports') then raise exception 'ÉCHEC empA2 : voit les photos d''un collègue'; end if;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  if (select count(*) from public.project_tasks) <> 1 then raise exception 'ÉCHEC empA : ne voit pas sa tâche'; end if;
  if (select count(*) from public.task_reports) <> 1 then raise exception 'ÉCHEC empA : ne voit pas son PV'; end if;
  if (select count(*) from public.projects) <> 1 then raise exception 'ÉCHEC empA : ne voit pas son projet'; end if;
end $$;
rollback;

-- ---- Root : voit toutes les PME
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
do $$ begin
  if (select count(*) from public.organizations) <> 2 then raise exception 'ÉCHEC root : ne voit pas toutes les PME'; end if;
  if (select count(*) from public.task_reports) <> 2 then raise exception 'ÉCHEC root : ne voit pas tous les PV'; end if;
end $$;
rollback;

-- ---- Anonyme : aucun accès
begin;
set local role anon;
do $$ begin
  perform 1 from public.projects;
  raise exception 'ÉCHEC anon : lecture des projets autorisée';
exception when insufficient_privilege then null;
end $$;
rollback;
