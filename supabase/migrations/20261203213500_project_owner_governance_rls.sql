-- Governance Combo A + B:
-- All admins can read projects/tasks/reports for team visibility,
-- but only the project owner (created_by) or root can mutate, validate, or close.

CREATE OR REPLACE FUNCTION private.is_project_owner(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects
    WHERE id = p_project_id
      AND created_by = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.guard_task_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.is_root()
     OR private.is_project_owner(NEW.project_id) THEN
    RETURN NEW;
  END IF;

  IF NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id
     OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
     OR NEW.priority IS DISTINCT FROM OLD.priority
     OR NEW.deadline IS DISTINCT FROM OLD.deadline
     OR NEW.closed_by_admin IS DISTINCT FROM OLD.closed_by_admin
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Seul le responsable du projet ou un super-administrateur peut modifier ces champs'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_task_report_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.is_root()
     OR private.is_task_project_owner(NEW.task_id) THEN
    RETURN NEW;
  END IF;

  IF OLD.review_status = 'valide' THEN
    RAISE EXCEPTION 'Un rapport validé ne peut plus être modifié par un collaborateur'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.reviewer_comment IS DISTINCT FROM OLD.reviewer_comment
     OR (NEW.review_status IS DISTINCT FROM OLD.review_status AND NEW.review_status <> 'en_attente') THEN
    RAISE EXCEPTION 'Seul le responsable du projet ou un super-administrateur peut valider ou commenter ce rapport'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.review_status = 'revision_demandee' THEN
    NEW.review_status := 'en_attente';
  END IF;

  RETURN NEW;
END;
$$;

ALTER POLICY "Admins can update projects" ON public.projects
  USING ((SELECT private.is_root()) OR created_by = (SELECT auth.uid()))
  WITH CHECK ((SELECT private.is_root()) OR created_by = (SELECT auth.uid()));

ALTER POLICY "Admins can delete projects" ON public.projects
  USING ((SELECT private.is_root()) OR created_by = (SELECT auth.uid()));

ALTER POLICY "Admins can insert assignments" ON public.project_assignments
  WITH CHECK ((SELECT private.is_root()) OR private.is_project_owner(project_id));

ALTER POLICY "Admins can update assignments" ON public.project_assignments
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id))
  WITH CHECK ((SELECT private.is_root()) OR private.is_project_owner(project_id));

ALTER POLICY "Admins can delete assignments" ON public.project_assignments
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id));

ALTER POLICY "Admins can insert tasks" ON public.project_tasks
  WITH CHECK ((SELECT private.is_root()) OR private.is_project_owner(project_id));

ALTER POLICY "Admins can delete tasks" ON public.project_tasks
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id));

ALTER POLICY "Admins or assignee can update tasks" ON public.project_tasks
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id) OR assignee_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT private.is_root()) OR private.is_project_owner(project_id) OR assignee_id = (SELECT auth.uid()));

ALTER POLICY "Admins can delete reports" ON public.task_reports
  USING ((SELECT private.is_root()) OR private.is_task_project_owner(task_id));

ALTER POLICY "Admins or owner can update reports" ON public.task_reports
  USING ((SELECT private.is_root()) OR private.is_task_project_owner(task_id) OR employee_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT private.is_root()) OR private.is_task_project_owner(task_id) OR employee_id = (SELECT auth.uid()));

CREATE INDEX IF NOT EXISTS projects_created_by_idx ON public.projects (created_by);
