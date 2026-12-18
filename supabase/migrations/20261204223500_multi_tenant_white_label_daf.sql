-- SPRINT 1: Multi-Tenant Organizations + White-Label + Moroccan DAF Fields
-- Applied on Supabase project esghduvpiqcuyqmnpfwg

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  legal_name text,
  slug text UNIQUE,
  plan text NOT NULL DEFAULT 'pro' CHECK (plan IN ('starter', 'pro', 'enterprise')),
  max_users integer NOT NULL DEFAULT 25 CHECK (max_users >= 1),
  is_active boolean NOT NULL DEFAULT true,
  logo_path text,
  brand_color text NOT NULL DEFAULT '#C84B31',
  ice text,
  rc text,
  tax_id text,
  patente text,
  address text,
  phone text,
  contact_email text,
  footer_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Reconstitution (Lot 1) : la version initiale de ce fichier s'arrêtait à la
-- table organizations. Les instructions ci-dessous sont idempotentes et
-- décrivent le schéma multi-tenant attendu par l'application.
-- ---------------------------------------------------------------------

-- Champs contractuels DAF sur les projets
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS client_name text,
  ADD COLUMN IF NOT EXISTS client_ice text,
  ADD COLUMN IF NOT EXISTS po_number text;

-- Clé de tenant sur les 6 tables métier
ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE;
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE;
ALTER TABLE public.project_assignments
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE;
ALTER TABLE public.project_tasks
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE;
ALTER TABLE public.extension_requests
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE;
ALTER TABLE public.task_reports
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS app_users_organization_id_idx ON public.app_users (organization_id);
CREATE INDEX IF NOT EXISTS projects_organization_id_idx ON public.projects (organization_id);
CREATE INDEX IF NOT EXISTS project_assignments_organization_id_idx ON public.project_assignments (organization_id);
CREATE INDEX IF NOT EXISTS project_tasks_organization_id_idx ON public.project_tasks (organization_id);
CREATE INDEX IF NOT EXISTS extension_requests_organization_id_idx ON public.extension_requests (organization_id);
CREATE INDEX IF NOT EXISTS task_reports_organization_id_idx ON public.task_reports (organization_id);

-- Fonctions d'aide multi-tenant
CREATE OR REPLACE FUNCTION private.current_org_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT organization_id FROM public.app_users WHERE id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION private.in_same_org(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.is_root()
      OR (p_org_id IS NOT NULL AND p_org_id = private.current_org_id());
$$;

-- Le premier dossier d'un fichier du bucket task-reports est l'id de son auteur :
-- vrai si cet auteur appartient à la même PME que l'appelant (ou si l'appelant est root).
CREATE OR REPLACE FUNCTION private.is_same_org_folder_owner(p_folder text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.is_root() OR EXISTS (
    SELECT 1 FROM public.app_users u
    WHERE u.id::text = p_folder
      AND u.organization_id IS NOT NULL
      AND u.organization_id = private.current_org_id()
  );
$$;

REVOKE ALL ON FUNCTION private.current_org_id() FROM public;
REVOKE ALL ON FUNCTION private.in_same_org(uuid) FROM public;
REVOKE ALL ON FUNCTION private.is_same_org_folder_owner(text) FROM public;
GRANT EXECUTE ON FUNCTION private.current_org_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.in_same_org(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_same_org_folder_owner(text) TO authenticated;

-- Auto-affectation du tenant à l'insertion
CREATE OR REPLACE FUNCTION private.set_organization_id()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_org uuid;
BEGIN
  IF TG_TABLE_NAME = 'projects' THEN
    -- Le root choisit la PME cible ; les autres héritent toujours de la leur
    IF (SELECT auth.uid()) IS NOT NULL AND NOT private.is_root() THEN
      NEW.organization_id := private.current_org_id();
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME IN ('project_tasks', 'project_assignments') THEN
    SELECT organization_id INTO v_org FROM public.projects WHERE id = NEW.project_id;
  ELSIF TG_TABLE_NAME IN ('task_reports', 'extension_requests') THEN
    SELECT organization_id INTO v_org FROM public.project_tasks WHERE id = NEW.task_id;
  END IF;
  NEW.organization_id := v_org;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER projects_set_organization_id
  BEFORE INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION private.set_organization_id();
CREATE OR REPLACE TRIGGER project_tasks_set_organization_id
  BEFORE INSERT ON public.project_tasks
  FOR EACH ROW EXECUTE FUNCTION private.set_organization_id();
CREATE OR REPLACE TRIGGER project_assignments_set_organization_id
  BEFORE INSERT ON public.project_assignments
  FOR EACH ROW EXECUTE FUNCTION private.set_organization_id();
CREATE OR REPLACE TRIGGER task_reports_set_organization_id
  BEFORE INSERT ON public.task_reports
  FOR EACH ROW EXECUTE FUNCTION private.set_organization_id();
CREATE OR REPLACE TRIGGER extension_requests_set_organization_id
  BEFORE INSERT ON public.extension_requests
  FOR EACH ROW EXECUTE FUNCTION private.set_organization_id();

CREATE OR REPLACE TRIGGER organizations_set_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Bucket privé des logos de PME (dossier = id de l'organisation)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('org-assets', 'org-assets', false, 4194304)
ON CONFLICT (id) DO UPDATE SET public = false;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.organizations TO authenticated;
REVOKE ALL ON public.organizations FROM anon;
