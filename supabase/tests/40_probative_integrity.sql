-- Lot 3 : scellement serveur et immuabilité des PV.

-- ---- Brouillon : pas de scellement, l'auteur modifie librement
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
insert into public.task_reports (id, task_id, employee_id, summary, integrity_sha256, sealed_at)
values ('a3000000-0000-0000-0000-0000000000d1', 'a2000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-0000000000e1', 'Brouillon', 'f'||repeat('0',63), now());
do $$ begin
  if (select integrity_sha256 is not null or sealed_at is not null from public.task_reports
      where id = 'a3000000-0000-0000-0000-0000000000d1') then
    raise exception 'ÉCHEC : le navigateur a pu imposer une empreinte sur un brouillon';
  end if;
end $$;
update public.task_reports set summary = 'Brouillon corrigé' where id = 'a3000000-0000-0000-0000-0000000000d1';

-- ---- Signature client : scellement calculé par la base
update public.task_reports
set client_signer_name = 'Amina', client_signature_path = 'a0000000-0000-0000-0000-0000000000e1/a2/sig.png',
    client_signature_sha256 = repeat('a', 64), client_signed_at = now() - interval '2 days',
    signature_captured_offline = true, client_consent_accepted = true,
    integrity_sha256 = 'falsifie'
where id = 'a3000000-0000-0000-0000-0000000000d1';
do $$
declare r public.task_reports;
begin
  select * into r from public.task_reports where id = 'a3000000-0000-0000-0000-0000000000d1';
  if r.integrity_schema <> 'quantro-pv-v3' or r.sealed_at is null then raise exception 'ÉCHEC : PV signé non scellé'; end if;
  if r.integrity_sha256 = 'falsifie' or r.integrity_sha256 <> private.compute_report_hash(r) then
    raise exception 'ÉCHEC : empreinte non calculée par la base';
  end if;
  if r.client_signed_at > now() - interval '1 day' then raise exception 'ÉCHEC : heure réelle de signature hors ligne perdue'; end if;
end $$;

-- ---- Le technicien ne peut plus rien modifier sur le fond
do $$ begin
  update public.task_reports set summary = 'falsifié' where id = 'a3000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC : technicien a modifié un PV signé';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.task_reports set client_signer_name = 'Moi-même' where id = 'a3000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC : nom du signataire modifié';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.task_reports set integrity_sha256 = 'x' where id = 'a3000000-0000-0000-0000-0000000000d1';
  if (select integrity_sha256 from public.task_reports where id = 'a3000000-0000-0000-0000-0000000000d1') = 'x' then
    raise exception 'ÉCHEC : empreinte écrasée par le navigateur';
  end if;
end $$;
-- Fichier du PV scellé : suppression refusée (aucune ligne supprimée)
insert into storage.objects (bucket_id, name) values ('task-reports', 'a0000000-0000-0000-0000-0000000000e1/a2/sig.png');
delete from storage.objects where name = 'a0000000-0000-0000-0000-0000000000e1/a2/sig.png';
do $$ begin
  if not exists (select 1 from storage.objects where name = 'a0000000-0000-0000-0000-0000000000e1/a2/sig.png') then
    raise exception 'ÉCHEC : fichier de signature d''un PV scellé supprimé';
  end if;
end $$;
-- Le cachet humide s'archive une fois
update public.task_reports set stamped_pv_path = 'a0000000-0000-0000-0000-0000000000e1/a2/stamp.jpg', stamped_pv_name = 'stamp.jpg'
where id = 'a3000000-0000-0000-0000-0000000000d1';
do $$ begin
  update public.task_reports set stamped_pv_path = 'autre.jpg' where id = 'a3000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC : PV cacheté remplacé';
exception when insufficient_privilege then null; end $$;

-- ---- Le chef de projet valide, mais ne peut pas réécrire ni dévalider
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
update public.task_reports set review_status = 'valide', reviewed_by = 'a0000000-0000-0000-0000-0000000000a1', reviewed_at = now()
where id = 'a3000000-0000-0000-0000-0000000000d1';
do $$ begin
  update public.task_reports set summary = 'réécrit par le chef' where id = 'a3000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC : le chef de projet a réécrit un PV scellé';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.task_reports set review_status = 'revision_demandee' where id = 'a3000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC : PV validé dévalidé';
exception when insufficient_privilege then null; end $$;
do $$
declare v record;
begin
  select * into v from public.verify_report_integrity('a3000000-0000-0000-0000-0000000000d1');
  if not v.is_intact then raise exception 'ÉCHEC : vérification d''intégrité négative sur un PV intact'; end if;
  if (select count(*) from public.task_report_events where report_id = 'a3000000-0000-0000-0000-0000000000d1') < 4 then
    raise exception 'ÉCHEC : journal d''audit incomplet';
  end if;
end $$;
rollback;

-- ---- Root : même règle
begin;
update public.task_reports set review_status = 'valide' where id = 'a3000000-0000-0000-0000-000000000000';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
do $$ begin
  update public.task_reports set summary = 'root' where id = 'a3000000-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : le root a réécrit un PV validé';
exception when insufficient_privilege then null; end $$;
rollback;

-- ---- Validation puis signature tardive du client : autorisée une fois
begin;
update public.task_reports set review_status = 'valide' where id = 'a3000000-0000-0000-0000-000000000000';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
update public.task_reports set client_signer_name = 'Client', client_signature_path = 'x/sig.png', client_signed_at = now()
where id = 'a3000000-0000-0000-0000-000000000000';
do $$ begin
  if (select client_signature_path from public.task_reports where id = 'a3000000-0000-0000-0000-000000000000') <> 'x/sig.png' then
    raise exception 'ÉCHEC : signature après validation impossible';
  end if;
end $$;
-- Levée de réserves refusée sur un PV conforme
do $$ begin
  update public.task_reports set reserve_lift_note = 'ok' where id = 'a3000000-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : levée de réserves sur un PV sans réserve';
exception when insufficient_privilege then null; end $$;
rollback;

-- ---- Levée de réserves : une seule fois, horodatée par la base
begin;
update public.task_reports set delivery_status = 'avec_reserves', review_status = 'valide' where id = 'a3000000-0000-0000-0000-000000000000';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
update public.task_reports set reserve_lift_note = 'Câble remplacé', reserve_lifted_at = '2020-01-01'
where id = 'a3000000-0000-0000-0000-000000000000';
do $$ begin
  if (select reserve_lifted_at < now() - interval '1 minute' or reserve_lifted_by is null
      from public.task_reports where id = 'a3000000-0000-0000-0000-000000000000') then
    raise exception 'ÉCHEC : date de levée choisie par le navigateur';
  end if;
end $$;
do $$ begin
  update public.task_reports set reserve_lift_note = 'autre' where id = 'a3000000-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : levée de réserves modifiée';
exception when insufficient_privilege then null; end $$;
rollback;

-- ---- Signature datée dans le futur refusée
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  update public.task_reports set client_signature_path = 'y.png', client_signed_at = now() + interval '1 day'
  where id = 'a3000000-0000-0000-0000-000000000000';
  raise exception 'ÉCHEC : signature datée dans le futur acceptée';
exception when invalid_datetime_format then null; end $$;
rollback;
