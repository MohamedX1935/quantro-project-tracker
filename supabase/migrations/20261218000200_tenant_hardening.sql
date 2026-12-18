-- =====================================================================
-- Lot 2 : durcissement multi-tenant et comptes
--  1. Une PME suspendue (is_active = false) n'accède plus à aucune donnée.
--  2. Seul le root modifie forfait, quota, statut et slug d'une PME.
--  3. À l'insertion, un collaborateur ne peut ni pré-valider un PV,
--     ni choisir sa référence, ni usurper un autre auteur.
--  4. Une demande de prolongation naît toujours « En attente ».
-- =====================================================================

-- 1. Suspension appliquée par la base -----------------------------------
-- current_org_id() ne renvoie plus rien pour une PME suspendue : toutes les
-- politiques bornées par in_same_org() se ferment d'elles-mêmes.
CREATE OR REPLACE FUNCTION private.current_org_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT u.organization_id
  FROM public.app_users u
  JOIN public.organizations o ON o.id = u.organization_id
  WHERE u.id = (SELECT auth.uid()) AND o.is_active;
$$;

-- Statut du compte lisible par l'application pour afficher un message clair
CREATE OR REPLACE FUNCTION public.get_my_account_status()
RETURNS TABLE (role text, organization_active boolean, organization_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT u.role,
         CASE WHEN u.role = 'root' THEN true ELSE coalesce(o.is_active, false) END,
         o.name
  FROM public.app_users u
  LEFT JOIN public.organizations o ON o.id = u.organization_id
  WHERE u.id = (SELECT auth.uid());
$$;
REVOKE ALL ON FUNCTION public.get_my_account_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_account_status() TO authenticated;

-- Les créations de PV et de demandes de prolongation exigent aussi une PME active
ALTER POLICY "quantro_reports_insert" ON public.task_reports
  WITH CHECK (employee_id = (SELECT auth.uid())
              AND private.is_task_assignee(task_id)
              AND private.in_same_org(organization_id));

ALTER POLICY "quantro_extensions_insert" ON public.extension_requests
  WITH CHECK (employee_id = (SELECT auth.uid())
              AND private.is_task_assignee(task_id)
              AND private.in_same_org(organization_id));

-- Les fichiers suivent la même règle
ALTER POLICY "quantro_report_files_insert" ON storage.objects
  WITH CHECK (bucket_id = 'task-reports'
              AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
              AND ((SELECT private.is_root()) OR private.current_org_id() IS NOT NULL));

ALTER POLICY "quantro_report_files_select" ON storage.objects
  USING (bucket_id = 'task-reports'
         AND ((SELECT private.is_root()) OR private.current_org_id() IS NOT NULL)
         AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
              OR ((SELECT private.is_admin())
                  AND private.is_same_org_folder_owner((storage.foldername(name))[1]))));

-- 2. Champs commerciaux réservés au root --------------------------------
CREATE OR REPLACE FUNCTION private.guard_organization_update()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_root() THEN
    RETURN NEW;
  END IF;
  IF NEW.plan IS DISTINCT FROM OLD.plan
     OR NEW.max_users IS DISTINCT FROM OLD.max_users
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Seul le super-administrateur peut modifier le forfait, le quota ou le statut de l''entreprise'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER organizations_guard_update
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.guard_organization_update();

-- 3. Garde-fou à la création d'un PV ------------------------------------
-- Déclenché avant task_reports_set_reference (ordre alphabétique des triggers).
CREATE OR REPLACE FUNCTION private.guard_task_report_insert()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_root() THEN
    RETURN NEW;
  END IF;
  NEW.employee_id := (SELECT auth.uid());
  NEW.review_status := 'en_attente';
  NEW.reviewed_by := NULL;
  NEW.reviewed_at := NULL;
  NEW.reviewer_comment := NULL;
  NEW.reference_code := NULL;
  NEW.reserve_lifted_at := NULL;
  NEW.reserve_lifted_by := NULL;
  NEW.reserve_lift_note := NULL;
  NEW.reserve_lift_attachment_path := NULL;
  NEW.reserve_lift_attachment_name := NULL;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER task_reports_guard_insert
  BEFORE INSERT ON public.task_reports
  FOR EACH ROW EXECUTE FUNCTION private.guard_task_report_insert();

-- 4. Demande de prolongation ---------------------------------------------
CREATE OR REPLACE FUNCTION private.guard_extension_request_insert()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_root() THEN
    RETURN NEW;
  END IF;
  NEW.employee_id := (SELECT auth.uid());
  NEW.status := 'En attente';
  NEW.admin_response := NULL;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER extension_requests_guard_insert
  BEFORE INSERT ON public.extension_requests
  FOR EACH ROW EXECUTE FUNCTION private.guard_extension_request_insert();

REVOKE ALL ON FUNCTION private.guard_organization_update() FROM public;
REVOKE ALL ON FUNCTION private.guard_task_report_insert() FROM public;
REVOKE ALL ON FUNCTION private.guard_extension_request_insert() FROM public;
