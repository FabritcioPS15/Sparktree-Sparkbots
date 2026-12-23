-- ============================================================================
-- Migración 023 — Preferencias de navegación por usuario (H4.5)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
-- Depende de: organizations, users (ambas existentes desde el esquema base).
--
-- Crea:
--   * user_navigation_preferences — una fila por (organización, usuario):
--       - hidden_modules  text[]   ids de módulos del sidebar ocultos por el
--                                 usuario (id = path de la ruta, p.ej.
--                                 '/conversations'). Solo puede OCULTAR:
--                                 las preferencias nunca conceden acceso;
--                                 la autoridad sigue siendo RBAC + rutas.
--
-- El backend valida cada id contra el catálogo oficial de navegación
-- (backend/src/modules/users/navigationCatalog.ts) y descarta valores
-- desconocidos. El cliente no puede enviar organization_id ni user_id:
-- se toman de req.organizationId y req.userId (tenant middleware).
--
-- Aislamiento: organization_id + user_id en cada fila; el mismo usuario en
-- dos organizaciones puede tener navegación distinta en cada una.
-- Sin RLS (deny-by-default), mismo patrón que 008/009/014/015/016/017.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_navigation_preferences (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  hidden_modules text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_navigation_preferences_unique UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_nav_prefs_org_user
  ON public.user_navigation_preferences (organization_id, user_id);

COMMENT ON TABLE public.user_navigation_preferences IS
  'Preferencias de navegación por usuario y organización (H4.5). hidden_modules solo oculta ítems del sidebar ya autorizados por RBAC; nunca concede acceso.';

COMMIT;
