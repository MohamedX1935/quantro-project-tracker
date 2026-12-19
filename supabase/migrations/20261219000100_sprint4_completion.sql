-- Sprint 4 completion: official client contacts on projects, tactile signature
-- & wet-stamp scan on public /reception/:token, and authentication channel traceability.
-- Zero DROP statements; original 7-arg submit_reception preserved for backward compatibility.

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS client_contact_name text,
  ADD COLUMN IF NOT EXISTS client_contact_phone text,
  ADD COLUMN IF NOT EXISTS client_contact_email text;

ALTER TABLE public.client_receptions
  ADD COLUMN IF NOT EXISTS signature_data_url text
    CHECK (signature_data_url IS NULL OR (signature_data_url LIKE 'data:image/png;base64,%' AND char_length(signature_data_url) <= 350000)),
  ADD COLUMN IF NOT EXISTS stamped_scan_data_url text
    CHECK (stamped_scan_data_url IS NULL OR ((stamped_scan_data_url LIKE 'data:image/%' OR stamped_scan_data_url LIKE 'data:application/pdf;base64,%') AND char_length(stamped_scan_data_url) <= 2200000)),
  ADD COLUMN IF NOT EXISTS stamped_scan_name text
    CHECK (stamped_scan_name IS NULL OR char_length(stamped_scan_name) <= 200),
  ADD COLUMN IF NOT EXISTS reception_channel text NOT NULL DEFAULT 'client_remote_link'
    CHECK (reception_channel IN ('client_remote_link', 'wet_stamp_upload'));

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
    'answer', (
      SELECT jsonb_build_object(
        'decision', c.decision,
        'signer_name', c.signer_name,
        'received_at', c.received_at,
        'reception_channel', c.reception_channel,
        'has_signature', c.signature_data_url IS NOT NULL,
        'has_stamped_scan', c.stamped_scan_data_url IS NOT NULL,
        'stamped_scan_name', c.stamped_scan_name
      )
      FROM public.client_receptions c WHERE c.token_id = v_tok.id
    ),
    'organization', jsonb_build_object(
      'name', o.name,
      'legal_name', o.legal_name,
      'brand_color', o.brand_color,
      'phone', o.phone
    ),
    'project', jsonb_build_object(
      'name', p.name,
      'client_name', p.client_name,
      'client_contact_name', p.client_contact_name,
      'location', p.location,
      'po_number', p.po_number
    ),
    'task_title', t.title,
    'report', jsonb_build_object(
      'reference_code', r.reference_code,
      'summary', r.summary,
      'delivery_status', r.delivery_status,
      'difficulties', r.difficulties,
      'recommendations', r.recommendations,
      'time_spent', r.time_spent,
      'arrival_time', r.arrival_time,
      'departure_time', r.departure_time,
      'technical_readings', r.technical_readings,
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

CREATE OR REPLACE FUNCTION public.submit_reception_v2(
  p_token text,
  p_decision text,
  p_signer_name text,
  p_signer_role text DEFAULT NULL,
  p_signer_email text DEFAULT NULL,
  p_comment text DEFAULT NULL,
  p_consent boolean DEFAULT false,
  p_signature_data_url text DEFAULT NULL,
  p_stamped_scan_data_url text DEFAULT NULL,
  p_stamped_scan_name text DEFAULT NULL,
  p_channel text DEFAULT 'client_remote_link'
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tok public.reception_tokens := private.find_reception_token(p_token);
  v_report public.task_reports;
  v_received timestamptz := now();
  v_channel text := coalesce(nullif(btrim(p_channel), ''), 'client_remote_link');
BEGIN
  IF NOT coalesce(p_consent, false) THEN
    RAISE EXCEPTION 'Le consentement est requis' USING ERRCODE = '22023';
  END IF;
  IF v_channel NOT IN ('client_remote_link', 'wet_stamp_upload') THEN
    RAISE EXCEPTION 'Canal de réception invalide' USING ERRCODE = '22023';
  END IF;
  IF v_channel = 'wet_stamp_upload' AND nullif(btrim(coalesce(p_stamped_scan_data_url, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Joignez la photo ou le scan du PV tamponné' USING ERRCODE = '22023';
  END IF;
  IF p_decision IN ('accepte_avec_reserves', 'refuse', 'reserves_maintenues')
     AND nullif(btrim(coalesce(p_comment, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Précisez vos réserves ou le motif du refus' USING ERRCODE = '22023';
  END IF;

  UPDATE public.reception_tokens SET used_at = v_received
  WHERE id = v_tok.id AND used_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Une réponse a déjà été enregistrée pour ce lien' USING ERRCODE = '23505';
  END IF;

  SELECT * INTO v_report FROM public.task_reports WHERE id = v_tok.report_id;

  INSERT INTO public.client_receptions (
    token_id, report_id, organization_id, purpose, decision,
    signer_name, signer_role, signer_email, comment,
    signature_data_url, stamped_scan_data_url, stamped_scan_name, reception_channel,
    report_integrity_sha256, received_at, user_agent, ip_address
  ) VALUES (
    v_tok.id, v_tok.report_id, v_tok.organization_id, v_tok.purpose, p_decision,
    btrim(p_signer_name), nullif(btrim(coalesce(p_signer_role, '')), ''),
    nullif(lower(btrim(coalesce(p_signer_email, ''))), ''), nullif(btrim(coalesce(p_comment, '')), ''),
    nullif(btrim(coalesce(p_signature_data_url, '')), ''),
    nullif(btrim(coalesce(p_stamped_scan_data_url, '')), ''),
    nullif(btrim(coalesce(p_stamped_scan_name, '')), ''),
    v_channel,
    v_report.integrity_sha256, v_received,
    private.request_header('user-agent'),
    nullif(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1), '')
  );

  RETURN jsonb_build_object(
    'decision', p_decision,
    'received_at', v_received,
    'reception_channel', v_channel,
    'report_integrity_sha256', v_report.integrity_sha256
  );
END;
$$;
REVOKE ALL ON FUNCTION public.submit_reception_v2(text, text, text, text, text, text, boolean, text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.submit_reception_v2(text, text, text, text, text, text, boolean, text, text, text, text) TO anon, authenticated;
