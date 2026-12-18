-- =====================================================================
-- Lot 1 : politiques RLS de référence (isolation stricte entre PME)
--
-- Les politiques de production ne sont pas toutes versionnées. Plutôt que de
-- modifier des politiques dont on ignore le nom exact, cette migration SUPPRIME
-- toutes les politiques des tables métier et des buckets Quantro puis recrée un
-- jeu complet, connu et testé (supabase/tests). Le résultat est identique quel
-- que soit l'état de départ.
--
-- Règles conservées (gouvernance « Combo A + B ») :
--   * root voit et gère toutes les PME ;
--   * un admin voit toute sa PME, mais seul le créateur du projet le modifie,
--     valide ses PV et arbitre ses prolongations ;
--   * un collaborateur ne voit que ses tâches, ses rapports, ses demandes.
-- Nouveauté : chaque lecture et écriture est bornée à la PME de l'appelant.
-- =====================================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE (schemaname = 'public' AND tablename IN (
            'organizations', 'app_users', 'projects', 'project_assignments',
            'project_tasks', 'extension_requests', 'task_reports'))
       OR (schemaname = 'storage' AND tablename = 'objects' AND (
            policyname ILIKE '%report%' OR policyname ILIKE '%org%' OR
            policyname ILIKE '%logo%' OR policyname ILIKE '%own folder%' OR
            policyname ILIKE 'quantro%'))
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- organizations
CREATE POLICY "quantro_org_select" ON public.organizations
  FOR SELECT TO authenticated
  USING (private.in_same_org(id));

CREATE POLICY "quantro_org_update" ON public.organizations
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_root()) OR (id = private.current_org_id() AND (SELECT private.is_admin())))
  WITH CHECK ((SELECT private.is_root()) OR (id = private.current_org_id() AND (SELECT private.is_admin())));

-- ---------------------------------------------------------------- app_users
CREATE POLICY "quantro_users_select" ON public.app_users
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR private.in_same_org(organization_id));

CREATE POLICY "quantro_users_update_specialty" ON public.app_users
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()) AND private.in_same_org(organization_id))
  WITH CHECK ((SELECT private.is_admin()) AND private.in_same_org(organization_id));

-- ---------------------------------------------------------------- projects
CREATE POLICY "quantro_projects_select" ON public.projects
  FOR SELECT TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_admin()) OR private.is_project_member(id)));

CREATE POLICY "quantro_projects_insert" ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()) AND private.in_same_org(organization_id));

CREATE POLICY "quantro_projects_update" ON public.projects
  FOR UPDATE TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR created_by = (SELECT auth.uid())))
  WITH CHECK (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR created_by = (SELECT auth.uid())));

CREATE POLICY "quantro_projects_delete" ON public.projects
  FOR DELETE TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR created_by = (SELECT auth.uid())));

-- ---------------------------------------------------------------- project_assignments
CREATE POLICY "quantro_assignments_select" ON public.project_assignments
  FOR SELECT TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_admin()) OR employee_id = (SELECT auth.uid())));

CREATE POLICY "quantro_assignments_insert" ON public.project_assignments
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT private.is_root()) OR private.is_project_owner(project_id))
              AND private.in_same_org(organization_id));

CREATE POLICY "quantro_assignments_update" ON public.project_assignments
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id))
  WITH CHECK (((SELECT private.is_root()) OR private.is_project_owner(project_id))
              AND private.in_same_org(organization_id));

CREATE POLICY "quantro_assignments_delete" ON public.project_assignments
  FOR DELETE TO authenticated
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id));

-- ---------------------------------------------------------------- project_tasks
CREATE POLICY "quantro_tasks_select" ON public.project_tasks
  FOR SELECT TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_admin()) OR assignee_id = (SELECT auth.uid())));

CREATE POLICY "quantro_tasks_insert" ON public.project_tasks
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT private.is_root()) OR private.is_project_owner(project_id))
              AND private.in_same_org(organization_id));

CREATE POLICY "quantro_tasks_update" ON public.project_tasks
  FOR UPDATE TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR private.is_project_owner(project_id)
              OR assignee_id = (SELECT auth.uid())))
  WITH CHECK (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR private.is_project_owner(project_id)
              OR assignee_id = (SELECT auth.uid())));

CREATE POLICY "quantro_tasks_delete" ON public.project_tasks
  FOR DELETE TO authenticated
  USING ((SELECT private.is_root()) OR private.is_project_owner(project_id));

-- ---------------------------------------------------------------- extension_requests
CREATE POLICY "quantro_extensions_select" ON public.extension_requests
  FOR SELECT TO authenticated
  USING (private.in_same_org(organization_id)
         AND (employee_id = (SELECT auth.uid()) OR (SELECT private.is_root())
              OR private.is_task_project_owner(task_id)));

CREATE POLICY "quantro_extensions_insert" ON public.extension_requests
  FOR INSERT TO authenticated
  WITH CHECK (employee_id = (SELECT auth.uid()) AND private.is_task_assignee(task_id));

CREATE POLICY "quantro_extensions_update" ON public.extension_requests
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_root()) OR private.is_task_project_owner(task_id))
  WITH CHECK ((SELECT private.is_root()) OR private.is_task_project_owner(task_id));

CREATE POLICY "quantro_extensions_delete" ON public.extension_requests
  FOR DELETE TO authenticated
  USING ((SELECT private.is_root()) OR private.is_task_project_owner(task_id));

-- ---------------------------------------------------------------- task_reports
CREATE POLICY "quantro_reports_select" ON public.task_reports
  FOR SELECT TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_admin()) OR employee_id = (SELECT auth.uid())));

CREATE POLICY "quantro_reports_insert" ON public.task_reports
  FOR INSERT TO authenticated
  WITH CHECK (employee_id = (SELECT auth.uid()) AND private.is_task_assignee(task_id));

CREATE POLICY "quantro_reports_update" ON public.task_reports
  FOR UPDATE TO authenticated
  USING (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR private.is_task_project_owner(task_id)
              OR employee_id = (SELECT auth.uid())))
  WITH CHECK (private.in_same_org(organization_id)
         AND ((SELECT private.is_root()) OR private.is_task_project_owner(task_id)
              OR employee_id = (SELECT auth.uid())));

CREATE POLICY "quantro_reports_delete" ON public.task_reports
  FOR DELETE TO authenticated
  USING ((SELECT private.is_root()) OR private.is_task_project_owner(task_id));

-- ---------------------------------------------------------------- storage : task-reports
-- Dossier de premier niveau = id de l'auteur du fichier.
CREATE POLICY "quantro_report_files_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'task-reports'
              AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "quantro_report_files_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'task-reports'
         AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
              OR ((SELECT private.is_admin())
                  AND private.is_same_org_folder_owner((storage.foldername(name))[1]))));

CREATE POLICY "quantro_report_files_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'task-reports'
         AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
              OR ((SELECT private.is_admin())
                  AND private.is_same_org_folder_owner((storage.foldername(name))[1]))));

-- ---------------------------------------------------------------- storage : org-assets
-- Dossier de premier niveau = id de l'organisation.
CREATE POLICY "quantro_org_assets_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'org-assets'
         AND ((SELECT private.is_root())
              OR (storage.foldername(name))[1] = private.current_org_id()::text));

CREATE POLICY "quantro_org_assets_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'org-assets'
              AND ((SELECT private.is_root())
                   OR ((SELECT private.is_admin())
                       AND (storage.foldername(name))[1] = private.current_org_id()::text)));

CREATE POLICY "quantro_org_assets_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'org-assets'
         AND ((SELECT private.is_root())
              OR ((SELECT private.is_admin())
                  AND (storage.foldername(name))[1] = private.current_org_id()::text)))
  WITH CHECK (bucket_id = 'org-assets'
         AND ((SELECT private.is_root())
              OR ((SELECT private.is_admin())
                  AND (storage.foldername(name))[1] = private.current_org_id()::text)));

CREATE POLICY "quantro_org_assets_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'org-assets'
         AND ((SELECT private.is_root())
              OR ((SELECT private.is_admin())
                  AND (storage.foldername(name))[1] = private.current_org_id()::text)));
