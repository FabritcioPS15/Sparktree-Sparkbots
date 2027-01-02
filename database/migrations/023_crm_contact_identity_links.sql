-- Perfiles de canales vinculados manualmente a un contacto principal del CRM.
-- La relación no fusiona ni borra contactos o conversaciones de origen.
BEGIN;

CREATE TABLE IF NOT EXISTS public.crm_contact_identity_links (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  primary_contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  linked_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, contact_id),
  CONSTRAINT crm_contact_identity_links_not_self CHECK (contact_id <> primary_contact_id)
);

CREATE INDEX IF NOT EXISTS idx_crm_contact_identity_links_primary
  ON public.crm_contact_identity_links (organization_id, primary_contact_id);

ALTER TABLE public.crm_contact_identity_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_contact_identity_links FROM anon, authenticated;

COMMIT;
