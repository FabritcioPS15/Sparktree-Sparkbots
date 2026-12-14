-- ============================================================
-- FASE H1 — Tareas y Actividades persistentes (multi-tenant)
-- ============================================================
-- Crea organization_tasks y organization_activities con
-- organization_id como frontera de aislamiento.
--
-- NOTA: existen tablas legacy `tasks`/`activities` (schema_crm.sql,
-- migration 002) basadas en `tenant_id` que usa el módulo crm.service
-- en memoria. No se reutilizan: sus nombres colisionarían y su
-- aislamiento no está resuelto. Las nuevas tablas usan nombres
-- explícitos y organization_id.
--
-- Reversible: DROP TABLE organization_activities; DROP TABLE organization_tasks;
-- (Las FK impiden borrarlas si hay datos; el orden es activities primero).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.organization_tasks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  description text,
  type varchar(30) NOT NULL DEFAULT 'general'
    CHECK (type IN ('general', 'call', 'meeting', 'follow_up', 'email', 'other')),
  priority varchar(20) NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  assigned_to uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.crm_clients(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id uuid REFERENCES public.crm_deals(id) ON DELETE SET NULL,
  due_at timestamptz,
  completed_at timestamptz,
  completed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_tasks_org ON public.organization_tasks(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_tasks_assigned ON public.organization_tasks(organization_id, assigned_to);
CREATE INDEX IF NOT EXISTS idx_org_tasks_status ON public.organization_tasks(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_org_tasks_due ON public.organization_tasks(organization_id, due_at);
CREATE INDEX IF NOT EXISTS idx_org_tasks_contact ON public.organization_tasks(contact_id);
CREATE INDEX IF NOT EXISTS idx_org_tasks_conversation ON public.organization_tasks(conversation_id);
CREATE INDEX IF NOT EXISTS idx_org_tasks_deal ON public.organization_tasks(deal_id);
CREATE INDEX IF NOT EXISTS idx_org_tasks_created_by ON public.organization_tasks(created_by);

CREATE TABLE IF NOT EXISTS public.organization_activities (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  type varchar(30) NOT NULL DEFAULT 'note'
    CHECK (type IN ('call', 'meeting', 'follow_up', 'email', 'note', 'status_change', 'other')),
  title varchar(255) NOT NULL,
  description text,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.crm_clients(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id uuid REFERENCES public.crm_deals(id) ON DELETE SET NULL,
  task_id uuid REFERENCES public.organization_tasks(id) ON DELETE SET NULL,
  performed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_activities_org ON public.organization_activities(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_activities_contact ON public.organization_activities(contact_id);
CREATE INDEX IF NOT EXISTS idx_org_activities_client ON public.organization_activities(client_id);
CREATE INDEX IF NOT EXISTS idx_org_activities_conversation ON public.organization_activities(conversation_id);
CREATE INDEX IF NOT EXISTS idx_org_activities_deal ON public.organization_activities(deal_id);
CREATE INDEX IF NOT EXISTS idx_org_activities_task ON public.organization_activities(task_id);
CREATE INDEX IF NOT EXISTS idx_org_activities_performed_by ON public.organization_activities(performed_by);
CREATE INDEX IF NOT EXISTS idx_org_activities_occurred ON public.organization_activities(organization_id, occurred_at);

-- Las actividades son registro histórico: no se eliminan en cascada al
-- borrar la tarea (ON DELETE SET NULL ya configurado en task_id).
ALTER TABLE public.organization_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_activities ENABLE ROW LEVEL SECURITY;
