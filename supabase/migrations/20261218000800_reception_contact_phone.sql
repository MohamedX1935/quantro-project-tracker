-- Page de réception client : expose le téléphone de l'entreprise pour les boutons
-- « Appeler » et « WhatsApp » (contact professionnel déjà imprimé sur les PV).
-- Seul changement : la clé organization.phone. Aucun DROP.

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
    'organization', jsonb_build_object('name', o.name, 'legal_name', o.legal_name, 'brand_color', o.brand_color, 'phone', o.phone),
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
