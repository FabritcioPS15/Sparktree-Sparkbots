-- ============================================================================
-- SCHEMA RECONSTRUIDO — Objetos que existen en la DB real pero NO estaban
-- versionados en ningún archivo .sql del repositorio.
--
-- Reconstruidos desde el código del backend (servicios que los consumen).
-- Ejecutar DESPUÉS de los schema_*.sql base y ANTES de las migraciones
-- numeradas (notifications debe existir antes de los índices de la 009).
--
-- CONTENIDO:
--   1. Extensión pgvector (requerida por match_documents / knowledge_chunks)
--   2. notifications            — centro de notificaciones (notification.service)
--   3. catalogs + catalog_items — módulo de catálogos (catalogs.routes)
--   4. tasks                    — tareas legacy leídas por workQueue.service
--   5. knowledge_chunks         — RAG node de automatización (knowledge.service)
--   6. rag_query_history        — historial RAG
--   7. whatsapp_kb_mappings     — mapeo WhatsApp ↔ base de conocimiento
--   8. match_documents()        — RPC pgvector (knowledge.service.ragQuery)
--   9. increment_template_usage() — RPC contadora (messageTemplates.service)
--  10. Tablas resumen de analítica — solo lectura desde analytics.routes;
--      las puebla un job externo (cron/edge function) no versionado.
-- ============================================================================

-- ─── 1. Extensiones ──────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ─── 2. notifications ────────────────────────────────────────────────────────
-- Centro de notificaciones in-app. Columnas usadas por notification.service:
--   insert: organization_id, user_id, channel, type, subject, content,
--           recipient, metadata, status, priority, delivered_at
--   lectura: organization_id, user_id (null = broadcast), type (categoría),
--            metadata->>scope/readAt/expiresAt/dedupeKey
--   índicesdedupe/expiry los crea la migración 009.
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  channel text NOT NULL DEFAULT 'in_app',
  type text NOT NULL DEFAULT 'general',
  subject text,
  content text,
  recipient text,
  metadata jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'delivered',
  priority text NOT NULL DEFAULT 'normal',
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_org_created
  ON public.notifications (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_org_user
  ON public.notifications (organization_id, user_id);

-- ─── 3. catalogs + catalog_items ─────────────────────────────────────────────
-- Módulo /api/catalogs (catalogs.routes.ts). Items cuelgan del catálogo;
-- el frontend los recibe como `items` vía embed catalog_items(*).
CREATE TABLE IF NOT EXISTS public.catalogs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalogs_organization_id
  ON public.catalogs (organization_id);

CREATE TABLE IF NOT EXISTS public.catalog_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  catalog_id uuid NOT NULL REFERENCES public.catalogs(id) ON DELETE CASCADE,
  title text,
  description text,
  price numeric(15, 2),
  url text,
  media_type text DEFAULT 'image',
  media_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_catalog_id
  ON public.catalog_items (catalog_id);

-- Bucket de Supabase Storage usado por POST /api/catalogs/upload
INSERT INTO storage.buckets (id, name, public)
VALUES ('catalogs', 'catalogs', true)
ON CONFLICT (id) DO NOTHING;

-- ─── 4. tasks ────────────────────────────────────────────────────────────────
-- workQueue.service lee `tasks` con columnas de organización
-- (organization_id, assigned_to, created_by, due_at, conversation_id,
-- contact_id). La tabla legacy de schema_crm.sql usa tenant_id y NO es
-- compatible; esta es la variante multi-tenant real.
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  type text DEFAULT 'task',
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent', 'normal')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  due_at timestamptz,
  completed_at timestamptz,
  assigned_to uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.crm_clients(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id uuid REFERENCES public.crm_deals(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_org ON public.tasks (organization_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON public.tasks (organization_id, assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON public.tasks (organization_id, due_at);

-- ─── 5-7. RAG / knowledge (servicio legacy usado por el nodo RAG de flujos) ──
-- OJO: knowledge_bases/knowledge_documents ya existen (schema_modules.sql,
-- organization_id). El servicio knowledge/knowledge.service.ts es el flujo
-- antiguo basado en tenant_id + embeddings pgvector; se recrean sus tablas
-- satélite para que el nodo RAG de automatización no falle.
CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id uuid NOT NULL REFERENCES public.knowledge_documents(id) ON DELETE CASCADE,
  knowledge_base_id uuid NOT NULL REFERENCES public.knowledge_bases(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL DEFAULT 0,
  content text NOT NULL,
  embedding vector(1536),
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_kb
  ON public.knowledge_chunks (knowledge_base_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding
  ON public.knowledge_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

CREATE TABLE IF NOT EXISTS public.rag_query_history (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid,
  conversation_id uuid,
  knowledge_base_id uuid,
  query text NOT NULL,
  retrieved_chunks integer DEFAULT 0,
  response_generated boolean DEFAULT false,
  latency_ms integer,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rag_query_history_kb
  ON public.rag_query_history (knowledge_base_id);

CREATE TABLE IF NOT EXISTS public.whatsapp_kb_mappings (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  knowledge_base_id uuid NOT NULL REFERENCES public.knowledge_bases(id) ON DELETE CASCADE,
  is_default boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_kb_mappings_unique
    UNIQUE (whatsapp_connection_id, knowledge_base_id)
);

-- ─── 8. match_documents() — RPC pgvector ─────────────────────────────────────
-- Llamada por knowledge.service.search() con:
--   query_embedding vector, knowledge_base_id uuid,
--   match_threshold float, match_count int
-- NOTA: no se usa RETURNS TABLE porque el parámetro knowledge_base_id
-- colisionaría con una columna OUT del mismo nombre (error 42P13).
-- SETOF jsonb devuelve las mismas claves que espera el backend.
CREATE OR REPLACE FUNCTION public.match_documents(
  query_embedding vector(1536),
  knowledge_base_id uuid,
  match_threshold float DEFAULT 0.7,
  match_count int DEFAULT 5
)
RETURNS SETOF jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  kb uuid := knowledge_base_id;
BEGIN
  RETURN QUERY
  SELECT jsonb_build_object(
    'id', kc.id,
    'document_id', kc.document_id,
    'knowledge_base_id', kc.knowledge_base_id,
    'chunk_index', kc.chunk_index,
    'content', kc.content,
    'embedding', kc.embedding,
    'metadata', kc.metadata,
    'created_at', kc.created_at,
    'similarity', (1 - (kc.embedding <=> query_embedding))::float
  )
  FROM public.knowledge_chunks kc
  WHERE kc.knowledge_base_id = kb
    AND kc.embedding IS NOT NULL
    AND (1 - (kc.embedding <=> query_embedding)) > match_threshold
  ORDER BY kc.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- ─── 9. increment_template_usage() — RPC contadora ───────────────────────────
-- Llamada por messageTemplates.service.incrementUsage({ template_id }).
-- El servicio tiene fallback manual si la función no existe.
CREATE OR REPLACE FUNCTION public.increment_template_usage(template_id uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.message_templates
  SET usage_count = COALESCE(usage_count, 0) + 1,
      last_used_at = now(),
      updated_at = now()
  WHERE id = template_id;
END;
$$;

-- ─── 10. Tablas resumen de analítica ─────────────────────────────────────────
-- Solo se LEEN desde analytics.routes (orden por semana/dia/hora).
-- Las puebla un proceso externo no versionado en el repo (cron/Edge Function);
-- en una instalación nueva quedan vacías y el dashboard usa sus fallbacks.
CREATE TABLE IF NOT EXISTS public.weekly_flow_summary (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  semana date NOT NULL,
  total_ejecuciones integer NOT NULL DEFAULT 0,
  completados integer NOT NULL DEFAULT 0,
  tasa_exito numeric(5, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT weekly_flow_summary_unique UNIQUE (organization_id, semana)
);

CREATE TABLE IF NOT EXISTS public.daily_flow_summary (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  dia date NOT NULL,
  total_ejecuciones integer NOT NULL DEFAULT 0,
  completados integer NOT NULL DEFAULT 0,
  flujos_unicos integer NOT NULL DEFAULT 0,
  interacciones integer NOT NULL DEFAULT 0,
  usuarios_unicos integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_flow_summary_unique UNIQUE (organization_id, dia)
);

CREATE TABLE IF NOT EXISTS public.hourly_activity (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  hora integer NOT NULL CHECK (hora >= 0 AND hora <= 23),
  ejecuciones integer NOT NULL DEFAULT 0,
  dias_activos integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hourly_activity_unique UNIQUE (organization_id, hora)
);

CREATE TABLE IF NOT EXISTS public.top_flows_weekly (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  semana date NOT NULL,
  flow_id uuid,
  flow_name text,
  ejecuciones_semana integer NOT NULL DEFAULT 0,
  completados_semana integer NOT NULL DEFAULT 0,
  tasa_exito_semana numeric(5, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_weekly_flow_summary_org
  ON public.weekly_flow_summary (organization_id, semana DESC);
CREATE INDEX IF NOT EXISTS idx_daily_flow_summary_org
  ON public.daily_flow_summary (organization_id, dia DESC);
CREATE INDEX IF NOT EXISTS idx_hourly_activity_org
  ON public.hourly_activity (organization_id, hora);
CREATE INDEX IF NOT EXISTS idx_top_flows_weekly_org
  ON public.top_flows_weekly (organization_id, semana DESC, ejecuciones_semana DESC);
