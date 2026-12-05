-- SPRINT 3: Sector Packs (IT/Fluke, Solar Loi 82-21, HVAC GTI/GTR),
-- Technical Readings / S/N Table, Arrival/Departure Times & Reserve Lifting Workflow

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS sector_pack text;

ALTER TABLE public.task_reports
  ADD COLUMN IF NOT EXISTS arrival_time text,
  ADD COLUMN IF NOT EXISTS departure_time text,
  ADD COLUMN IF NOT EXISTS technical_readings jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS reserve_lifted_at timestamptz,
  ADD COLUMN IF NOT EXISTS reserve_lifted_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reserve_lift_note text,
  ADD COLUMN IF NOT EXISTS reserve_lift_attachment_path text,
  ADD COLUMN IF NOT EXISTS reserve_lift_attachment_name text;

CREATE INDEX IF NOT EXISTS idx_task_reports_reserve_lifted_by
  ON public.task_reports (reserve_lifted_by);

CREATE OR REPLACE FUNCTION private.guard_task_report_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_only_aux_update boolean;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.is_root()
     OR private.is_task_project_owner(NEW.task_id) THEN
    RETURN NEW;
  END IF;

  -- Allow employee to attach wet-stamp scan, initial client signature, or reserve lifting proof
  -- without altering sealed core report content, readings, or review status
  v_only_aux_update := (
    NEW.summary IS NOT DISTINCT FROM OLD.summary
    AND NEW.difficulties IS NOT DISTINCT FROM OLD.difficulties
    AND NEW.solutions IS NOT DISTINCT FROM OLD.solutions
    AND NEW.recommendations IS NOT DISTINCT FROM OLD.recommendations
    AND NEW.time_spent IS NOT DISTINCT FROM OLD.time_spent
    AND NEW.arrival_time IS NOT DISTINCT FROM OLD.arrival_time
    AND NEW.departure_time IS NOT DISTINCT FROM OLD.departure_time
    AND NEW.technical_readings IS NOT DISTINCT FROM OLD.technical_readings
    AND NEW.quality_rating IS NOT DISTINCT FROM OLD.quality_rating
    AND NEW.delivery_status IS NOT DISTINCT FROM OLD.delivery_status
    AND NEW.checklist IS NOT DISTINCT FROM OLD.checklist
    AND NEW.attachments IS NOT DISTINCT FROM OLD.attachments
    AND NEW.review_status IS NOT DISTINCT FROM OLD.review_status
    AND NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by
    AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at
    AND NEW.reviewer_comment IS NOT DISTINCT FROM OLD.reviewer_comment
  );

  IF OLD.review_status = 'valide' AND NOT v_only_aux_update THEN
    RAISE EXCEPTION 'Un rapport validé est scellé et son contenu ne peut plus être modifié'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.client_signature_path IS NOT NULL
     AND NEW.client_signature_path IS DISTINCT FROM OLD.client_signature_path THEN
    RAISE EXCEPTION 'Une signature client déjà enregistrée ne peut pas être remplacée par un collaborateur'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.reviewer_comment IS DISTINCT FROM OLD.reviewer_comment
     OR (NEW.review_status IS DISTINCT FROM OLD.review_status AND NEW.review_status <> 'en_attente') THEN
    RAISE EXCEPTION 'Seul le responsable du projet ou un super-administrateur peut valider ou commenter ce rapport'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.review_status = 'revision_demandee' AND NOT v_only_aux_update THEN
    NEW.review_status := 'en_attente';
  END IF;

  RETURN NEW;
END;
$function$;
