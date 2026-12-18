-- =====================================================================
-- Lot 3 : intégrité de la preuve légale
--  1. Scellement SHA-256 calculé par la base (schéma quantro-pv-v3), plus
--     jamais écrit par le navigateur.
--  2. Machine à états : un PV signé ou validé est figé pour TOUT le monde,
--     chef de projet et root compris. Restent possibles, une seule fois :
--     l'archivage du PV cacheté et la levée de réserves.
--  3. Empreinte du contenu des fichiers (photos, signature, scans) incluse
--     dans le scellement ; aucun fichier d'un PV scellé ne peut être supprimé.
--  4. Heure réelle de signature conservée pour les PV saisis hors ligne.
--  5. Journal d'audit en ajout seul.
-- Les PV déjà scellés gardent leur empreinte quantro-pv-v2 (vérifiable côté client).
-- =====================================================================

ALTER TABLE public.task_reports
  ADD COLUMN IF NOT EXISTS integrity_schema text,
  ADD COLUMN IF NOT EXISTS client_signature_sha256 text,
  ADD COLUMN IF NOT EXISTS signature_captured_offline boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stamped_pv_sha256 text,
  ADD COLUMN IF NOT EXISTS reserve_lift_attachment_sha256 text;

UPDATE public.task_reports
SET integrity_schema = 'quantro-pv-v2'
WHERE integrity_sha256 IS NOT NULL AND integrity_schema IS NULL;

-- ---------------------------------------------------------------------
-- 1. Empreinte canonique calculée en base
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.utc_iso(p_ts timestamptz)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE WHEN p_ts IS NULL THEN NULL
         ELSE to_char(p_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END;
$$;

CREATE OR REPLACE FUNCTION private.compute_report_hash(r public.task_reports)
RETURNS text
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object(
    'schema', 'quantro-pv-v3',
    'id', r.id,
    'reference_code', r.reference_code,
    'organization_id', r.organization_id,
    'task_id', r.task_id,
    'employee_id', r.employee_id,
    'created_at', private.utc_iso(r.created_at),
    'summary', r.summary,
    'difficulties', r.difficulties,
    'solutions', r.solutions,
    'recommendations', r.recommendations,
    'time_spent', r.time_spent,
    'arrival_time', r.arrival_time,
    'departure_time', r.departure_time,
    'technical_readings', r.technical_readings,
    'quality_rating', r.quality_rating,
    'delivery_status', r.delivery_status,
    'location', r.location,
    'checklist', r.checklist,
    'attachments', r.attachments,
    'review_status', r.review_status,
    'reviewed_by', r.reviewed_by,
    'reviewed_at', private.utc_iso(r.reviewed_at),
    'client_signer_name', r.client_signer_name,
    'client_signer_role', r.client_signer_role,
    'client_signer_email', r.client_signer_email,
    'client_signature_path', r.client_signature_path,
    'client_signature_sha256', r.client_signature_sha256,
    'client_signed_at', private.utc_iso(r.client_signed_at),
    'client_consent_accepted', r.client_consent_accepted,
    'signature_captured_offline', r.signature_captured_offline,
    'signed_latitude', r.signed_latitude,
    'signed_longitude', r.signed_longitude,
    'signed_accuracy_m', r.signed_accuracy_m,
    'sealed_at', private.utc_iso(r.sealed_at)
  )::text, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION private.report_is_sealed(r public.task_reports)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT r.client_signature_path IS NOT NULL OR r.review_status = 'valide';
$$;

-- Scelle (ou re-scelle) le PV : seule la base écrit integrity_sha256 / sealed_at.
CREATE OR REPLACE FUNCTION private.seal_task_report()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF private.report_is_sealed(NEW) THEN
    IF TG_OP = 'UPDATE' AND private.report_is_sealed(OLD) AND OLD.sealed_at IS NOT NULL
       AND OLD.integrity_schema = 'quantro-pv-v2'
       AND NOT (NEW.review_status IS DISTINCT FROM OLD.review_status) THEN
      -- PV historique v2 : on ne touche pas à son empreinte d'origine
      NEW.integrity_sha256 := OLD.integrity_sha256;
      NEW.integrity_schema := OLD.integrity_schema;
      NEW.sealed_at := OLD.sealed_at;
      RETURN NEW;
    END IF;
    NEW.sealed_at := CASE WHEN TG_OP = 'UPDATE' THEN coalesce(OLD.sealed_at, now()) ELSE now() END;
    NEW.integrity_schema := 'quantro-pv-v3';
    NEW.integrity_sha256 := private.compute_report_hash(NEW);
  ELSE
    NEW.sealed_at := NULL;
    NEW.integrity_sha256 := NULL;
    NEW.integrity_schema := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- Nom choisi pour s'exécuter après tous les autres triggers BEFORE (ordre alphabétique) :
-- organisation, référence et garde-fous sont déjà appliqués quand l'empreinte est calculée.
DROP TRIGGER IF EXISTS task_reports_zz_seal ON public.task_reports;
CREATE TRIGGER task_reports_zz_seal
  BEFORE INSERT OR UPDATE ON public.task_reports
  FOR EACH ROW EXECUTE FUNCTION private.seal_task_report();

-- ---------------------------------------------------------------------
-- 2. Machine à états d'immuabilité
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.guard_task_report_update()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_manager boolean;
  v_sealed boolean := private.report_is_sealed(OLD);
  v_core_changed boolean;
BEGIN
  -- Opérations système (service_role, migrations) : pas de contrôle applicatif
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  v_is_manager := private.is_root() OR private.is_task_project_owner(NEW.task_id);

  -- Champs d'identité jamais modifiables
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.task_id IS DISTINCT FROM OLD.task_id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.reference_code IS DISTINCT FROM OLD.reference_code
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'L''identité d''un PV (tâche, auteur, référence, date) ne peut pas être modifiée'
      USING ERRCODE = '42501';
  END IF;

  v_core_changed := (
    NEW.summary IS DISTINCT FROM OLD.summary
    OR NEW.difficulties IS DISTINCT FROM OLD.difficulties
    OR NEW.solutions IS DISTINCT FROM OLD.solutions
    OR NEW.recommendations IS DISTINCT FROM OLD.recommendations
    OR NEW.time_spent IS DISTINCT FROM OLD.time_spent
    OR NEW.arrival_time IS DISTINCT FROM OLD.arrival_time
    OR NEW.departure_time IS DISTINCT FROM OLD.departure_time
    OR NEW.technical_readings IS DISTINCT FROM OLD.technical_readings
    OR NEW.quality_rating IS DISTINCT FROM OLD.quality_rating
    OR NEW.delivery_status IS DISTINCT FROM OLD.delivery_status
    OR NEW.checklist IS DISTINCT FROM OLD.checklist
    OR NEW.attachments IS DISTINCT FROM OLD.attachments
    OR NEW.location IS DISTINCT FROM OLD.location
    OR NEW.generated_report IS DISTINCT FROM OLD.generated_report
  );

  IF v_sealed THEN
    -- Contenu, signature et visa figés pour tous
    IF v_core_changed THEN
      RAISE EXCEPTION 'Ce PV est scellé (signé ou validé) : son contenu ne peut plus être modifié. Créez un nouveau PV ou un avenant.'
        USING ERRCODE = '42501';
    END IF;
    -- Un PV validé mais pas encore signé peut recevoir la signature du client, une seule fois
    IF OLD.client_signature_path IS NOT NULL AND (
       NEW.client_signer_name IS DISTINCT FROM OLD.client_signer_name
       OR NEW.client_signer_role IS DISTINCT FROM OLD.client_signer_role
       OR NEW.client_signer_email IS DISTINCT FROM OLD.client_signer_email
       OR NEW.client_signature_path IS DISTINCT FROM OLD.client_signature_path
       OR NEW.client_signature_sha256 IS DISTINCT FROM OLD.client_signature_sha256
       OR NEW.client_signed_at IS DISTINCT FROM OLD.client_signed_at
       OR NEW.client_consent_accepted IS DISTINCT FROM OLD.client_consent_accepted
       OR NEW.signature_captured_offline IS DISTINCT FROM OLD.signature_captured_offline
       OR NEW.signed_latitude IS DISTINCT FROM OLD.signed_latitude
       OR NEW.signed_longitude IS DISTINCT FROM OLD.signed_longitude
       OR NEW.signed_accuracy_m IS DISTINCT FROM OLD.signed_accuracy_m) THEN
      RAISE EXCEPTION 'La signature client de ce PV est déjà scellée et ne peut pas être modifiée'
        USING ERRCODE = '42501';
    END IF;

    -- Un PV validé ne peut plus changer de visa
    IF OLD.review_status = 'valide'
       AND (NEW.review_status IS DISTINCT FROM OLD.review_status
            OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
            OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
            OR NEW.reviewer_comment IS DISTINCT FROM OLD.reviewer_comment) THEN
      RAISE EXCEPTION 'Un PV validé ne peut plus changer de visa'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Brouillon : seul l'auteur ou le responsable modifie le contenu
    IF v_core_changed AND NOT v_is_manager AND OLD.employee_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Seul l''auteur ou le responsable du projet peut modifier ce PV'
        USING ERRCODE = '42501';
    END IF;
    -- La signature client se pose une seule fois
    IF OLD.client_signature_path IS NOT NULL
       AND NEW.client_signature_path IS DISTINCT FROM OLD.client_signature_path THEN
      RAISE EXCEPTION 'Une signature client déjà enregistrée ne peut pas être remplacée'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Signature datée dans le futur refusée (tolérance d'horloge : 5 minutes)
  IF NEW.client_signed_at IS DISTINCT FROM OLD.client_signed_at
     AND NEW.client_signed_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Date de signature invalide' USING ERRCODE = '22007';
  END IF;

  -- Visa : réservé au responsable du projet ou au root
  IF NOT v_is_manager AND (
       NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.reviewer_comment IS DISTINCT FROM OLD.reviewer_comment
       OR (NEW.review_status IS DISTINCT FROM OLD.review_status AND NEW.review_status <> 'en_attente')) THEN
    RAISE EXCEPTION 'Seul le responsable du projet ou un super-administrateur peut valider ou commenter ce rapport'
      USING ERRCODE = '42501';
  END IF;

  -- Cachet humide : archivé une seule fois
  IF OLD.stamped_pv_path IS NOT NULL AND (
       NEW.stamped_pv_path IS DISTINCT FROM OLD.stamped_pv_path
       OR NEW.stamped_pv_name IS DISTINCT FROM OLD.stamped_pv_name
       OR NEW.stamped_pv_sha256 IS DISTINCT FROM OLD.stamped_pv_sha256
       OR NEW.stamped_pv_uploaded_at IS DISTINCT FROM OLD.stamped_pv_uploaded_at) THEN
    RAISE EXCEPTION 'Le PV cacheté est déjà archivé' USING ERRCODE = '42501';
  END IF;
  IF NEW.stamped_pv_path IS DISTINCT FROM OLD.stamped_pv_path THEN
    NEW.stamped_pv_uploaded_at := now();
  END IF;

  -- Levée de réserves : une seule fois, uniquement sur un PV « avec réserves »
  IF NEW.reserve_lifted_at IS DISTINCT FROM OLD.reserve_lifted_at
     OR NEW.reserve_lifted_by IS DISTINCT FROM OLD.reserve_lifted_by
     OR NEW.reserve_lift_note IS DISTINCT FROM OLD.reserve_lift_note
     OR NEW.reserve_lift_attachment_path IS DISTINCT FROM OLD.reserve_lift_attachment_path
     OR NEW.reserve_lift_attachment_sha256 IS DISTINCT FROM OLD.reserve_lift_attachment_sha256 THEN
    IF OLD.reserve_lifted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Les réserves de ce PV sont déjà levées' USING ERRCODE = '42501';
    END IF;
    IF OLD.delivery_status <> 'avec_reserves' THEN
      RAISE EXCEPTION 'Ce PV ne comporte pas de réserves' USING ERRCODE = '42501';
    END IF;
    NEW.reserve_lifted_at := now();
    NEW.reserve_lifted_by := v_uid;
  END IF;

  -- Retour en attente automatique quand l'auteur corrige après une demande de révision
  IF OLD.review_status = 'revision_demandee' AND v_core_changed AND NOT v_is_manager THEN
    NEW.review_status := 'en_attente';
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 3. Fichiers d'un PV scellé : suppression interdite
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_sealed_report_file(p_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.task_reports r
    WHERE (r.client_signature_path = p_name
           OR r.stamped_pv_path = p_name
           OR r.reserve_lift_attachment_path = p_name
           OR r.attachments @> jsonb_build_array(jsonb_build_object('path', p_name)))
      AND (private.report_is_sealed(r) OR r.stamped_pv_path = p_name
           OR r.reserve_lift_attachment_path = p_name)
  );
$$;
REVOKE ALL ON FUNCTION private.is_sealed_report_file(text) FROM public;
GRANT EXECUTE ON FUNCTION private.is_sealed_report_file(text) TO authenticated;

ALTER POLICY "quantro_report_files_delete" ON storage.objects
  USING (bucket_id = 'task-reports'
         AND NOT private.is_sealed_report_file(name)
         AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
              OR ((SELECT private.is_admin())
                  AND private.is_same_org_folder_owner((storage.foldername(name))[1]))));

-- ---------------------------------------------------------------------
-- 5. Journal d'audit (ajout seul)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.task_report_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES public.task_reports (id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL,
  integrity_sha256 text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_report_events_report_idx ON public.task_report_events (report_id);
CREATE INDEX IF NOT EXISTS task_report_events_org_idx ON public.task_report_events (organization_id);

ALTER TABLE public.task_report_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.task_report_events FROM anon, authenticated;
GRANT SELECT ON public.task_report_events TO authenticated;

DROP POLICY IF EXISTS "quantro_report_events_select" ON public.task_report_events;
CREATE POLICY "quantro_report_events_select" ON public.task_report_events
  FOR SELECT TO authenticated
  USING (private.in_same_org(organization_id) AND (SELECT private.is_admin()));

CREATE OR REPLACE FUNCTION private.log_task_report_event()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'created';
  ELSIF NEW.reserve_lifted_at IS DISTINCT FROM OLD.reserve_lifted_at THEN
    v_action := 'reserves_lifted';
  ELSIF NEW.stamped_pv_path IS DISTINCT FROM OLD.stamped_pv_path THEN
    v_action := 'wet_stamp_archived';
  ELSIF NEW.client_signature_path IS DISTINCT FROM OLD.client_signature_path THEN
    v_action := 'client_signed';
  ELSIF NEW.review_status IS DISTINCT FROM OLD.review_status THEN
    v_action := 'review_' || NEW.review_status;
  ELSE
    v_action := 'updated';
  END IF;

  INSERT INTO public.task_report_events (report_id, organization_id, actor_id, action, integrity_sha256, details)
  VALUES (NEW.id, NEW.organization_id, (SELECT auth.uid()), v_action, NEW.integrity_sha256,
          jsonb_build_object('review_status', NEW.review_status, 'sealed_at', private.utc_iso(NEW.sealed_at)));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS task_reports_log_event ON public.task_reports;
CREATE TRIGGER task_reports_log_event
  AFTER INSERT OR UPDATE ON public.task_reports
  FOR EACH ROW EXECUTE FUNCTION private.log_task_report_event();

-- ---------------------------------------------------------------------
-- Vérification d'intégrité à la demande (direction de la PME ou root)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_report_integrity(p_report_id uuid)
RETURNS TABLE (integrity_schema text, stored_sha256 text, recomputed_sha256 text, is_intact boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r public.task_reports;
BEGIN
  SELECT * INTO r FROM public.task_reports WHERE id = p_report_id;
  IF r.id IS NULL OR NOT (private.in_same_org(r.organization_id) AND private.is_admin()) THEN
    RAISE EXCEPTION 'PV introuvable' USING ERRCODE = '42501';
  END IF;
  IF r.integrity_schema IS DISTINCT FROM 'quantro-pv-v3' THEN
    RETURN QUERY SELECT r.integrity_schema, r.integrity_sha256, NULL::text, NULL::boolean;
    RETURN;
  END IF;
  RETURN QUERY SELECT r.integrity_schema, r.integrity_sha256, private.compute_report_hash(r),
                      r.integrity_sha256 = private.compute_report_hash(r);
END;
$$;
REVOKE ALL ON FUNCTION public.verify_report_integrity(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.verify_report_integrity(uuid) TO authenticated;

-- Les nouveaux champs de preuve ne peuvent pas être fournis faussement à la création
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
  NEW.reserve_lift_attachment_sha256 := NULL;
  NEW.stamped_pv_path := NULL;
  NEW.stamped_pv_name := NULL;
  NEW.stamped_pv_sha256 := NULL;
  NEW.stamped_pv_uploaded_at := NULL;
  NEW.created_at := now();
  IF NEW.client_signed_at IS NOT NULL AND NEW.client_signed_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Date de signature invalide' USING ERRCODE = '22007';
  END IF;
  RETURN NEW;
END;
$$;
