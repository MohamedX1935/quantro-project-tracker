-- =====================================================================
-- Lot 7 : validation des entrées côté serveur et limitation de débit
-- Les contraintes sont posées NOT VALID : elles s'appliquent à toute nouvelle
-- écriture sans bloquer d'éventuelles données historiques non conformes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Fichiers : types et tailles autorisés par bucket
-- ---------------------------------------------------------------------
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'],
    file_size_limit = 20971520
WHERE id = 'task-reports';

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'],
    file_size_limit = 4194304
WHERE id = 'org-assets';

-- ---------------------------------------------------------------------
-- ICE : espaces, points et tirets retirés, puis 15 chiffres exigés
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.normalize_ice_fields()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'organizations' THEN
    NEW.ice := nullif(regexp_replace(coalesce(NEW.ice, ''), '[\s.-]', '', 'g'), '');
  ELSIF TG_TABLE_NAME = 'projects' THEN
    NEW.client_ice := nullif(regexp_replace(coalesce(NEW.client_ice, ''), '[\s.-]', '', 'g'), '');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER organizations_normalize_ice
  BEFORE INSERT OR UPDATE OF ice ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.normalize_ice_fields();
CREATE OR REPLACE TRIGGER projects_normalize_ice
  BEFORE INSERT OR UPDATE OF client_ice ON public.projects
  FOR EACH ROW EXECUTE FUNCTION private.normalize_ice_fields();

DO $$
BEGIN
  -- organizations
  ALTER TABLE public.organizations
    ADD CONSTRAINT organizations_ice_format CHECK (ice IS NULL OR ice ~ '^[0-9]{15}$') NOT VALID,
    ADD CONSTRAINT organizations_text_lengths CHECK (
      char_length(name) BETWEEN 1 AND 200
      AND coalesce(char_length(legal_name), 0) <= 300
      AND coalesce(char_length(rc), 0) <= 50
      AND coalesce(char_length(tax_id), 0) <= 50
      AND coalesce(char_length(patente), 0) <= 50
      AND coalesce(char_length(address), 0) <= 500
      AND coalesce(char_length(phone), 0) <= 50
      AND coalesce(char_length(contact_email), 0) <= 254
      AND coalesce(char_length(footer_note), 0) <= 500
    ) NOT VALID,
    ADD CONSTRAINT organizations_brand_color_format CHECK (brand_color ~ '^#[0-9A-Fa-f]{6}$') NOT VALID;

  -- projects
  ALTER TABLE public.projects
    ADD CONSTRAINT projects_client_ice_format CHECK (client_ice IS NULL OR client_ice ~ '^[0-9]{15}$') NOT VALID,
    ADD CONSTRAINT projects_text_lengths CHECK (
      char_length(name) BETWEEN 1 AND 200
      AND char_length(description) <= 5000
      AND coalesce(char_length(location), 0) <= 500
      AND coalesce(char_length(client_name), 0) <= 300
      AND coalesce(char_length(po_number), 0) <= 100
    ) NOT VALID;

  -- project_tasks
  ALTER TABLE public.project_tasks
    ADD CONSTRAINT project_tasks_text_lengths CHECK (
      char_length(title) BETWEEN 1 AND 300
      AND coalesce(char_length(description), 0) <= 5000
    ) NOT VALID;

  -- extension_requests
  ALTER TABLE public.extension_requests
    ADD CONSTRAINT extension_requests_text_lengths CHECK (
      char_length(reason) BETWEEN 1 AND 2000
      AND coalesce(char_length(requested_extension), 0) <= 100
      AND coalesce(char_length(admin_response), 0) <= 2000
    ) NOT VALID;

  -- task_reports
  ALTER TABLE public.task_reports
    ADD CONSTRAINT task_reports_text_lengths CHECK (
      char_length(summary) BETWEEN 1 AND 10000
      AND coalesce(char_length(difficulties), 0) <= 10000
      AND coalesce(char_length(solutions), 0) <= 10000
      AND coalesce(char_length(recommendations), 0) <= 10000
      AND coalesce(char_length(location), 0) <= 500
      AND coalesce(char_length(reviewer_comment), 0) <= 2000
      AND coalesce(char_length(reserve_lift_note), 0) <= 2000
      AND coalesce(char_length(client_signer_name), 0) <= 200
      AND coalesce(char_length(client_signer_role), 0) <= 200
      AND coalesce(char_length(client_signer_email), 0) <= 254
      AND coalesce(char_length(generated_report), 0) <= 5000
    ) NOT VALID,
    ADD CONSTRAINT task_reports_signer_email_format CHECK (
      client_signer_email IS NULL OR client_signer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    ) NOT VALID,
    ADD CONSTRAINT task_reports_time_format CHECK (
      (arrival_time IS NULL OR arrival_time ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$')
      AND (departure_time IS NULL OR departure_time ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$')
    ) NOT VALID,
    ADD CONSTRAINT task_reports_time_spent_range CHECK (
      time_spent IS NULL OR (time_spent >= 0 AND time_spent <= 1000)
    ) NOT VALID,
    ADD CONSTRAINT task_reports_json_shapes CHECK (
      jsonb_typeof(checklist) = 'array' AND jsonb_array_length(checklist) <= 100
      AND jsonb_typeof(technical_readings) = 'array' AND jsonb_array_length(technical_readings) <= 300
      AND (attachments IS NULL OR (jsonb_typeof(attachments) = 'array' AND jsonb_array_length(attachments) <= 60))
    ) NOT VALID,
    ADD CONSTRAINT task_reports_sha256_format CHECK (
      (client_signature_sha256 IS NULL OR client_signature_sha256 ~ '^[0-9a-f]{64}$')
      AND (stamped_pv_sha256 IS NULL OR stamped_pv_sha256 ~ '^[0-9a-f]{64}$')
      AND (reserve_lift_attachment_sha256 IS NULL OR reserve_lift_attachment_sha256 ~ '^[0-9a-f]{64}$')
    ) NOT VALID,
    ADD CONSTRAINT task_reports_gps_range CHECK (
      (signed_latitude IS NULL OR signed_latitude BETWEEN -90 AND 90)
      AND (signed_longitude IS NULL OR signed_longitude BETWEEN -180 AND 180)
    ) NOT VALID;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

-- ---------------------------------------------------------------------
-- Limitation de débit partagée (stockée en base : cohérente entre instances)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.rate_limits (
  bucket_key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_key, window_start)
);

-- Renvoie true si l'action est autorisée, false si la limite est atteinte.
CREATE OR REPLACE FUNCTION private.consume_rate_limit(p_key text, p_max integer, p_window_seconds integer)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_window timestamptz := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
BEGIN
  INSERT INTO private.rate_limits AS rl (bucket_key, window_start, hits)
  VALUES (p_key, v_window, 1)
  ON CONFLICT (bucket_key, window_start) DO UPDATE SET hits = rl.hits + 1
  RETURNING hits INTO v_hits;

  -- Nettoyage opportuniste des fenêtres expirées
  IF random() < 0.01 THEN
    DELETE FROM private.rate_limits WHERE window_start < now() - interval '1 day';
  END IF;

  RETURN v_hits <= p_max;
END;
$$;
REVOKE ALL ON FUNCTION private.consume_rate_limit(text, integer, integer) FROM public;

-- Point d'entrée pour les edge functions (service_role uniquement)
CREATE OR REPLACE FUNCTION public.consume_rate_limit(p_key text, p_max integer, p_window_seconds integer)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.consume_rate_limit(p_key, p_max, p_window_seconds);
$$;
REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

-- Écritures coûteuses depuis l'application : plafonds par utilisateur
CREATE OR REPLACE FUNCTION private.enforce_write_rate_limit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL OR private.is_root() THEN
    RETURN NEW;
  END IF;
  -- 120 créations par heure et par utilisateur et par table : large pour un usage terrain,
  -- bloquant pour un script qui inonderait la base.
  IF NOT private.consume_rate_limit(TG_TABLE_NAME || ':' || v_uid::text, 120, 3600) THEN
    RAISE EXCEPTION 'Trop de créations en peu de temps. Réessayez dans quelques minutes.'
      USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER task_reports_rate_limit
  BEFORE INSERT ON public.task_reports
  FOR EACH ROW EXECUTE FUNCTION private.enforce_write_rate_limit();
CREATE OR REPLACE TRIGGER extension_requests_rate_limit
  BEFORE INSERT ON public.extension_requests
  FOR EACH ROW EXECUTE FUNCTION private.enforce_write_rate_limit();
CREATE OR REPLACE TRIGGER projects_rate_limit
  BEFORE INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION private.enforce_write_rate_limit();
CREATE OR REPLACE TRIGGER project_tasks_rate_limit
  BEFORE INSERT ON public.project_tasks
  FOR EACH ROW EXECUTE FUNCTION private.enforce_write_rate_limit();
