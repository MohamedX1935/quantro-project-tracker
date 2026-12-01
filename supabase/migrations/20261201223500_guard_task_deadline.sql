-- Empêcher l'échéance d'une tâche de dépasser celle de son projet parent
create or replace function private.guard_task_deadline()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_project_deadline date;
begin
  if new.deadline is null then
    return new;
  end if;

  select deadline into v_project_deadline
  from public.projects
  where id = new.project_id;

  if v_project_deadline is not null and new.deadline > v_project_deadline then
    raise exception 'L''échéance de la tâche (%) ne peut pas dépasser celle du projet (%)',
      to_char(new.deadline, 'DD/MM/YYYY'),
      to_char(v_project_deadline, 'DD/MM/YYYY')
      using errcode = '22007';
  end if;

  return new;
end;
$$;

drop trigger if exists project_tasks_guard_deadline on public.project_tasks;
create trigger project_tasks_guard_deadline
  before insert or update of deadline, project_id on public.project_tasks
  for each row execute function private.guard_task_deadline();
