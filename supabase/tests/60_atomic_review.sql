-- Lot 5 : validation + clôture atomiques.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
insert into public.task_reports (id, task_id, employee_id, summary)
values ('a6000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-0000000000e1', 'PV à revoir');

-- Un technicien ne peut pas valider son propre PV
do $$ begin
  perform public.review_task_report('a6000000-0000-0000-0000-000000000001', 'valide', null, true);
  raise exception 'ÉCHEC : technicien a validé son PV';
exception when insufficient_privilege then null; end $$;

-- Un chef de projet d'une autre entreprise ne voit pas le PV
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  perform public.review_task_report('a6000000-0000-0000-0000-000000000001', 'valide', null, true);
  raise exception 'ÉCHEC : PV d''une autre entreprise validé';
exception when insufficient_privilege then null; end $$;

-- Statut inconnu refusé
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  perform public.review_task_report('a6000000-0000-0000-0000-000000000001', 'n_importe_quoi');
  raise exception 'ÉCHEC : statut inconnu accepté';
exception when invalid_parameter_value then null; end $$;

-- Demande de complément : commentaire conservé, tâche rouverte
select public.review_task_report('a6000000-0000-0000-0000-000000000001', 'revision_demandee', '  Photo floue  ');
do $$
declare r public.task_reports;
begin
  select * into r from public.task_reports where id = 'a6000000-0000-0000-0000-000000000001';
  if r.review_status <> 'revision_demandee' or r.reviewer_comment <> 'Photo floue'
     or r.reviewed_by <> 'a0000000-0000-0000-0000-0000000000a1' then
    raise exception 'ÉCHEC : demande de complément mal enregistrée';
  end if;
  if (select closed_by_admin from public.project_tasks where id = 'a2000000-0000-0000-0000-000000000000') then
    raise exception 'ÉCHEC : tâche non rouverte';
  end if;
end $$;

-- Validation avec clôture : les deux changements ensemble
select public.review_task_report('a6000000-0000-0000-0000-000000000001', 'valide', 'ignoré', true);
do $$ begin
  if (select review_status <> 'valide' or reviewer_comment is not null
      from public.task_reports where id = 'a6000000-0000-0000-0000-000000000001') then
    raise exception 'ÉCHEC : PV non validé';
  end if;
  if not (select closed_by_admin from public.project_tasks where id = 'a2000000-0000-0000-0000-000000000000') then
    raise exception 'ÉCHEC : tâche non clôturée avec la validation';
  end if;
end $$;
rollback;

-- Décision sur une demande de délai : échéance reportée dans la même transaction
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
insert into public.extension_requests (id, task_id, reason, requested_extension)
values ('a6000000-0000-0000-0000-0000000000e1', 'a2000000-0000-0000-0000-000000000000', 'Livraison', '2 semaines');

-- Le technicien ne peut pas s'accorder un délai
do $$ begin
  perform public.decide_extension_request('a6000000-0000-0000-0000-0000000000e1', 'Approuvée');
  raise exception 'ÉCHEC : technicien a approuvé sa demande';
exception when insufficient_privilege then null; end $$;

-- Autre entreprise : invisible
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  perform public.decide_extension_request('a6000000-0000-0000-0000-0000000000e1', 'Approuvée');
  raise exception 'ÉCHEC : demande d''une autre entreprise traitée';
exception when insufficient_privilege then null; end $$;

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000a1', true);
create temp table before_deadline as
  select deadline from public.project_tasks where id = 'a2000000-0000-0000-0000-000000000000';
select public.decide_extension_request('a6000000-0000-0000-0000-0000000000e1', 'Approuvée', 'OK');
do $$ begin
  if (select deadline from public.project_tasks where id = 'a2000000-0000-0000-0000-000000000000')
     <> (select deadline + 14 from before_deadline) then
    raise exception 'ÉCHEC : échéance non reportée de 2 semaines';
  end if;
  if (select status <> 'Approuvée' or admin_response <> 'OK' from public.extension_requests
      where id = 'a6000000-0000-0000-0000-0000000000e1') then
    raise exception 'ÉCHEC : décision non enregistrée';
  end if;
end $$;

-- Une demande déjà traitée ne peut pas être rejouée (pas de double report)
do $$ begin
  perform public.decide_extension_request('a6000000-0000-0000-0000-0000000000e1', 'Approuvée');
  raise exception 'ÉCHEC : délai accordé deux fois';
exception when insufficient_privilege then null; end $$;

do $$ begin
  if private.extension_interval('3 jours') <> interval '3 days'
     or private.extension_interval('1 semaine') <> interval '7 days'
     or private.extension_interval('n''importe quoi') <> interval '0' then
    raise exception 'ÉCHEC : conversion des délais';
  end if;
end $$;
rollback;

-- Dépôt d'un PV : la tâche passe à « Terminé » dans la même transaction
begin;
update public.project_tasks set status = 'En cours' where id = 'a2000000-0000-0000-0000-000000000000';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-0000000000e1', true);
insert into public.task_reports (task_id, employee_id, summary)
values ('a2000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000e1', 'Fini');
do $$ begin
  if (select status from public.project_tasks where id = 'a2000000-0000-0000-0000-000000000000') <> 'Terminé' then
    raise exception 'ÉCHEC : tâche non terminée au dépôt du PV';
  end if;
end $$;
rollback;
