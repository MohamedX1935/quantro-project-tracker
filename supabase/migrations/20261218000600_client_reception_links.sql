-- Lot 4 : lien de réception client.
-- Le chef de projet envoie au client un lien à usage unique pour :
--   * accuser réception d'un PV validé (version figée identifiée par son empreinte SHA-256),
--   * confirmer (ou refuser) la levée des réserves.
-- Sécurité :
--   * seul le hash SHA-256 du jeton est stocké ; le jeton n'est montré qu'une fois à sa création ;
--   * aucun droit anon sur les tables : accès public uniquement via get_reception / submit_reception ;
--   * usage unique, expiration, révocation, limitation de débit, trace UTC + navigateur ;
--   * un technicien ne voit jamais les liens (RLS réservée au chef de projet et au Super-Admin).

-- ---------------------------------------------------------------- réglage PME
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS reception_mode text NOT NULL DEFAULT 'souple'
    CHECK (reception_mode IN ('souple', 'strict'));
COMMENT ON COLUMN public.organizations.reception_mode IS
  'souple : comportement historique (réserves levées par le chef de projet). strict : réserves considérées levées seulement après visa du client.';

-- ---------------------------------------------------------------- jetons
CREATE TABLE IF NOT EXISTS public.reception_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.task_reports (id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('pv', 'levee_reserves')),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  recipient_email text CHECK (recipient_email IS NULL OR recipient_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_by uuid REFERENCES public.app_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '30 days')
);
CREATE INDEX IF NOT EXISTS reception_tokens_report_idx ON public.reception_tokens (report_id);

-- ---------------------------------------------------------------- réponses du client
CREATE TABLE IF NOT EXISTS public.client_receptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid NOT NULL UNIQUE REFERENCES public.reception_tokens (id) ON DELETE CASCADE,
  report_id uuid NOT NULL REFERENCES public.task_reports (id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('pv', 'levee_reserves')),
  decision text NOT NULL CHECK (decision IN ('accepte', 'accepte_avec_reserves', 'refuse', 'reserves_levees', 'reserves_maintenues')),
  signer_name text NOT NULL CHECK (char_length(btrim(signer_name)) BETWEEN 2 AND 120),
  signer_role text CHECK (signer_role IS NULL OR char_length(signer_role) <= 120),
  signer_email text CHECK (signer_email IS NULL OR signer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 2000),
  -- Version exacte du PV présentée au client au moment de sa réponse
  report_integrity_sha256 text,
  received_at timestamptz NOT NULL DEFAULT now(),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 400),
  ip_address text CHECK (ip_address IS NULL OR char_length(ip_address) <= 100),
  CHECK (
    (purpose = 'pv' AND decision IN ('accepte', 'accepte_avec_reserves', 'refuse'))
    OR (purpose = 'levee_reserves' AND decision IN ('reserves_levees', 'reserves_maintenues'))
  )
);
CREATE INDEX IF NOT EXISTS client_receptions_report_idx ON public.client_receptions (report_id);

ALTER TABLE public.reception_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_receptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reception_tokens, public.client_receptions FROM anon, authenticated;
GRANT SELECT ON public.reception_tokens, public.client_receptions TO authenticated;
-- Révocation : seule la colonne revoked_at est modifiable (les autres passent par les fonctions)
GRANT UPDATE (revoked_at) ON public.reception_tokens TO authenticated;

CREATE OR REPLACE FUNCTION private.can_manage_report(p_report_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.is_root() OR EXISTS (
    SELECT 1 FROM public.task_reports r
    WHERE r.id = p_report_id AND private.is_task_project_owner(r.task_id)
  );
$$;
REVOKE ALL ON FUNCTION private.can_manage_report(uuid) FROM public;
GRANT EXECUTE ON FUNCTION private.can_manage_report(uuid) TO authenticated;

DROP POLICY IF EXISTS quantro_reception_tokens_select ON public.reception_tokens;
CREATE POLICY quantro_reception_tokens_select ON public.reception_tokens
  FOR SELECT TO authenticated USING (private.can_manage_report(report_id));
DROP POLICY IF EXISTS quantro_reception_tokens_revoke ON public.reception_tokens;
CREATE POLICY quantro_reception_tokens_revoke ON public.reception_tokens
  FOR UPDATE TO authenticated
  USING (private.can_manage_report(report_id) AND used_at IS NULL)
  WITH CHECK (private.can_manage_report(report_id) AND revoked_at IS NOT NULL);

DROP POLICY IF EXISTS quantro_client_receptions_select ON public.client_receptions;
CREATE POLICY quantro_client_receptions_select ON public.client_receptions
  FOR SELECT TO authenticated USING (private.can_manage_report(report_id));

-- ---------------------------------------------------------------- utilitaires
CREATE OR REPLACE FUNCTION private.hash_reception_token(p_token text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- En-têtes HTTP transmis par PostgREST (absents en SQL direct)
CREATE OR REPLACE FUNCTION private.request_header(p_name text)
RETURNS text
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT left(nullif(current_setting('request.headers', true), '')::json ->> p_name, 400);
$$;

-- ---------------------------------------------------------------- création du lien (chef de projet)
CREATE OR REPLACE FUNCTION public.create_reception_link(
  p_report_id uuid,
  p_purpose text,
  p_valid_days integer DEFAULT 7,
  p_recipient_email text DEFAULT NULL
)
RETURNS TABLE (token text, token_id uuid, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_report public.task_reports;
  v_token text;
  v_id uuid;
  v_expires timestamptz;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT private.can_manage_report(p_report_id) THEN
    RAISE EXCEPTION 'Seul le chef de projet peut envoyer un lien au client' USING ERRCODE = '42501';
  END IF;
  IF p_purpose NOT IN ('pv', 'levee_reserves') THEN
    RAISE EXCEPTION 'Type de lien invalide' USING ERRCODE = '22023';
  END IF;
  IF p_valid_days IS NULL OR p_valid_days < 1 OR p_valid_days > 30 THEN
    RAISE EXCEPTION 'Durée de validité entre 1 et 30 jours' USING ERRCODE = '22023';
  END IF;
  IF NOT private.consume_rate_limit('reception_link:' || (SELECT auth.uid())::text, 60, 3600) THEN
    RAISE EXCEPTION 'Trop de liens créés en peu de temps' USING ERRCODE = '54000';
  END IF;

  SELECT * INTO v_report FROM public.task_reports WHERE id = p_report_id;
  IF p_purpose = 'pv' AND v_report.review_status IS DISTINCT FROM 'valide' THEN
    RAISE EXCEPTION 'Le PV doit être validé (scellé) avant d''être envoyé au client' USING ERRCODE = '55000';
  END IF;
  IF p_purpose = 'levee_reserves' AND v_report.reserve_lifted_at IS NULL THEN
    RAISE EXCEPTION 'Enregistrez d''abord la levée des réserves' USING ERRCODE = '55000';
  END IF;

  -- Un seul lien actif par PV et par usage : le précédent est révoqué
  UPDATE public.reception_tokens t
  SET revoked_at = now()
  WHERE t.report_id = p_report_id AND t.purpose = p_purpose
    AND t.used_at IS NULL AND t.revoked_at IS NULL;

  -- 244 bits d'aléa (deux UUID v4), jamais stockés en clair
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_expires := now() + make_interval(days => p_valid_days);

  INSERT INTO public.reception_tokens (report_id, organization_id, purpose, token_hash, recipient_email, created_by, expires_at)
  VALUES (p_report_id, v_report.organization_id, p_purpose, private.hash_reception_token(v_token),
          nullif(lower(btrim(coalesce(p_recipient_email, ''))), ''), (SELECT auth.uid()), v_expires)
  RETURNING id INTO v_id;

  RETURN QUERY SELECT v_token, v_id, v_expires;
END;
$$;
REVOKE ALL ON FUNCTION public.create_reception_link(uuid, text, integer, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_reception_link(uuid, text, integer, text) TO authenticated;

-- ---------------------------------------------------------------- jeton valide (usage interne)
CREATE OR REPLACE FUNCTION private.find_reception_token(p_token text)
RETURNS public.reception_tokens
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.reception_tokens;
  v_ip text := coalesce(split_part(private.request_header('x-forwarded-for'), ',', 1), 'inconnue');
BEGIN
  -- Limitation par adresse IP (essais de jetons) puis par jeton
  IF NOT private.consume_rate_limit('reception_ip:' || v_ip, 60, 600) THEN
    RAISE EXCEPTION 'Trop de tentatives. Réessayez dans quelques minutes.' USING ERRCODE = '54000';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Lien invalide ou expiré' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_row FROM public.reception_tokens
  WHERE token_hash = private.hash_reception_token(p_token);
  IF NOT FOUND OR v_row.revoked_at IS NOT NULL OR v_row.expires_at < now() THEN
    RAISE EXCEPTION 'Lien invalide ou expiré' USING ERRCODE = '42501';
  END IF;
  IF NOT private.consume_rate_limit('reception_token:' || v_row.id::text, 30, 3600) THEN
    RAISE EXCEPTION 'Trop de tentatives. Réessayez dans quelques minutes.' USING ERRCODE = '54000';
  END IF;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION private.find_reception_token(text) FROM public;

-- ---------------------------------------------------------------- lecture publique
CREATE OR REPLACE FUNCTION public.get_reception(p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tok public.reception_tokens := private.find_reception_token(p_token);
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'purpose', v_tok.purpose,
    'expires_at', v_tok.expires_at,
    'already_answered', v_tok.used_at IS NOT NULL,
    'answer', (SELECT jsonb_build_object('decision', c.decision, 'signer_name', c.signer_name, 'received_at', c.received_at)
               FROM public.client_receptions c WHERE c.token_id = v_tok.id),
    'organization', jsonb_build_object('name', o.name, 'legal_name', o.legal_name, 'brand_color', o.brand_color),
    'project', jsonb_build_object('name', p.name, 'client_name', p.client_name, 'location', p.location, 'po_number', p.po_number),
    'task_title', t.title,
    'report', jsonb_build_object(
      'reference_code', r.reference_code,
      'summary', r.summary,
      'delivery_status', r.delivery_status,
      'difficulties', r.difficulties,
      'recommendations', r.recommendations,
      'completed_at', r.created_at,
      'validated_at', r.reviewed_at,
      'integrity_sha256', r.integrity_sha256,
      'sealed_at', r.sealed_at,
      'reserve_lifted_at', r.reserve_lifted_at,
      'reserve_lift_note', r.reserve_lift_note,
      'technician', nullif(btrim(coalesce(u.first_name, '') || ' ' || left(coalesce(u.last_name, ''), 1)), '')
    )
  ) INTO v_result
  FROM public.task_reports r
  JOIN public.project_tasks t ON t.id = r.task_id
  JOIN public.projects p ON p.id = t.project_id
  LEFT JOIN public.organizations o ON o.id = p.organization_id
  LEFT JOIN public.app_users u ON u.id = r.employee_id
  WHERE r.id = v_tok.report_id;

  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_reception(text) FROM public;
GRANT EXECUTE ON FUNCTION public.get_reception(text) TO anon, authenticated;

-- ---------------------------------------------------------------- réponse publique (usage unique)
CREATE OR REPLACE FUNCTION public.submit_reception(
  p_token text,
  p_decision text,
  p_signer_name text,
  p_signer_role text DEFAULT NULL,
  p_signer_email text DEFAULT NULL,
  p_comment text DEFAULT NULL,
  p_consent boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tok public.reception_tokens := private.find_reception_token(p_token);
  v_report public.task_reports;
  v_received timestamptz := now();
BEGIN
  IF NOT coalesce(p_consent, false) THEN
    RAISE EXCEPTION 'Le consentement est requis' USING ERRCODE = '22023';
  END IF;
  IF p_decision IN ('accepte_avec_reserves', 'refuse', 'reserves_maintenues')
     AND nullif(btrim(coalesce(p_comment, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Précisez vos réserves ou le motif du refus' USING ERRCODE = '22023';
  END IF;

  -- Verrou : une seule réponse, même en cas de double clic simultané
  UPDATE public.reception_tokens SET used_at = v_received
  WHERE id = v_tok.id AND used_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Une réponse a déjà été enregistrée pour ce lien' USING ERRCODE = '23505';
  END IF;

  SELECT * INTO v_report FROM public.task_reports WHERE id = v_tok.report_id;

  INSERT INTO public.client_receptions (
    token_id, report_id, organization_id, purpose, decision,
    signer_name, signer_role, signer_email, comment,
    report_integrity_sha256, received_at, user_agent, ip_address
  ) VALUES (
    v_tok.id, v_tok.report_id, v_tok.organization_id, v_tok.purpose, p_decision,
    btrim(p_signer_name), nullif(btrim(coalesce(p_signer_role, '')), ''),
    nullif(lower(btrim(coalesce(p_signer_email, ''))), ''), nullif(btrim(coalesce(p_comment, '')), ''),
    v_report.integrity_sha256, v_received,
    private.request_header('user-agent'),
    nullif(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1), '')
  );

  RETURN jsonb_build_object('decision', p_decision, 'received_at', v_received,
                            'report_integrity_sha256', v_report.integrity_sha256);
END;
$$;
REVOKE ALL ON FUNCTION public.submit_reception(text, text, text, text, text, text, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.submit_reception(text, text, text, text, text, text, boolean) TO anon, authenticated;

REVOKE ALL ON FUNCTION private.hash_reception_token(text) FROM public;
REVOKE ALL ON FUNCTION private.request_header(text) FROM public;
