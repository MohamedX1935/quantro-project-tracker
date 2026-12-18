-- Lot 4 : lien de réception client.
begin;
-- PV A validé et réserves levées (opérations système)
update public.task_reports set review_status = 'valide', reviewed_at = now(),
  reserve_lifted_at = now(), reserve_lift_note = 'Câble remplacé'
where id = 'a3000000-0000-0000-0000-000000000000';

set local role authenticated;

-- Un technicien ne peut pas créer de lien
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  perform public.create_reception_link('a3000000-0000-0000-0000-000000000000', 'pv');
  raise exception 'ÉCHEC : technicien a créé un lien';
exception when insufficient_privilege then null; end $$;

-- Chef de projet d'une autre entreprise : refusé
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  perform public.create_reception_link('a3000000-0000-0000-0000-000000000000', 'pv');
  raise exception 'ÉCHEC : lien créé sur un PV d''une autre entreprise';
exception when insufficient_privilege then null; end $$;

-- Chef de projet : création ; seul le hash est stocké
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
create temp table tok as
  select * from public.create_reception_link('a3000000-0000-0000-0000-000000000000', 'pv', 7, 'client@exemple.ma');
grant select on tok to anon, authenticated;
do $$ begin
  if (select count(*) from public.reception_tokens where token_hash = (select token from tok)) <> 0 then
    raise exception 'ÉCHEC : jeton stocké en clair';
  end if;
  if (select length(token) from tok) <> 64 then raise exception 'ÉCHEC : jeton trop court'; end if;
end $$;

-- Un second lien révoque le premier
create temp table tok2 as
  select * from public.create_reception_link('a3000000-0000-0000-0000-000000000000', 'pv');
grant select on tok2 to anon, authenticated;
do $$ begin
  if (select revoked_at is null from public.reception_tokens where id = (select token_id from tok)) then
    raise exception 'ÉCHEC : ancien lien non révoqué';
  end if;
end $$;

-- Le technicien ne voit pas les liens
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
do $$ begin
  if (select count(*) from public.reception_tokens) <> 0 then
    raise exception 'ÉCHEC : technicien voit les liens';
  end if;
end $$;

-- ---- Côté client (anonyme)
set local role anon;
select set_config('request.jwt.claim.sub', '', true);

do $$ begin
  perform 1 from public.reception_tokens;
  raise exception 'ÉCHEC : anon lit la table des jetons';
exception when insufficient_privilege then null; end $$;

-- Lien révoqué, jeton inventé, format invalide : refusés
do $$ begin
  perform public.get_reception((select token from tok));
  raise exception 'ÉCHEC : lien révoqué accepté';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.get_reception(repeat('a', 64));
  raise exception 'ÉCHEC : jeton inventé accepté';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.get_reception('x'' or 1=1 --');
  raise exception 'ÉCHEC : jeton mal formé accepté';
exception when insufficient_privilege then null; end $$;

-- Lecture : données limitées au PV
do $$
declare v jsonb := public.get_reception((select token from tok2));
begin
  if v->>'purpose' <> 'pv' or v->'report'->>'reference_code' is null or (v->>'already_answered')::boolean then
    raise exception 'ÉCHEC : lecture du lien %', v;
  end if;
  if v::text ~ 'employee_id|token_hash|@quantro.local' then
    raise exception 'ÉCHEC : données internes exposées';
  end if;
end $$;

-- Refus sans motif, ou sans consentement : refusés
do $$ begin
  perform public.submit_reception((select token from tok2), 'refuse', 'M. Client', null, null, null, true);
  raise exception 'ÉCHEC : refus sans motif';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.submit_reception((select token from tok2), 'accepte', 'M. Client');
  raise exception 'ÉCHEC : sans consentement';
exception when invalid_parameter_value then null; end $$;
-- Décision incompatible avec l'usage du lien
do $$ begin
  perform public.submit_reception((select token from tok2), 'reserves_levees', 'M. Client', null, null, null, true);
  raise exception 'ÉCHEC : décision incompatible';
exception when check_violation then null; end $$;

-- Réponse valide, liée à l'empreinte du PV
select public.submit_reception((select token from tok2), 'accepte', 'M. Client', 'Directeur', 'client@exemple.ma', null, true);

-- Usage unique
do $$ begin
  perform public.submit_reception((select token from tok2), 'accepte', 'Autre', null, null, null, true);
  raise exception 'ÉCHEC : lien utilisé deux fois';
exception when unique_violation then null; end $$;
do $$ begin
  if not (public.get_reception((select token from tok2))->>'already_answered')::boolean then
    raise exception 'ÉCHEC : réponse non signalée';
  end if;
end $$;

-- ---- Le chef de projet voit la réponse, liée à la version exacte du PV
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  if (select c.report_integrity_sha256 is distinct from r.integrity_sha256 or c.decision <> 'accepte'
      from public.client_receptions c join public.task_reports r on r.id = c.report_id) then
    raise exception 'ÉCHEC : réception non liée à l''empreinte du PV';
  end if;
end $$;
-- Une réponse client est immuable
do $$ begin
  update public.client_receptions set decision = 'refuse';
  raise exception 'ÉCHEC : réponse client modifiée';
exception when insufficient_privilege then null; end $$;

-- Levée de réserves : lien dédié
create temp table tok3 as
  select * from public.create_reception_link('a3000000-0000-0000-0000-000000000000', 'levee_reserves', 3);
grant select on tok3 to anon;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.submit_reception((select token from tok3), 'reserves_levees', 'M. Client', null, null, null, true);
rollback;

-- Un PV non validé ne peut pas être envoyé
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
insert into public.task_reports (id, task_id, employee_id, summary)
values ('a7000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-0000000000e1', 'Non validé');
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  perform public.create_reception_link('a7000000-0000-0000-0000-000000000001', 'pv');
  raise exception 'ÉCHEC : lien sur PV non validé';
exception when object_not_in_prerequisite_state then null; end $$;
rollback;
