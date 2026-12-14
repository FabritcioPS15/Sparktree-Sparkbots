-- ============================================================================
-- Migración 018 — Encuestas CSAT post-resolución (H6)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
--
-- Crea:
--   * csat_surveys — una encuesta por conversación (UNIQUE org+conversation):
--       - token          uuid público para el link de calificación
--       - status         pending | responded | expired | disabled
--       - rating         smallint 1-5 (NULL hasta responder)
--       - comment        text libre del cliente
--       - agent_id       agente que atendió (conversations.assigned_to al cerrar)
--       - expires_at     ventana de respuesta (default 7 días)
--
-- Flujo: al cerrar una conversación (status='closed') el backend crea la
-- encuesta en 'pending'. El cliente recibe un link público /survey/:token
-- (endpoint sin autenticación, rate-limited). La respuesta es idempotente:
-- solo se acepta si status='pending' y no expiró.
--
-- Aislamiento: organization_id en cada fila; los endpoints admin usan
-- req.organizationId; el endpoint público solo expone datos mínimos por token
-- (nombre de org + estado), nunca PII del cliente.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.csat_surveys (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  contact_id uuid,
  agent_id uuid,
  token uuid NOT NULL DEFAULT uuid_generate_v4(),
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'responded', 'expired', 'disabled')),
  rating smallint CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  comment text,
  channel varchar(50),
  sent_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT csat_surveys_token_unique UNIQUE (token),
  CONSTRAINT csat_surveys_org_conv_unique UNIQUE (organization_id, conversation_id)
);

CREATE INDEX IF NOT EXISTS idx_csat_surveys_org_status
  ON public.csat_surveys (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_csat_surveys_org_created
  ON public.csat_surveys (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_csat_surveys_agent
  ON public.csat_surveys (organization_id, agent_id);

COMMENT ON TABLE public.csat_surveys IS
  'Encuestas CSAT post-resolución (H6). Una por conversación; respuesta pública por token con ventana de expiración.';

COMMIT;
