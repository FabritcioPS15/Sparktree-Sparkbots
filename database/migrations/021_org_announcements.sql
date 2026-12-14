-- ============================================================================
-- Migración 021 — Anuncios enriquecidos de plataforma (broadcast superadmin)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
--
-- Crea:
--   * org_announcements — comunicados del superadmin dirigidos a una empresa:
--       - title / message / image_url / cta_label / cta_url (contenido rico:
--         el cliente final puede ver imagen y un botón de acción)
--       - show_popup boolean — si es true, los usuarios de la org ven un popup
--         modal al entrar al sistema (una sola vez por usuario)
--       - created_by — superadmin que lo emitió
--   * org_announcement_views — registro de "visto" por usuario para que el
--     popup no se repita en cada inicio de sesión ni en cada dispositivo.
--
-- El envío además publica una notificación in-app estándar vía
-- notificationService.publish (categoría 'system'), así el mensaje aparece en
-- la campana aunque show_popup sea false.
--
-- Aislamiento: organization_id en cada fila; el backend usa req.organizationId
-- como autoridad. Sin RLS (deny-by-default), mismo patrón que 017/018.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.org_announcements (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text,
  message text NOT NULL,
  image_url text,
  cta_label text,
  cta_url text,
  show_popup boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_announcements_org_created
  ON public.org_announcements (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.org_announcement_views (
  announcement_id uuid NOT NULL REFERENCES public.org_announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_announcement_views_user
  ON public.org_announcement_views (user_id);

COMMENT ON TABLE public.org_announcements IS
  'Comunicados del superadmin a una empresa (título, mensaje, imagen, CTA, popup).';
COMMENT ON TABLE public.org_announcement_views IS
  'Visto por usuario de los anuncios con show_popup (evita repetir el popup).';

COMMIT;
