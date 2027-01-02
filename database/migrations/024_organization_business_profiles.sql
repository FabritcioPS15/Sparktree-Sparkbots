-- Perfil inicial del negocio y selección compartida de módulos.
-- Las preferencias personales siguen en user_navigation_preferences.
BEGIN;

CREATE TABLE IF NOT EXISTS public.organization_business_profiles (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_type text NOT NULL CHECK (business_type IN ('individual', 'company')),
  industry text NOT NULL DEFAULT 'other',
  description text NOT NULL DEFAULT '',
  template_id text NOT NULL DEFAULT 'other',
  enabled_modules text[] NOT NULL DEFAULT '{}',
  setup_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_business_profiles_industry
  ON public.organization_business_profiles (industry);

COMMENT ON TABLE public.organization_business_profiles IS
  'Tipo de titular, actividad y módulos sugeridos/confirmados por organización. No otorga permisos: RBAC y el plan siguen siendo autoridad.';

COMMIT;
