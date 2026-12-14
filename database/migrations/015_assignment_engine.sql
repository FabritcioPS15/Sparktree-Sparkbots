-- ============================================================
-- FASE H2 — Motor inteligente de asignación de conversaciones
-- ============================================================
-- Extiende assignment_rules, agent_workload, conversation_transfers
-- y crea assignment_cursors + RPCs atómicos para el motor de
-- distribución. NO aplicada automáticamente: ejecutar en el SQL
-- Editor cuando se provisione la base de datos definitiva.
--
-- Idempotente: IF NOT EXISTS / CREATE OR REPLACE / DROP IF EXISTS.
-- No destructiva: solo columnas nuevas (nullable o con default),
-- constraints recreadas con valores compatibles, datos preservados.
-- ============================================================

-- ------------------------------------------------------------
-- 1. assignment_rules: campos completos del motor de reglas
-- ------------------------------------------------------------
ALTER TABLE public.assignment_rules
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS channel text,
  ADD COLUMN IF NOT EXISTS fallback_strategy text,
  ADD COLUMN IF NOT EXISTS agent_ids uuid[],
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.users(id) ON DELETE SET NULL;

-- Ampliar estrategias: las históricas ('priority','skill_based') se
-- conservan; el motor usa 'least_active' y 'priority_based'.
ALTER TABLE public.assignment_rules DROP CONSTRAINT IF EXISTS assignment_rules_rule_type_check;
ALTER TABLE public.assignment_rules
  ADD CONSTRAINT assignment_rules_rule_type_check
  CHECK (rule_type IN ('round_robin', 'load_balance', 'least_active', 'manual', 'priority', 'priority_based', 'skill_based'));

ALTER TABLE public.assignment_rules DROP CONSTRAINT IF EXISTS assignment_rules_fallback_strategy_check;
ALTER TABLE public.assignment_rules
  ADD CONSTRAINT assignment_rules_fallback_strategy_check
  CHECK (fallback_strategy IS NULL OR fallback_strategy IN ('round_robin', 'load_balance', 'least_active', 'manual'));

-- department_id es un uuid; la columna legada conversations.department
-- es texto (nombre). La regla puede filtrar por cualquiera de las dos
-- vía conditions.department (texto) — ver assignmentEngine.

CREATE INDEX IF NOT EXISTS idx_assignment_rules_org_priority
  ON public.assignment_rules(organization_id, is_active, priority DESC);

-- ------------------------------------------------------------
-- 2. agent_workload: disponibilidad de 4 estados + capacidad
-- ------------------------------------------------------------
ALTER TABLE public.agent_workload
  ADD COLUMN IF NOT EXISTS availability_status varchar(20) NOT NULL DEFAULT 'online'
    CHECK (availability_status IN ('online', 'busy', 'away', 'offline')),
  ADD COLUMN IF NOT EXISTS max_capacity integer CHECK (max_capacity IS NULL OR max_capacity > 0),
  ADD COLUMN IF NOT EXISTS last_heartbeat_at timestamptz;

-- Backfill una sola vez desde los booleanos legados
UPDATE public.agent_workload
SET availability_status = CASE
  WHEN is_online IS NOT TRUE THEN 'offline'
  WHEN is_available IS NOT TRUE THEN 'busy'
  ELSE 'online'
END
WHERE availability_status IS DISTINCT FROM CASE
  WHEN is_online IS NOT TRUE THEN 'offline'
  WHEN is_available IS NOT TRUE THEN 'busy'
  ELSE 'online'
END;

CREATE INDEX IF NOT EXISTS idx_agent_workload_availability
  ON public.agent_workload(organization_id, availability_status);

-- ------------------------------------------------------------
-- 3. Cursors persistentes de round robin por organización/ámbito
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assignment_cursors (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  scope_key text NOT NULL,
  last_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  cursor_index integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignment_cursors_scope_unique UNIQUE (organization_id, scope_key)
);

CREATE INDEX IF NOT EXISTS idx_assignment_cursors_org ON public.assignment_cursors(organization_id);

-- ------------------------------------------------------------
-- 4. conversation_transfers: trazabilidad del motor
-- ------------------------------------------------------------
-- Las asignaciones automáticas pueden no tener "from_user" (agente
-- saliente): la columna pasa a ser nullable.
ALTER TABLE public.conversation_transfers ALTER COLUMN from_user_id DROP NOT NULL;

ALTER TABLE public.conversation_transfers
  ADD COLUMN IF NOT EXISTS rule_id uuid REFERENCES public.assignment_rules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS trigger_type text NOT NULL DEFAULT 'manual'
    CHECK (trigger_type IN ('manual', 'auto', 'rebalance', 'transfer')),
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_conversation_transfers_trigger
  ON public.conversation_transfers(organization_id, trigger_type, transferred_at DESC);

ALTER TABLE public.assignment_cursors ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 5. RPC adjust_agent_workload — incremento atómico
-- ------------------------------------------------------------
-- Evita el read-modify-write de updateAgentWorkload: upsert con
-- GREATEST(0, ...) en una sola sentencia, sin race entre procesos.
CREATE OR REPLACE FUNCTION public.adjust_agent_workload(
  p_organization_id uuid,
  p_user_id uuid,
  p_delta integer
)
RETURNS public.agent_workload
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.agent_workload%ROWTYPE;
BEGIN
  IF p_delta = 0 THEN
    SELECT * INTO v_row FROM public.agent_workload
    WHERE organization_id = p_organization_id AND user_id = p_user_id;
    RETURN v_row;
  END IF;

  INSERT INTO public.agent_workload (organization_id, user_id, active_conversations, total_conversations_today, last_assigned_at)
  VALUES (
    p_organization_id,
    p_user_id,
    GREATEST(0, p_delta),
    CASE WHEN p_delta > 0 THEN 1 ELSE 0 END,
    CASE WHEN p_delta > 0 THEN now() ELSE NULL END
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE SET
    active_conversations = GREATEST(0, public.agent_workload.active_conversations + p_delta),
    total_conversations_today = public.agent_workload.total_conversations_today + CASE WHEN p_delta > 0 THEN 1 ELSE 0 END,
    last_assigned_at = CASE WHEN p_delta > 0 THEN now() ELSE public.agent_workload.last_assigned_at END,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_agent_workload(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_agent_workload(uuid, uuid, integer) TO service_role;

-- ------------------------------------------------------------
-- 6. RPC claim_assignment_agent — cursor round robin atómico
-- ------------------------------------------------------------
-- Toma el cursor de (org, scope) con FOR UPDATE y devuelve el
-- siguiente user_id de p_candidates en orden circular. Dos
-- llamadas concurrentes no pueden devolver el mismo agente dos
-- veces seguidas de forma inconsistente: la segunda ve el cursor
-- ya avanzado.
CREATE OR REPLACE FUNCTION public.claim_assignment_agent(
  p_organization_id uuid,
  p_scope_key text,
  p_candidates uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cursor public.assignment_cursors%ROWTYPE;
  v_next uuid;
  v_idx integer;
  v_count integer;
BEGIN
  IF p_candidates IS NULL OR array_length(p_candidates, 1) IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.assignment_cursors (organization_id, scope_key)
  VALUES (p_organization_id, p_scope_key)
  ON CONFLICT (organization_id, scope_key) DO NOTHING;

  SELECT * INTO v_cursor
  FROM public.assignment_cursors
  WHERE organization_id = p_organization_id AND scope_key = p_scope_key
  FOR UPDATE;

  v_count := array_length(p_candidates, 1);

  -- Si el último asignado sigue en la lista, avanzar un puesto;
  -- si no, empezar por el primero.
  v_idx := 0;
  IF v_cursor.last_user_id IS NOT NULL THEN
    FOR i IN 1..v_count LOOP
      IF p_candidates[i] = v_cursor.last_user_id THEN
        v_idx := i;
        EXIT;
      END IF;
    END LOOP;
  END IF;

  v_next := p_candidates[((v_idx) % v_count) + 1];

  UPDATE public.assignment_cursors
  SET last_user_id = v_next,
      cursor_index = cursor_index + 1,
      updated_at = now()
  WHERE id = v_cursor.id;

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_assignment_agent(uuid, text, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_assignment_agent(uuid, text, uuid[]) TO service_role;

-- ------------------------------------------------------------
-- 7. RPC apply_conversation_assignment — asignación atómica
-- ------------------------------------------------------------
-- Bloquea la conversación (FOR UPDATE), verifica organización,
-- reasigna, ajusta workload de ambos agentes y registra la
-- transferencia en una sola transacción. Si algo falla, no queda
-- estado parcial (conversación sin asignar pero workload sumado).
CREATE OR REPLACE FUNCTION public.apply_conversation_assignment(
  p_conversation_id uuid,
  p_organization_id uuid,
  p_agent_id uuid,
  p_assignment_type text,
  p_rule_id uuid DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_trigger text DEFAULT 'auto',
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conv public.conversations%ROWTYPE;
  v_from uuid;
BEGIN
  SELECT * INTO v_conv
  FROM public.conversations
  WHERE id = p_conversation_id AND organization_id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversación no encontrada en la organización';
  END IF;

  IF v_conv.assigned_to IS NOT DISTINCT FROM p_agent_id THEN
    -- Idempotente: ya está asignada a ese agente
    RETURN jsonb_build_object('conversationId', p_conversation_id, 'fromUserId', v_conv.assigned_to, 'toUserId', p_agent_id, 'changed', false);
  END IF;

  v_from := v_conv.assigned_to;

  UPDATE public.conversations
  SET assigned_to = p_agent_id,
      assigned_at = now(),
      assignment_type = p_assignment_type,
      updated_at = now()
  WHERE id = p_conversation_id;

  -- Workload: -1 al agente saliente, +1 al entrante (solo si cambió)
  IF v_from IS NOT NULL AND v_from IS DISTINCT FROM p_agent_id THEN
    PERFORM public.adjust_agent_workload(p_organization_id, v_from, -1);
  END IF;
  IF p_agent_id IS NOT NULL THEN
    PERFORM public.adjust_agent_workload(p_organization_id, p_agent_id, 1);
  END IF;

  -- Historial: siempre que haya cambio real de asignación
  IF v_from IS DISTINCT FROM p_agent_id THEN
    INSERT INTO public.conversation_transfers (
      organization_id, conversation_id, from_user_id, to_user_id,
      reason, rule_id, trigger_type, metadata
    ) VALUES (
      p_organization_id, p_conversation_id, v_from, p_agent_id,
      p_reason, p_rule_id, p_trigger,
      jsonb_build_object('assignmentType', p_assignment_type, 'actorId', p_actor_id)
    );
  END IF;

  RETURN jsonb_build_object(
    'conversationId', p_conversation_id,
    'fromUserId', v_from,
    'toUserId', p_agent_id,
    'changed', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_conversation_assignment(uuid, uuid, uuid, text, uuid, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_conversation_assignment(uuid, uuid, uuid, text, uuid, text, text, uuid) TO service_role;

-- ------------------------------------------------------------
-- 8. RPC unassign_conversation_atomic — desvincular con workload
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.unassign_conversation_atomic(
  p_conversation_id uuid,
  p_organization_id uuid,
  p_trigger text DEFAULT 'manual',
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conv public.conversations%ROWTYPE;
BEGIN
  SELECT * INTO v_conv
  FROM public.conversations
  WHERE id = p_conversation_id AND organization_id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversación no encontrada en la organización';
  END IF;

  IF v_conv.assigned_to IS NULL THEN
    RETURN jsonb_build_object('conversationId', p_conversation_id, 'changed', false);
  END IF;

  UPDATE public.conversations
  SET assigned_to = NULL,
      assigned_at = NULL,
      assignment_type = NULL,
      updated_at = now()
  WHERE id = p_conversation_id;

  PERFORM public.adjust_agent_workload(p_organization_id, v_conv.assigned_to, -1);

  INSERT INTO public.conversation_transfers (
    organization_id, conversation_id, from_user_id, to_user_id,
    reason, trigger_type, metadata
  ) VALUES (
    p_organization_id, p_conversation_id, v_conv.assigned_to, NULL,
    'Unassigned', p_trigger,
    jsonb_build_object('actorId', p_actor_id)
  );

  RETURN jsonb_build_object('conversationId', p_conversation_id, 'fromUserId', v_conv.assigned_to, 'changed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.unassign_conversation_atomic(uuid, uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unassign_conversation_atomic(uuid, uuid, text, uuid) TO service_role;
