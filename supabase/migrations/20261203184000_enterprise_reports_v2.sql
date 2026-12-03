-- Système de rapports d'entreprise v2 :
-- Référence unique (QTR-YYYY-XXXX), état de livraison, checklist, workflow de validation
create sequence if not exists public.task_reports_ref_seq start 1;

alter table public.task_reports
  add column if not exists reference_code text,
  add column if not exists delivery_status text not null default 'conforme'
    check (delivery_status in ('conforme', 'avec_reserves', 'partiel')),
  add column if not exists checklist jsonb not null default '[]'::jsonb,
  add column if not exists review_status text not null default 'en_attente'
    check (review_status in ('en_attente', 'valide', 'revision_demandee')),
  add column if not exists reviewed_by uuid references public.app_users (id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewer_comment text,
  add column if not exists updated_at timestamptz not null default now();

create or replace function private.set_report_reference()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.reference_code is null or trim(new.reference_code) = '' then
    new.reference_code := 'QTR-' || to_char(coalesce(new.created_at, now()), 'YYYY') || '-' ||
      lpad(nextval('public.task_reports_ref_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

create trigger task_reports_set_reference
  before insert on public.task_reports
  for each row execute function private.set_report_reference();

create trigger task_reports_set_updated_at
  before update on public.task_reports
  for each row execute function private.set_updated_at();

create or replace function private.guard_task_report_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.is_admin() then
    return new;
  end if;

  if old.review_status = 'valide' then
    raise exception 'Un rapport validé ne peut plus être modifié par un collaborateur'
      using errcode = '42501';
  end if;

  if new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.reviewer_comment is distinct from old.reviewer_comment
     or (new.review_status is distinct from old.review_status and new.review_status <> 'en_attente') then
    raise exception 'Seul un administrateur peut valider ou commenter un rapport'
      using errcode = '42501';
  end if;

  if old.review_status = 'revision_demandee' then
    new.review_status := 'en_attente';
  end if;

  return new;
end;
$$;

create trigger task_reports_guard_update
  before update on public.task_reports
  for each row execute function private.guard_task_report_update();

update public.task_reports
set reference_code = 'QTR-' || to_char(created_at, 'YYYY') || '-' || lpad(nextval('public.task_reports_ref_seq')::text, 4, '0')
where reference_code is null;

create unique index if not exists task_reports_reference_code_idx on public.task_reports (reference_code);
create index if not exists task_reports_review_status_idx on public.task_reports (review_status);
create index if not exists task_reports_reviewed_by_idx on public.task_reports (reviewed_by);
