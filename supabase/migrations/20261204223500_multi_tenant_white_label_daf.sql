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
