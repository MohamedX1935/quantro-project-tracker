-- Lot 7 : contraintes d'entrée et limitation de débit.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
update public.organizations set ice = '001 584 920 000 064' where id = 'aaaaaaaa-0000-0000-0000-000000000000';
do $$ begin
  if (select ice from public.organizations where id = 'aaaaaaaa-0000-0000-0000-000000000000') <> '001584920000064' then
    raise exception 'ÉCHEC : ICE non normalisé';
  end if;
end $$;
do $$ begin
  update public.organizations set ice = '12345' where id = 'aaaaaaaa-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : ICE invalide accepté';
exception when check_violation then null; end $$;
do $$ begin
  update public.projects set name = repeat('x', 500) where id = 'a1000000-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : nom de projet trop long accepté';
exception when check_violation then null; end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  insert into public.task_reports (task_id, employee_id, summary, arrival_time)
  values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'x', '25:99');
  raise exception 'ÉCHEC : horaire invalide accepté';
exception when check_violation then null; end $$;
do $$ begin
  insert into public.task_reports (task_id, employee_id, summary, checklist)
  values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'x', '{"a":1}');
  raise exception 'ÉCHEC : checklist non tableau acceptée';
exception when check_violation then null; end $$;
-- Un PV valide passe toujours
insert into public.task_reports (task_id, employee_id, summary, arrival_time, departure_time, time_spent)
values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'PV normal', '08:30', '13:00', 4.5);
rollback;

-- Limitation de débit : la 121e création dans l'heure est refusée
begin;
do $$
declare ok boolean;
begin
  for i in 1..120 loop
    ok := private.consume_rate_limit('test:limite', 120, 3600);
    if not ok then raise exception 'ÉCHEC : limite atteinte trop tôt (%)', i; end if;
  end loop;
  if private.consume_rate_limit('test:limite', 120, 3600) then
    raise exception 'ÉCHEC : limite de débit non appliquée';
  end if;
end $$;
rollback;

-- Le bucket des PV refuse désormais les types non prévus
do $$ begin
  if not exists (select 1 from storage.buckets where id = 'task-reports'
                 and 'application/pdf' = any (allowed_mime_types)
                 and not ('text/html' = any (allowed_mime_types))) then
    raise exception 'ÉCHEC : types MIME du bucket task-reports';
  end if;
end $$;
