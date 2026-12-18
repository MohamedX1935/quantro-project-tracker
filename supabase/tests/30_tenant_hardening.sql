-- Lot 2 : suspension, champs commerciaux, garde-fous d'insertion.

-- ---- Un admin ne peut pas modifier son forfait ni se réactiver
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  update public.organizations set max_users = 999 where id = 'aaaaaaaa-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : un admin a changé son quota';
exception when insufficient_privilege then null;
end $$;
-- mais il peut modifier son identité visuelle
update public.organizations set brand_color = '#112233', ice = '001234567000089' where id = 'aaaaaaaa-0000-0000-0000-000000000000';
do $$ begin
  if (select brand_color from public.organizations where id = 'aaaaaaaa-0000-0000-0000-000000000000') <> '#112233' then
    raise exception 'ÉCHEC : l''admin ne peut plus modifier sa marque';
  end if;
end $$;
rollback;

-- ---- Un collaborateur ne peut pas créer un PV déjà validé ni choisir sa référence
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
insert into public.task_reports (task_id, employee_id, summary, review_status, reviewed_by, reviewed_at, reference_code)
values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'Tentative',
        'valide', 'a0000000-0000-0000-0000-0000000000a1', now(), 'QTR-FAUX-0001');
do $$ begin
  if not exists (select 1 from public.task_reports where summary = 'Tentative') then
    raise exception 'ÉCHEC : la création normale d''un PV ne fonctionne plus';
  end if;
  if exists (select 1 from public.task_reports where summary = 'Tentative'
             and (review_status <> 'en_attente' or reviewed_by is not null or reference_code = 'QTR-FAUX-0001'
                  or reference_code is null)) then
    raise exception 'ÉCHEC : PV inséré pré-validé ou avec une référence choisie';
  end if;
end $$;
insert into public.extension_requests (task_id, employee_id, reason, status)
values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'test', 'Approuvée');
do $$ begin
  if not exists (select 1 from public.extension_requests where reason = 'test') then
    raise exception 'ÉCHEC : la demande de prolongation ne fonctionne plus';
  end if;
  if exists (select 1 from public.extension_requests where reason = 'test' and status <> 'En attente') then
    raise exception 'ÉCHEC : demande de prolongation auto-approuvée';
  end if;
end $$;
rollback;

-- ---- PME suspendue : plus aucun accès, mais le statut reste lisible
update public.organizations set is_active = false where id = 'aaaaaaaa-0000-0000-0000-000000000000';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  if exists (select 1 from public.projects) or exists (select 1 from public.task_reports)
     or exists (select 1 from storage.objects) then
    raise exception 'ÉCHEC : une PME suspendue accède encore à ses données';
  end if;
  if (select organization_active from public.get_my_account_status()) then
    raise exception 'ÉCHEC : statut de suspension non signalé';
  end if;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  insert into public.task_reports (task_id, employee_id, summary)
  values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'pendant suspension');
  raise exception 'ÉCHEC : PV créé pendant la suspension';
exception when insufficient_privilege then null;
end $$;
rollback;

-- La PME B n'est pas affectée, et le root voit toujours tout
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  if (select count(*) from public.projects) <> 1 then raise exception 'ÉCHEC : la PME B est impactée'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
do $$ begin
  if (select count(*) from public.projects) <> 2 then raise exception 'ÉCHEC : le root ne voit plus la PME suspendue'; end if;
end $$;
rollback;

update public.organizations set is_active = true where id = 'aaaaaaaa-0000-0000-0000-000000000000';
