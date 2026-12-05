-- SPRINT 2: Probative Touch Signature (Loi 43-20 / Art. 334), SHA-256 Audit
-- Trail, Punctual Opt-In GPS (CNDP Loi 09-08), & Hybrid Wet-Stamp Archive

ALTER TABLE public.task_reports
  ADD COLUMN IF NOT EXISTS client_signer_name text,
  ADD COLUMN IF NOT EXISTS client_signer_role text,
  ADD COLUMN IF NOT EXISTS client_signer_email text,
  ADD COLUMN IF NOT EXISTS client_signature_path text,
  ADD COLUMN IF NOT EXISTS client_signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_consent_accepted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signed_latitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS signed_longitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS signed_accuracy_m numeric(8,1),
  ADD COLUMN IF NOT EXISTS integrity_sha256 text,
  ADD COLUMN IF NOT EXISTS sealed_at timestamptz,
  ADD COLUMN IF NOT EXISTS stamped_pv_path text,
  ADD COLUMN IF NOT EXISTS stamped_pv_name text,
  ADD COLUMN IF NOT EXISTS stamped_pv_uploaded_at timestamptz;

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

  -- Allow employee to attach wet-stamp scan or initial client signature without altering report content/review
  v_only_aux_update := (
    NEW.summary IS NOT DISTINCT FROM OLD.summary
    AND NEW.difficulties IS NOT DISTINCT FROM OLD.difficulties
    AND NEW.solutions IS NOT DISTINCT FROM OLD.solutions
    AND NEW.recommendations IS NOT DISTINCT FROM OLD.recommendations
    AND NEW.time_spent IS NOT DISTINCT FROM OLD.time_spent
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

ALTER POLICY "Owner or admins can read report files"
  ON storage.objects
  USING (
    bucket_id = 'task-reports'
    AND (
      (storage.foldername(name))[1] = ((SELECT auth.uid()))::text
      OR private.is_same_org_folder_owner((storage.foldername(name))[1])
    )
  );
