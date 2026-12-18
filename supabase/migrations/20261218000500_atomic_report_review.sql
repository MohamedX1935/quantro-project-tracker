-- Lot 5 : validation d'un PV et clôture de la tâche dans une seule transaction.
-- Avant : deux requêtes successives depuis le navigateur ; si la seconde échouait,
-- le PV était validé mais la tâche restait ouverte (ou l'inverse).
-- La fonction est SECURITY INVOKER : RLS et déclencheurs de gouvernance s'appliquent
-- exactement comme pour une mise à jour directe.

create or replace function public.review_task_report(
  p_report_id uuid,
  p_status text,
  p_comment text default null,
  p_close_task boolean default false
)
returns public.task_reports
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_report public.task_reports;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Non authentifié' using errcode = '42501';
  end if;
  if p_status not in ('valide', 'revision_demandee') then
    raise exception 'Statut de revue invalide : %', p_status using errcode = '22023';
  end if;

  update public.task_reports
  set review_status = p_status,
      reviewed_by = v_uid,
      reviewed_at = now(),
      reviewer_comment = case
        when p_status = 'valide' then null
        else nullif(btrim(coalesce(p_comment, '')), '')
      end
  where id = p_report_id
  returning * into v_report;

  if not found then
    -- PV inexistant ou invisible pour cet utilisateur (autre entreprise, pas chef de projet)
    raise exception 'PV introuvable ou accès refusé' using errcode = '42501';
  end if;

  if p_status = 'valide' and p_close_task then
    update public.project_tasks set closed_by_admin = true where id = v_report.task_id;
    if not found then
      raise exception 'Clôture de la tâche refusée' using errcode = '42501';
    end if;
  elsif p_status = 'revision_demandee' then
    update public.project_tasks set closed_by_admin = false where id = v_report.task_id;
    if not found then
      raise exception 'Réouverture de la tâche refusée' using errcode = '42501';
    end if;
  end if;

  return v_report;
end;
$$;

revoke all on function public.review_task_report(uuid, text, text, boolean) from public, anon;
grant execute on function public.review_task_report(uuid, text, text, boolean) to authenticated;

-- Décision sur une demande de délai et report de l'échéance dans la même transaction.
-- Avant : la demande pouvait être « Approuvée » sans que l'échéance de la tâche bouge.
create or replace function private.extension_interval(p_extension text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case
    when p_extension ~* 'semaine' then make_interval(weeks => coalesce((regexp_match(p_extension, '(\d+)'))[1]::int, 0))
    when p_extension ~* 'jour' then make_interval(days => coalesce((regexp_match(p_extension, '(\d+)'))[1]::int, 0))
    else interval '0'
  end;
$$;

create or replace function public.decide_extension_request(
  p_request_id uuid,
  p_status text,
  p_admin_response text default null
)
returns public.extension_requests
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_request public.extension_requests;
  v_shift interval;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '42501';
  end if;
  if p_status not in ('Approuvée', 'Rejetée') then
    raise exception 'Décision invalide : %', p_status using errcode = '22023';
  end if;

  update public.extension_requests
  set status = p_status,
      admin_response = coalesce(nullif(btrim(coalesce(p_admin_response, '')), ''), admin_response),
      updated_at = now()
  where id = p_request_id
    and status = 'En attente'
  returning * into v_request;

  if not found then
    raise exception 'Demande introuvable, déjà traitée ou accès refusé' using errcode = '42501';
  end if;

  if p_status = 'Approuvée' then
    v_shift := private.extension_interval(v_request.requested_extension);
    if v_shift > interval '0' then
      update public.project_tasks
      set deadline = (deadline + v_shift)::date
      where id = v_request.task_id;
      if not found then
        raise exception 'Report de l''échéance refusé' using errcode = '42501';
      end if;
    end if;
  end if;

  return v_request;
end;
$$;

revoke all on function private.extension_interval(text) from public;
grant execute on function private.extension_interval(text) to authenticated;
revoke all on function public.decide_extension_request(uuid, text, text) from public, anon;
grant execute on function public.decide_extension_request(uuid, text, text) to authenticated;

-- Dépôt d'un PV : la tâche passe à « Terminé » dans la même transaction que l'insertion.
-- Avant : le navigateur faisait deux requêtes ; une coupure réseau entre les deux laissait
-- un PV déposé sur une tâche encore « En cours ».
create or replace function private.mark_task_done_on_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.project_tasks
  set status = 'Terminé'
  where id = new.task_id
    and status is distinct from 'Terminé';
  return new;
end;
$$;

revoke all on function private.mark_task_done_on_report() from public;

drop trigger if exists task_reports_mark_task_done on public.task_reports;
create trigger task_reports_mark_task_done
  after insert on public.task_reports
  for each row execute function private.mark_task_done_on_report();
