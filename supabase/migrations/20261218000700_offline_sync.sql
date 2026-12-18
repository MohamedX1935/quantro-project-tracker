-- Lot 9 : hors ligne complet (PowerSync auto-hébergé).
--
-- PowerSync lit la base par réplication logique : les politiques RLS ne
-- s'appliquent PAS aux données qu'il envoie. Les droits de lecture hors ligne
-- sont donc calculés ici, côté base, dans public.sync_grants, et les règles de
-- synchronisation (powersync/sync-rules.yaml) ne font que suivre cette table.
--
-- Règles (identiques ou plus strictes que la RLS en ligne) :
--   * rien n'est synchronisé si l'entreprise est suspendue ou si l'option
--     hors ligne (organizations.offline_enabled, réservée au root) est coupée ;
--   * le root n'est jamais synchronisé (console multi-entreprises, en ligne) ;
--   * admin       -> scope 'org_admin'  : toutes les données de son entreprise
--                    (sauf les demandes de prolongation, restées en ligne) ;
--   * collaborateur -> scope 'employee' : ses tâches, ses PV, ses demandes,
--                    ses affectations ; scope 'project' : les projets où il
--                    est affecté ;
--   * tout membre -> scope 'org_member' : la fiche de son entreprise et
--                    l'annuaire de ses collègues (déjà visible en ligne).
-- Quand un droit disparaît, PowerSync retire les données de l'appareil à la
-- synchronisation suivante.

-- 1. Option d'abonnement ----------------------------------------------------
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS offline_enabled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION private.guard_organization_offline_flag()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_root() THEN
    RETURN NEW;
  END IF;
  IF NEW.offline_enabled IS DISTINCT FROM OLD.offline_enabled THEN
    RAISE EXCEPTION 'Seul le super-administrateur peut activer le mode hors ligne'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER organizations_guard_offline_flag
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.guard_organization_offline_flag();

-- 2. Table des droits de synchronisation -------------------------------------
CREATE TABLE IF NOT EXISTS public.sync_grants (
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('org_admin', 'org_member', 'employee', 'project')),
  scope_id uuid NOT NULL,
  PRIMARY KEY (user_id, scope, scope_id)
);

ALTER TABLE public.sync_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_grants FROM anon, authenticated;
GRANT SELECT ON public.sync_grants TO authenticated;

CREATE POLICY quantro_sync_grants_select_own ON public.sync_grants
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Recalcule tous les droits d'un utilisateur.
CREATE OR REPLACE FUNCTION private.refresh_sync_grants(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_org uuid;
  v_enabled boolean;
BEGIN
  DELETE FROM public.sync_grants WHERE user_id = p_user_id;

  SELECT u.role, u.organization_id, (o.is_active AND o.offline_enabled)
    INTO v_role, v_org, v_enabled
  FROM public.app_users u
  JOIN public.organizations o ON o.id = u.organization_id
  WHERE u.id = p_user_id;

  IF NOT FOUND OR NOT coalesce(v_enabled, false) OR v_role NOT IN ('admin', 'employee') THEN
    RETURN;
  END IF;

  INSERT INTO public.sync_grants (user_id, scope, scope_id)
  VALUES (p_user_id, 'org_member', v_org);

  IF v_role = 'admin' THEN
    INSERT INTO public.sync_grants (user_id, scope, scope_id)
    VALUES (p_user_id, 'org_admin', v_org);
  ELSE
    INSERT INTO public.sync_grants (user_id, scope, scope_id)
    VALUES (p_user_id, 'employee', p_user_id);

    INSERT INTO public.sync_grants (user_id, scope, scope_id)
    SELECT DISTINCT p_user_id, 'project', a.project_id
    FROM public.project_assignments a
    JOIN public.projects p ON p.id = a.project_id
    WHERE a.employee_id = p_user_id AND p.organization_id = v_org;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.refresh_sync_grants(uuid) FROM public;

-- 3. Mise à jour automatique -------------------------------------------------
CREATE OR REPLACE FUNCTION private.sync_grants_on_app_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD; -- ON DELETE CASCADE supprime les droits
  END IF;
  PERFORM private.refresh_sync_grants(NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER app_users_sync_grants
  AFTER INSERT OR UPDATE OF role, organization_id ON public.app_users
  FOR EACH ROW EXECUTE FUNCTION private.sync_grants_on_app_user();

CREATE OR REPLACE FUNCTION private.sync_grants_on_organization()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.app_users WHERE organization_id = NEW.id LOOP
    PERFORM private.refresh_sync_grants(r.id);
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER organizations_sync_grants
  AFTER UPDATE OF is_active, offline_enabled ON public.organizations
  FOR EACH ROW
  WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active
        OR OLD.offline_enabled IS DISTINCT FROM NEW.offline_enabled)
  EXECUTE FUNCTION private.sync_grants_on_organization();

CREATE OR REPLACE FUNCTION private.sync_grants_on_assignment()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM private.refresh_sync_grants(OLD.employee_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM private.refresh_sync_grants(NEW.employee_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER project_assignments_sync_grants
  AFTER INSERT OR UPDATE OF employee_id, project_id OR DELETE ON public.project_assignments
  FOR EACH ROW EXECUTE FUNCTION private.sync_grants_on_assignment();

-- 4. Initialisation pour les comptes existants --------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.app_users LOOP
    PERFORM private.refresh_sync_grants(r.id);
  END LOOP;
END;
$$;

-- 5. Publication pour la réplication logique PowerSync ----------------------
-- Créée seulement si elle n'existe pas (Supabase ne la crée pas par défaut).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'powersync') THEN
    CREATE PUBLICATION powersync FOR TABLE
      public.organizations, public.app_users, public.projects,
      public.project_assignments, public.project_tasks,
      public.extension_requests, public.task_reports, public.sync_grants;
  END IF;
END;
$$;
