-- Migration 008: Multi-store memberships and white-label foundations
-- Review before applying. This migration does not modify existing users or plans.

CREATE TABLE IF NOT EXISTS public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'staff', 'agent')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  invited_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_members_unique_user_org UNIQUE (organization_id, user_id)
);

INSERT INTO public.organization_members (organization_id, user_id, role, status)
SELECT
  u.organization_id,
  u.id,
  CASE
    WHEN u.role IN ('admin', 'empresa', 'super_admin') THEN 'admin'
    WHEN u.role = 'staff' THEN 'staff'
    ELSE 'agent'
  END,
  'active'
FROM public.users u
WHERE u.organization_id IS NOT NULL
ON CONFLICT (organization_id, user_id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_organization_members_user_status
  ON public.organization_members(user_id, status);
CREATE INDEX IF NOT EXISTS idx_organization_members_org_role
  ON public.organization_members(organization_id, role);

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS primary_color text,
  ADD COLUMN IF NOT EXISTS secondary_color text,
  ADD COLUMN IF NOT EXISTS custom_domain text;

UPDATE public.organizations
SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'))
  || '-' || left(id::text, 8)
WHERE slug IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_slug_unique
  ON public.organizations(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_custom_domain_unique
  ON public.organizations(custom_domain) WHERE custom_domain IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_organization_members_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_organization_members_updated_at ON public.organization_members;
CREATE TRIGGER set_organization_members_updated_at
BEFORE UPDATE ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.set_organization_members_updated_at();

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
