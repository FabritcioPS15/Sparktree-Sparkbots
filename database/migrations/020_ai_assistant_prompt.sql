-- ============================================================================
-- Migración 020 — Prompt personalizado del asistente IA (H7)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
--
-- Agrega a public.organizations:
--   * ai_assistant_prompt text — instrucciones personalizadas que la IA aplica
--     al sugerir respuestas, resumir y auto-responder en las conversaciones
--     (se combina con el nombre de la org y el flujo de bots activo).
--
-- Sin la columna, el backend simplemente omite el contexto personalizado.
-- ============================================================================

BEGIN;

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS ai_assistant_prompt text;

COMMENT ON COLUMN public.organizations.ai_assistant_prompt IS
  'H7: instrucciones personalizadas del asistente IA para conversaciones (tono, reglas de negocio, datos a usar).';

COMMIT;
