-- ============================================================================
-- Migración 016 — Motor SLA, Business Hours avanzado y rastreo de respuesta
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
--
-- Crea:
--   * sla_policies            — políticas SLA configurables por organización
--   * conversation_sla        — estado SLA vigente por conversación (ciclo actual)
--   * sla_cycles              — historial de ciclos completados (reaperturas)
--   * sla_pauses              — historial de pausas del SLA
--   * business_hour_intervals — intervalos múltiples por día (ISO weekday)
--   * business_day_exceptions — feriados / días especiales
--
-- Altera:
--   * organizations.timezone  — zona horaria IANA por organización
--   * conversations           — status_changed_at, resolved_at
--   * messages                — sender_type, sent_by (agente vs bot vs sistema)
--
-- RLS: habilitado sin políticas (deny-by-default). El backend usa service_role
-- y el aislamiento multiempresa se aplica en la capa de aplicación
-- (organization_id desde req.organizationId), igual que en 008/009/014/015.
-- ============================================================================

BEGIN;

-- ============ 1. Políticas SLA ============
CREATE TABLE IF NOT EXISTS public.sla_policies (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  -- Precedencia: menor número = se evalúa primero. A igual prioridad gana la
  -- política más específica (más filtros no nulos) y luego la más antigua.
  priority integer NOT NULL DEFAULT 100,
  channel text,                          -- platform_type; NULL = cualquier canal
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  conversation_priority text,            -- 'urgent'|'high'|'normal'|'low'; NULL = cualquiera
  first_response_target_seconds integer CHECK (first_response_target_seconds IS NULL OR first_response_target_seconds > 0),
  next_response_target_seconds integer CHECK (next_response_target_seconds IS NULL OR next_response_target_seconds > 0),
  resolution_target_seconds integer CHECK (resolution_target_seconds IS NULL OR resolution_target_seconds > 0),
  business_hours_mode text NOT NULL DEFAULT 'business'
    CHECK (business_hours_mode IN ('calendar', 'business')),
  pause_outside_business_hours boolean NOT NULL DEFAULT true,
  pause_waiting_customer boolean NOT NULL DEFAULT false,
  warning_threshold_percent integer NOT NULL DEFAULT 80
    CHECK (warning_threshold_percent BETWEEN 1 AND 100),
  escalation_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- escalation_config: { "notifyRoles": ["admin","staff"], "breachesBeforeEscalation": 1 }
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sla_policies_org_name_unique UNIQUE (organization_id, name)
);

CREATE INDEX IF NOT EXISTS idx_sla_policies_org_active
  ON public.sla_policies(organization_id, is_active, priority);

-- ============ 2. Estado SLA vigente por conversación ============
CREATE TABLE IF NOT EXISTS public.conversation_sla (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  policy_id uuid REFERENCES public.sla_policies(id) ON DELETE SET NULL,
  cycle integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'warning', 'breached', 'paused', 'completed', 'cancelled')),
  cycle_started_at timestamptz NOT NULL DEFAULT now(),
  first_response_at timestamptz,
  first_response_due_at timestamptz,
  next_response_due_at timestamptz,
  resolution_due_at timestamptz,
  resolved_at timestamptz,
  -- Pausa vigente (si existe) + segundos de pausa ya acumulados en este ciclo
  paused_at timestamptz,
  paused_reason text,
  paused_seconds integer NOT NULL DEFAULT 0,
  -- Idempotencia de notificaciones (epoch por ciclo)
  warning_notified_at timestamptz,
  breached_notified_at timestamptz,
  escalated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversation_sla_conv_unique UNIQUE (conversation_id)
);

CREATE INDEX IF NOT EXISTS idx_conversation_sla_org_status
  ON public.conversation_sla(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_conversation_sla_due
  ON public.conversation_sla(status, first_response_due_at, next_response_due_at, resolution_due_at);

-- ============ 3. Historial de ciclos (reaperturas) ============
CREATE TABLE IF NOT EXISTS public.sla_cycles (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  policy_id uuid REFERENCES public.sla_policies(id) ON DELETE SET NULL,
  cycle integer NOT NULL,
  started_at timestamptz NOT NULL,
  first_response_at timestamptz,
  first_response_seconds integer,
  resolved_at timestamptz,
  resolution_seconds integer,
  final_status text NOT NULL,
  breached_first_response boolean NOT NULL DEFAULT false,
  breached_resolution boolean NOT NULL DEFAULT false,
  paused_seconds integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sla_cycles_conv_cycle_unique UNIQUE (conversation_id, cycle)
);

CREATE INDEX IF NOT EXISTS idx_sla_cycles_org_started
  ON public.sla_cycles(organization_id, started_at);

-- ============ 4. Historial de pausas ============
CREATE TABLE IF NOT EXISTS public.sla_pauses (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  conversation_sla_id uuid REFERENCES public.conversation_sla(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  reason text,
  paused_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sla_pauses_conv
  ON public.sla_pauses(conversation_id, started_at);

-- ============ 5. Business Hours avanzado ============
-- Intervalos múltiples por día. day_of_week ISO: 1=Lunes … 7=Domingo.
-- Soporta cruce de medianoche: end_time <= start_time significa que el
-- intervalo termina al día siguiente.
CREATE TABLE IF NOT EXISTS public.business_hour_intervals (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time time NOT NULL,
  end_time time NOT NULL,
  label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_hour_intervals_no_empty CHECK (start_time <> end_time)
);

CREATE INDEX IF NOT EXISTS idx_business_hour_intervals_org
  ON public.business_hour_intervals(organization_id, day_of_week);

-- Feriados y días especiales. is_closed=true → día no laborable;
-- is_closed=false con open/close_time → horario especial que reemplaza al normal.
CREATE TABLE IF NOT EXISTS public.business_day_exceptions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  exception_date date NOT NULL,
  is_closed boolean NOT NULL DEFAULT true,
  open_time time,
  close_time time,
  label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_day_exceptions_org_date_unique UNIQUE (organization_id, exception_date)
);

-- ============ 6. Alteraciones ============
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS status_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

-- Backfill aproximado para conversaciones ya cerradas.
UPDATE public.conversations
SET status_changed_at = COALESCE(status_changed_at, updated_at, created_at),
    resolved_at = COALESCE(resolved_at, CASE WHEN status IN ('closed','archived') THEN COALESCE(updated_at, created_at) END)
WHERE status_changed_at IS NULL OR resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_org_status
  ON public.conversations(organization_id, status);

-- Distinción agente/bot/sistema en mensajes salientes.
-- NULL en filas antiguas = se interpreta como 'agent' (comportamiento legacy).
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS sender_type text
    CHECK (sender_type IS NULL OR sender_type IN ('agent', 'bot', 'system', 'contact')),
  ADD COLUMN IF NOT EXISTS sent_by uuid REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_conv_outbound_sender
  ON public.messages(conversation_id, direction, sender_type, created_at);

-- ============ 7. RLS (deny-by-default, acceso vía service_role) ============
ALTER TABLE public.sla_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_sla ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sla_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sla_pauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_hour_intervals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_day_exceptions ENABLE ROW LEVEL SECURITY;

COMMIT;
