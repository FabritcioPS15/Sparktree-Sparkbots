-- ============================================================================
-- Migración 019 — Asistente IA en conversaciones + auto-respuesta (H7)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
--
-- Agrega a public.conversations:
--   * ai_auto_reply            boolean — la IA responde automáticamente cuando
--                              el bot de flujos está en pausa (bot_state='handoff')
--                              o no existe flujo activo para la organización.
--   * ai_auto_reply_updated_by uuid    — quién activó/desactivó el toggle.
--   * ai_auto_reply_updated_at timestamptz
--   * last_ai_reply_at         timestamptz — anti-spam del worker de auto-respuesta.
--
-- El provider de IA se lee de ai_provider_configs (ya existente): el backend
-- instancia OpenAI/Anthropic on-demand por organización — no requiere tablas
-- nuevas ni cambios en ai_provider_configs.
--
-- Aislamiento: organization_id ya existe en conversations; todos los endpoints
-- usan req.organizationId.
-- ============================================================================

BEGIN;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS ai_auto_reply boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_auto_reply_updated_by uuid,
  ADD COLUMN IF NOT EXISTS ai_auto_reply_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_ai_reply_at timestamptz;

-- Índice parcial: el scheduler solo barre conversaciones con auto-reply activo.
CREATE INDEX IF NOT EXISTS idx_conversations_ai_auto_reply
  ON public.conversations (organization_id, status, last_message_at)
  WHERE ai_auto_reply = true;

COMMENT ON COLUMN public.conversations.ai_auto_reply IS
  'H7: si es true, el asistente IA responde al cliente cuando el bot de flujos está en handoff o no hay flujo activo.';

COMMIT;
