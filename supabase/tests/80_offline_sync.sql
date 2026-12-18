-- Lot 9 : droits de synchronisation hors ligne (public.sync_grants).
begin;

-- Par défaut l'option est coupée : aucun droit
do $$ begin
  if (select count(*) from public.sync_grants) <> 0 then
    raise exception 'ÉCHEC : droits hors ligne sans option activée';
  end if;
end $$;

-- Un admin ne peut pas activer l'option lui-même
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  update public.organizations set offline_enabled = true where id = 'aaaaaaaa-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : un admin a activé le hors ligne sans le root';
exception when insufficient_privilege then null; end $$;

-- Le root l'active pour la PME A
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
update public.organizations set offline_enabled = true where id = 'aaaaaaaa-0000-0000-0000-000000000000';
reset role;

do $$ begin
  -- Admin A : org_admin + org_member sur A, rien d'autre
  if (select count(*) from public.sync_grants
      where user_id = 'a0000000-0000-0000-0000-0000000000a1'
        and scope in ('org_admin', 'org_member')
        and scope_id = 'aaaaaaaa-0000-0000-0000-000000000000') <> 2 then
    raise exception 'ÉCHEC : droits admin A incorrects';
  end if;
  -- Collaborateur A : employee (lui-même), org_member, project A uniquement
  if (select count(*) from public.sync_grants where user_id = 'a0000000-0000-0000-0000-0000000000e1') <> 3
     or not exists (select 1 from public.sync_grants
                    where user_id = 'a0000000-0000-0000-0000-0000000000e1'
                      and scope = 'project' and scope_id = 'a1000000-0000-0000-0000-000000000000')
     or exists (select 1 from public.sync_grants
                where user_id = 'a0000000-0000-0000-0000-0000000000e1' and scope = 'org_admin') then
    raise exception 'ÉCHEC : droits collaborateur A incorrects';
  end if;
  -- Collaborateur A2 non affecté : aucun projet
  if exists (select 1 from public.sync_grants
             where user_id = 'a0000000-0000-0000-0000-0000000000e2' and scope = 'project') then
    raise exception 'ÉCHEC : projet synchronisé sans affectation';
  end if;
  -- PME B (option coupée) et root : rien
  if exists (select 1 from public.sync_grants
             where user_id in ('b0000000-0000-0000-0000-0000000000b1',
                               'b0000000-0000-0000-0000-0000000000e1',
                               '00000000-0000-0000-0000-00000000000f')) then
    raise exception 'ÉCHEC : droits hors ligne pour la PME B ou le root';
  end if;
end $$;

-- Affectation puis désaffectation : le droit projet suit
insert into public.project_assignments (project_id, employee_id)
values ('a1000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e2');
do $$ begin
  if not exists (select 1 from public.sync_grants
                 where user_id = 'a0000000-0000-0000-0000-0000000000e2' and scope = 'project') then
    raise exception 'ÉCHEC : affectation non répercutée';
  end if;
end $$;
delete from public.project_assignments
where project_id = 'a1000000-0000-0000-0000-000000000000'
  and employee_id = 'a0000000-0000-0000-0000-0000000000e2';
do $$ begin
  if exists (select 1 from public.sync_grants
             where user_id = 'a0000000-0000-0000-0000-0000000000e2' and scope = 'project') then
    raise exception 'ÉCHEC : désaffectation non répercutée';
  end if;
end $$;

-- Changement de rôle : un collaborateur promu admin perd ses droits « employee »
update public.app_users set role = 'admin' where id = 'a0000000-0000-0000-0000-0000000000e2';
do $$ begin
  if exists (select 1 from public.sync_grants
             where user_id = 'a0000000-0000-0000-0000-0000000000e2' and scope = 'employee')
     or not exists (select 1 from public.sync_grants
                    where user_id = 'a0000000-0000-0000-0000-0000000000e2' and scope = 'org_admin') then
    raise exception 'ÉCHEC : changement de rôle non répercuté';
  end if;
end $$;

-- Un utilisateur ne voit que ses propres droits
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  if exists (select 1 from public.sync_grants
             where user_id <> 'a0000000-0000-0000-0000-0000000000e1') then
    raise exception 'ÉCHEC : droits d''autres utilisateurs visibles';
  end if;
  if (select count(*) from public.sync_grants) <> 3 then
    raise exception 'ÉCHEC : ses propres droits ne sont pas visibles';
  end if;
end $$;
do $$ begin
  insert into public.sync_grants (user_id, scope, scope_id)
  values ('a0000000-0000-0000-0000-0000000000e1', 'org_admin', 'aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'ÉCHEC : un utilisateur s''est attribué un droit';
exception when insufficient_privilege then null; end $$;
reset role;

-- Suspension de la PME : tous les droits disparaissent
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
update public.organizations set is_active = false where id = 'aaaaaaaa-0000-0000-0000-000000000000';
do $$ begin
  if exists (select 1 from public.sync_grants) then
    raise exception 'ÉCHEC : droits conservés après suspension';
  end if;
end $$;

-- La publication de réplication couvre les tables synchronisées
do $$ begin
  if (select count(*) from pg_publication_tables where pubname = 'powersync') <> 8 then
    raise exception 'ÉCHEC : publication powersync incomplète';
  end if;
end $$;

rollback;
