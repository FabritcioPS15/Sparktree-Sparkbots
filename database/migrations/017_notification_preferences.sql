-- ============================================================================
-- Migración 017 — Preferencias de notificaciones por usuario (H5)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
--
-- Crea:
--   * user_notification_preferences — una fila por (organización, usuario):
--       - muted_categories  text[]   categorías silenciadas por el usuario
--       - desktop_enabled   boolean  notificaciones de escritorio (Notification API)
--       - quiet_hours       jsonb    {"start":"22:00","end":"07:00"} hora local
--       - sound_enabled     boolean  sonido/toast en la app
--
-- Las preferencias se aplican en notificationService.publish(): los usuarios
-- que silenciaron una categoría no reciben la notificación in-app. Las
-- preferencias de escritorio/sonido/horario silencioso las aplica el cliente
-- (NotificationContext) porque dependen del dispositivo del usuario.
--
-- Aislamiento: organization_id + user_id en cada fila; el backend usa
-- req.organizationId y req.user.id como autoridad. Sin RLS (deny-by-default),
-- mismo patrón que 008/009/014/015/016.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  muted_categories text[] NOT NULL DEFAULT '{}',
  desktop_enabled boolean NOT NULL DEFAULT true,
  sound_enabled boolean NOT NULL DEFAULT true,
  quiet_hours jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_notification_preferences_unique UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_notif_prefs_org_user
  ON public.user_notification_preferences (organization_id, user_id);

COMMENT ON TABLE public.user_notification_preferences IS
  'Preferencias de notificación por usuario y organización (H5). muted_categories silencia categorías en publish(); desktop_enabled/sound_enabled/quiet_hours se aplican en el cliente.';

COMMIT;
