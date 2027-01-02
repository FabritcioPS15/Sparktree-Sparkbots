-- ============================================================================
-- SPARKTREE SPARKBOTS — INSTALACIÓN COMPLETA DESDE CERO
-- Base de datos única (esquema public) para Supabase / PostgreSQL 15+
--
-- ORDEN DE SECCIÓN:
--   1. schema.sql                    — núcleo (organizations, users, contacts,
--                                    conversations, messages, flows, analytics)
--   2. schema_session_persistence    — whatsapp_sessions (versión completa)
--   3. schema_fixes                  — crm_clients, crm_deals, cols organizations
--   4. schema_modules                — knowledge_*, billing, ai_provider_configs
--   5. schema_multiplatform          — platform_connections + columnas platform_*
--   6. schema_multiagent             — departments, assignment_rules, internal_notes
--   7. schema_operations             — quotes, orders, calendar, promotions
--   8. schema_reminders              — reminders
--   9. schema_message_templates      — message_templates
--  10. schema_audit                  — audit_logs
--  11. schema_reconstructed         — objetos que solo existían en la DB real
--  12. migrations 003-024           — campañas, memberships, invitaciones,
--                                    tasks/activities, assignment engine, SLA,
--                                    notif prefs, CSAT, AI assistant, announcements,
--                                    internal notes collab, navigation prefs,
--                                    business profile + organization modules
--  13. add_*.sql + ajuste final     — whatsapp_cloud checks, image_base64,
--                                    meta templates en reminders
--
-- EXCLUIDOS (arquitectura legacy tenant_id, incompatible con organizations):
--   schema_ai, schema_analytics, schema_automation, schema_billing, schema_crm,
--   schema_notifications, schema_public_api, schema_rbac, schema_webhooks,
--   install_complete.sql, seed_data.sql,
--   migrations/001_create_master_database.sql, migrations/002_create_tenant_database.sql
--
-- NOTAS:
--   - Idempotente en su mayor parte (IF NOT EXISTS / OR REPLACE / ON CONFLICT).
--   - Requiere extensiones uuid-ossp, pgcrypto y vector (pgvector).
--   - Los archivos 006/007 insertan en storage.buckets → Supabase.
--   - Las tablas resumen de analítica (sección 11) las puebla un job externo.
-- ============================================================================


-- >>>>>> FILE: schema.sql >>>>>>

-- ========================================
-- SPARKTREE SAAS DATABASE SCHEMA
-- ========================================
-- Sistema multitenant para gestión de chatbots WhatsApp

-- Extensiones necesarias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ========================================
-- TABLA PRINCIPAL: ORGANIZACIONES
-- ========================================
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL DEFAULT 'My Organization',
  whatsapp_phone_number_id text,
  whatsapp_access_token text,
  whatsapp_verify_token text,
  plan text DEFAULT 'free' CHECK (plan IN ('free', 'basic', 'pro', 'enterprise')),
  max_whatsapp_connections integer DEFAULT 2,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- TABLA DE USUARIOS
-- ========================================
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  name text,
  full_name text,
  role text DEFAULT 'agent' CHECK (role IN ('super_admin', 'admin', 'staff', 'empresa', 'agent')),
  avatar_url text,
  password_hash text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- TABLA DE CONEXIONES WHATSAPP
-- ========================================
CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  phone_number text UNIQUE,
  status text DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected', 'connecting')),
  qr_code text,
  last_connected_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  
  -- Constraint para limitar conexiones por organización
  CONSTRAINT unique_org_phone UNIQUE (organization_id, phone_number)
);

-- ========================================
-- TABLA DE CONTACTOS
-- ========================================
CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  phone_number text NOT NULL,
  profile_name text,
  bot_state text DEFAULT 'main_menu',
  custom_attributes jsonb DEFAULT '{}',
  last_active_at timestamp with time zone DEFAULT now(),
  created_at timestamp with time zone DEFAULT now(),
  profile_picture text,
  
  -- Unique por organización y número de teléfono
  CONSTRAINT unique_org_contact UNIQUE (organization_id, phone_number)
);

-- ========================================
-- TABLA DE CONVERSACIONES
-- ========================================
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  status text DEFAULT 'open' CHECK (status IN ('open', 'closed', 'archived')),
  last_message_at timestamp with time zone DEFAULT now(),
  tags text[] DEFAULT '{}',
  is_potential boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- TABLA DE MENSAJES
-- ========================================
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  type text NOT NULL DEFAULT 'text' CHECK (type IN ('text', 'image', 'audio', 'video', 'document', 'location', 'contact')),
  content text,
  media_url text,
  status text DEFAULT 'sent' CHECK (status IN ('pending', 'sent', 'delivered', 'read', 'failed')),
  whatsapp_message_id text,
  created_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- TABLA DE FLOWS (CHATBOTS)
-- ========================================
CREATE TABLE IF NOT EXISTS public.flows (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'New Flow',
  description text DEFAULT '',
  nodes jsonb DEFAULT '[]',
  edges jsonb DEFAULT '[]',
  triggers jsonb DEFAULT '[]',
  is_active boolean DEFAULT true,
  is_default boolean DEFAULT false,
  status text DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'inactive', 'archived')),
  version text DEFAULT '1.0.0',
  category text DEFAULT 'other' CHECK (category IN ('sales', 'support', 'marketing', 'onboarding', 'other')),
  bot_mode text DEFAULT 'general_response',
  fallback_message text DEFAULT 'Lo siento, no entiendo tu mensaje. ¿En qué puedo ayudarte?',
  metrics jsonb DEFAULT '{"satisfaction": 0, "conversations": 0, "completionRate": 0, "avgResponseTime": 0}',
  assigned_to uuid REFERENCES public.users(id),
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- TABLA DE ASIGNACIONES DE FLOWS
-- ========================================
CREATE TABLE IF NOT EXISTS public.flow_assignments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  flow_id uuid NOT NULL REFERENCES public.flows(id) ON DELETE CASCADE,
  whatsapp_connection_id uuid NOT NULL REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  
  -- Constraint para evitar asignaciones duplicadas
  CONSTRAINT unique_flow_connection UNIQUE (flow_id, whatsapp_connection_id)
);

-- ========================================
-- TABLA DE EJECUCIONES DE FLOWS
-- ========================================
CREATE TABLE IF NOT EXISTS public.flow_executions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  flow_id uuid NOT NULL REFERENCES public.flows(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  trigger_word text,
  status text DEFAULT 'started' CHECK (status IN ('started', 'completed', 'failed', 'abandoned')),
  metadata jsonb DEFAULT '{}',
  executed_at timestamp with time zone DEFAULT now(),
  completed_at timestamp with time zone
);

-- ========================================
-- TABLA DE ANALÍTICAS
-- ========================================
CREATE TABLE IF NOT EXISTS public.analytics (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  messages_sent integer DEFAULT 0,
  messages_received integer DEFAULT 0,
  new_contacts integer DEFAULT 0,
  active_conversations integer DEFAULT 0,
  flow_executions integer DEFAULT 0,
  average_response_time integer DEFAULT 0, -- en segundos
  satisfaction_score decimal(3,2) DEFAULT 0.00, -- 0.00 a 5.00
  created_at timestamp with time zone DEFAULT now(),
  
  -- Constraint para evitar duplicados por organización y fecha
  CONSTRAINT unique_org_date UNIQUE (organization_id, date)
);

-- ========================================
-- ÍNDICES PARA MEJORAR RENDIMIENTO
-- ========================================

-- Índices para búsquedas rápidas
CREATE INDEX IF NOT EXISTS idx_users_organization_id ON public.users(organization_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);

CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_org_id ON public.whatsapp_connections(organization_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_status ON public.whatsapp_connections(status);
CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_phone ON public.whatsapp_connections(phone_number);

CREATE INDEX IF NOT EXISTS idx_contacts_org_id ON public.contacts(organization_id);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON public.contacts(phone_number);
CREATE INDEX IF NOT EXISTS idx_contacts_last_active ON public.contacts(last_active_at);

CREATE INDEX IF NOT EXISTS idx_conversations_org_id ON public.conversations(organization_id);
CREATE INDEX IF NOT EXISTS idx_conversations_contact_id ON public.conversations(contact_id);
CREATE INDEX IF NOT EXISTS idx_conversations_status ON public.conversations(status);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message ON public.conversations(last_message_at);

CREATE INDEX IF NOT EXISTS idx_messages_org_id ON public.messages(organization_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_contact_id ON public.messages(contact_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(created_at);
CREATE INDEX IF NOT EXISTS idx_messages_direction ON public.messages(direction);

CREATE INDEX IF NOT EXISTS idx_flows_org_id ON public.flows(organization_id);
CREATE INDEX IF NOT EXISTS idx_flows_status ON public.flows(status);
CREATE INDEX IF NOT EXISTS idx_flows_is_active ON public.flows(is_active);

CREATE INDEX IF NOT EXISTS idx_flow_executions_org_id ON public.flow_executions(organization_id);
CREATE INDEX IF NOT EXISTS idx_flow_executions_flow_id ON public.flow_executions(flow_id);
CREATE INDEX IF NOT EXISTS idx_flow_executions_contact_id ON public.flow_executions(contact_id);
CREATE INDEX IF NOT EXISTS idx_flow_executions_executed_at ON public.flow_executions(executed_at);

CREATE INDEX IF NOT EXISTS idx_analytics_org_id ON public.analytics(organization_id);
CREATE INDEX IF NOT EXISTS idx_analytics_date ON public.analytics(date);
CREATE INDEX IF NOT EXISTS idx_analytics_org_date ON public.analytics(organization_id, date);

-- Índices compuestos para las consultas calientes (filtro por org + rango/orden)
CREATE INDEX IF NOT EXISTS idx_messages_org_created ON public.messages(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_org_contact ON public.messages(organization_id, contact_id);
CREATE INDEX IF NOT EXISTS idx_conversations_org_last ON public.conversations(organization_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_is_potential ON public.conversations(organization_id, is_potential) WHERE is_potential = TRUE;
CREATE INDEX IF NOT EXISTS idx_contacts_org_created ON public.contacts(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contacts_org_last_active ON public.contacts(organization_id, last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_flow_exec_org_executed ON public.flow_executions(organization_id, executed_at);

-- Índice compuesto para CRM (tabla puede crearse en schema_crm.sql / dashboard)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'crm_clients') THEN
    CREATE INDEX IF NOT EXISTS idx_crm_clients_org_created ON public.crm_clients(organization_id, created_at DESC);
  END IF;
END $$;

-- ========================================
-- DATOS INICIALES (DEMO) — DESHABILITADOS
-- ========================================
-- Los inserts originales usaban ids '1','2','3' que no son UUID válidos
-- (las PKs son uuid) y abortaban cualquier instalación desde cero.
-- Datos de prueba opcionales en: seed_data.sql / database/seeds/
--
-- INSERT INTO public.organizations (id, name, plan, max_whatsapp_connections) VALUES
--   ('1', 'Sparktree Admin', 'enterprise', 5),
--   ('2', 'Empresa Demo S.A.', 'basic', 2)
-- ON CONFLICT (id) DO NOTHING;
--
-- INSERT INTO public.users (id, organization_id, email, full_name, role, password_hash) VALUES
--   ('1', '1', 'admin+fabpsandoval@gmail.com', 'Super Administrador', 'super_admin', 'hashed_password_placeholder'),
--   ('2', '1', 'staff+fabpsandoval@gmail.com', 'Administrador Staff', 'staff', 'hashed_password_placeholder'),
--   ('3', '2', 'empresa@demo.com', 'Empresa Demo S.A.', 'empresa', 'hashed_password_placeholder')
-- ON CONFLICT (id) DO NOTHING;
--
-- INSERT INTO public.whatsapp_connections (id, organization_id, user_id, display_name, phone_number, status, last_connected_at) VALUES
--   ('1', '2', '3', 'Número Principal', '+5491112345678', 'connected', '2024-03-17T08:00:00Z'),
--   ('2', '2', '3', 'Número Secundario', '+5491187654321', 'disconnected', NULL),
--   ('3', '1', '1', 'Soporte Cliente', '+5491155556666', 'connected', '2024-03-16T15:30:00Z')
-- ON CONFLICT (id) DO NOTHING;

-- ========================================
-- COMENTARIOS FINALES
-- ========================================

-- Este esquema soporta:
-- 1. Multitenant (múltiples organizaciones)
-- 2. Múltiples conexiones WhatsApp por organización (configurable)
-- 3. Chatbots con flows personalizables
-- 4. Analíticas y métricas
-- 5. Gestión completa de conversaciones
-- 6. Seguridad y restricciones de integridad

-- Para ejecutar este script:
-- psql -U your_user -d your_database -f schema.sql

-- >>>>>> FILE: schema_session_persistence.sql >>>>>>

-- ========================================
-- WHATSAPP SESSION PERSISTENCE SCHEMA
-- ========================================
-- This schema enables storing WhatsApp session data in the database
-- instead of local files, enabling automatic session restoration and
-- containerized deployments without state dependencies.

-- ========================================
-- TABLE: WHATSAPP SESSIONS
-- ========================================
-- Stores authentication credentials and session data for WhatsApp connections
CREATE TABLE IF NOT EXISTS public.whatsapp_sessions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  whatsapp_connection_id uuid NOT NULL UNIQUE REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  
  -- Session credentials (encrypted or base64 encoded)
  auth_state jsonb NOT NULL DEFAULT '{}',
  
  -- Session metadata
  user_jid text, -- WhatsApp JID of the connected user
  phone_number text,
  device_id text,
  
  -- Session status
  is_active boolean DEFAULT false,
  last_restored_at timestamp with time zone,
  expires_at timestamp with time zone,
  
  -- Timestamps
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  
  -- Constraints
  CONSTRAINT unique_connection_session UNIQUE (whatsapp_connection_id)
);

-- ========================================
-- INDEXES FOR PERFORMANCE
-- ========================================
CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_connection_id ON public.whatsapp_sessions(whatsapp_connection_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_organization_id ON public.whatsapp_sessions(organization_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_is_active ON public.whatsapp_sessions(is_active);
CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_expires_at ON public.whatsapp_sessions(expires_at);

-- ========================================
-- FUNCTION: UPDATE UPDATED_AT TIMESTAMP
-- ========================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- ========================================
-- TRIGGER: AUTO-UPDATE UPDATED_AT
-- ========================================
CREATE TRIGGER update_whatsapp_sessions_updated_at
  BEFORE UPDATE ON public.whatsapp_sessions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ========================================
-- COMMENTS
-- ========================================
COMMENT ON TABLE public.whatsapp_sessions IS 'Stores WhatsApp session credentials for automatic restoration';
COMMENT ON COLUMN public.whatsapp_sessions.auth_state IS 'JSON object containing Baileys auth state (creds, keys, etc.)';
COMMENT ON COLUMN public.whatsapp_sessions.user_jid IS 'WhatsApp JID of the authenticated user';
COMMENT ON COLUMN public.whatsapp_sessions.is_active IS 'Whether the session is currently active and connected';
COMMENT ON COLUMN public.whatsapp_sessions.last_restored_at IS 'Timestamp when the session was last restored from storage';

-- >>>>>> FILE: schema_fixes.sql >>>>>>

-- ============================================================
-- SPARKTREE SAAS - CORRECCIONES DE ESQUEMA
-- Aplica en Supabase SQL Editor (o con psql en la base de datos)
-- Contenido:
--   1. Tabla whatsapp_sessions            (sesiones de WhatsApp)
--   2. Tabla crm_clients                  (CRM - clientes)
--   3. Tabla crm_deals                    (CRM - negocios)
--   4. Columnas faltantes en organizations (notificaciones / pagos)
-- ============================================================

-- 1. Sesiones de WhatsApp (usada por sessionPersistenceService y /api/qr/logout)
CREATE TABLE IF NOT EXISTS public.whatsapp_sessions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  whatsapp_connection_id uuid NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  auth_state jsonb NOT NULL,
  user_jid text,
  phone_number text,
  device_id text,
  is_active boolean DEFAULT true,
  last_restored_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_connection_id
  ON public.whatsapp_sessions(whatsapp_connection_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_organization_id
  ON public.whatsapp_sessions(organization_id);

-- 2. Clientes CRM (usada por /api/crm/clients)
CREATE TABLE IF NOT EXISTS public.crm_clients (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  company text,
  status text DEFAULT 'lead' CHECK (status IN ('lead', 'prospect', 'customer', 'churned')),
  source text DEFAULT 'manual',
  notes text,
  assigned_to uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_clients_organization_id ON public.crm_clients(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_clients_status ON public.crm_clients(status);

-- 3. Negocios CRM (usada por /api/crm/deals, /api/crm/pipeline, /api/crm/dashboard)
CREATE TABLE IF NOT EXISTS public.crm_deals (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.crm_clients(id) ON DELETE CASCADE,
  name text NOT NULL,
  value numeric(15, 2) DEFAULT 0,
  stage text DEFAULT 'prospecting'
    CHECK (stage IN ('prospecting', 'qualification', 'proposal', 'negotiation', 'closed_won', 'closed_lost')),
  probability integer DEFAULT 10 CHECK (probability >= 0 AND probability <= 100),
  expected_close_date date,
  assigned_to uuid REFERENCES public.users(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_deals_organization_id ON public.crm_deals(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_client_id ON public.crm_deals(client_id);
CREATE INDEX IF NOT EXISTS idx_crm_deals_stage ON public.crm_deals(stage);

-- 4. Columnas faltantes en organizations
--    (usadas por /api/admin/organizations/notifications, updateOrganizationPayment,
--     updateOrganizationNotification y el módulo superadmin)
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'paid';
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS admin_notification text;
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS show_overdue_popup boolean DEFAULT false;

-- ============================================================
-- FIN DE MIGRACIÓN
-- ============================================================

-- >>>>>> FILE: schema_modules.sql >>>>>>

-- ============================================================
-- SPARKTREE SAAS - ESQUEMA DE MÓDULOS (Knowledge / Billing / AI)
-- Aplica en Supabase SQL Editor (o con psql en la base de datos)
-- Contenido:
--   1. Tabla knowledge_bases            (Knowledge - bases de conocimiento)
--   2. Tabla knowledge_documents        (Knowledge - documentos)
--   3. Tablas de billing (plans, subscriptions, invoices,
--      invoice_items, payment_methods, usage)
--   4. Tabla ai_provider_configs        (AI - config de proveedores)
-- Adaptado al modelo real: usa organizations (no tenants)
-- ============================================================

-- 1. Bases de conocimiento (usada por /api/knowledge/bases)
CREATE TABLE IF NOT EXISTS public.knowledge_bases (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  chunk_size integer DEFAULT 500,
  chunk_overlap integer DEFAULT 50,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_bases_organization_id
  ON public.knowledge_bases(organization_id);

-- 2. Documentos de conocimiento (usada por /api/knowledge/bases/:id/documents)
CREATE TABLE IF NOT EXISTS public.knowledge_documents (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  knowledge_base_id uuid NOT NULL REFERENCES public.knowledge_bases(id) ON DELETE CASCADE,
  title text NOT NULL,
  type text DEFAULT 'text' CHECK (type IN ('text', 'url', 'file')),
  content text,
  url text,
  status text DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'error')),
  chunk_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_documents_base_id
  ON public.knowledge_documents(knowledge_base_id);

-- 3. Billing - Planes (usada por /api/billing/plans)
CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name varchar(255) NOT NULL,
  type varchar(50) NOT NULL CHECK (type IN ('free', 'starter', 'professional', 'enterprise')),
  price numeric(10, 2) NOT NULL DEFAULT 0,
  currency varchar(3) NOT NULL DEFAULT 'USD',
  cycle varchar(20) NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('monthly', 'yearly')),
  features text[] NOT NULL DEFAULT '{}',
  limits jsonb NOT NULL DEFAULT '{}',
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_plans_type ON public.plans(type);
CREATE INDEX IF NOT EXISTS idx_plans_is_active ON public.plans(is_active);

-- 3.1 Billing - Suscripciones (usada por /api/billing/subscriptions)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id),
  status varchar(50) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'trialing', 'past_due', 'cancelled', 'unpaid')),
  cycle varchar(20) NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('monthly', 'yearly')),
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL,
  trial_ends_at timestamptz,
  cancel_at_period_end boolean DEFAULT false,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_org_id ON public.subscriptions(organization_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_plan_id ON public.subscriptions(plan_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);

-- 3.2 Billing - Facturas (usada por /api/billing/invoices)
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id),
  number varchar(255) NOT NULL UNIQUE,
  status varchar(50) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending', 'paid', 'failed', 'cancelled')),
  amount numeric(10, 2) NOT NULL DEFAULT 0,
  currency varchar(3) NOT NULL DEFAULT 'USD',
  due_date timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoices_org_id ON public.invoices(organization_id);
CREATE INDEX IF NOT EXISTS idx_invoices_subscription_id ON public.invoices(subscription_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);

-- 3.3 Billing - Items de factura
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  unit_price numeric(10, 2) NOT NULL DEFAULT 0,
  amount numeric(10, 2) NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON public.invoice_items(invoice_id);

-- 3.4 Billing - Métodos de pago (usada por /api/billing/payment-methods)
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  type varchar(50) NOT NULL DEFAULT 'card' CHECK (type IN ('card', 'bank_account', 'paypal')),
  provider varchar(50) NOT NULL DEFAULT 'manual',
  provider_customer_id text,
  provider_payment_method_id text,
  is_default boolean DEFAULT false,
  last4 varchar(4),
  expiry_month integer,
  expiry_year integer,
  brand varchar(50),
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_org_id ON public.payment_methods(organization_id);

-- 3.5 Billing - Uso (usada por /api/billing/usage)
CREATE TABLE IF NOT EXISTS public.usage (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id),
  period_start timestamptz NOT NULL DEFAULT now(),
  period_end timestamptz NOT NULL DEFAULT now(),
  metrics jsonb NOT NULL DEFAULT '{}',
  calculated_cost numeric(10, 2) DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_org_id ON public.usage(organization_id);
CREATE INDEX IF NOT EXISTS idx_usage_subscription_id ON public.usage(subscription_id);

-- 4. AI - Config de proveedores (usada por /api/ai/providers)
CREATE TABLE IF NOT EXISTS public.ai_provider_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider varchar(50) NOT NULL CHECK (provider IN ('openai', 'anthropic', 'llama')),
  api_key text NOT NULL,
  default_model varchar(255) NOT NULL,
  base_url text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (organization_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_ai_provider_configs_org_id ON public.ai_provider_configs(organization_id);
ALTER TABLE public.ai_provider_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_provider_configs FROM anon, authenticated;

-- Configuración global de IA (solo super_admin; runtime compartido por organizaciones).
CREATE TABLE IF NOT EXISTS public.platform_ai_provider_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  provider varchar(50) NOT NULL CHECK (provider IN ('openai', 'anthropic', 'llama', 'local')),
  api_key text NOT NULL,
  default_model varchar(255) NOT NULL,
  base_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider)
);

ALTER TABLE public.platform_ai_provider_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_ai_provider_configs FROM anon, authenticated;

-- 5. Seed inicial de planes (si la tabla estaba vacía)
INSERT INTO public.plans (name, type, price, currency, cycle, features, limits)
SELECT * FROM (VALUES
  ('Gratis', 'free', 0, 'USD', 'monthly', ARRAY['1 agente', '100 conversaciones/mes', '1 WhatsApp conectado'], '{"users": 1, "conversations": 100, "whatsappConnections": 1}'::jsonb),
  ('Starter', 'starter', 29.00, 'USD', 'monthly', ARRAY['3 agentes', '1,000 conversaciones/mes', '3 WhatsApp conectados', 'Soporte por email'], '{"users": 3, "conversations": 1000, "whatsappConnections": 3}'::jsonb),
  ('Professional', 'professional', 99.00, 'USD', 'monthly', ARRAY['10 agentes', '10,000 conversaciones/mes', '10 WhatsApp conectados', 'Base de conocimiento', 'Soporte prioritario'], '{"users": 10, "conversations": 10000, "whatsappConnections": 10}'::jsonb),
  ('Enterprise', 'enterprise', 299.00, 'USD', 'monthly', ARRAY['Ilimitados agentes', 'Conversaciones ilimitadas', 'Multiplataforma', 'Soporte dedicado', 'SLA 99.9%'], '{"users": -1, "conversations": -1, "whatsappConnections": 25}'::jsonb)
) AS v(name, type, price, currency, cycle, features, limits)
WHERE NOT EXISTS (SELECT 1 FROM public.plans);

-- ============================================================
-- FIN DE MIGRACIÓN
-- ============================================================

-- >>>>>> FILE: schema_multiplatform.sql >>>>>>

-- ========================================
-- MULTI-PLATFORM DATABASE SCHEMA MIGRATION
-- ========================================
-- Adds support for Telegram, Instagram, and TikTok

-- ========================================
-- GENERIC PLATFORM CONNECTIONS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.platform_connections (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  platform_type text NOT NULL CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'tiktok')),
  display_name text NOT NULL,
  platform_account_id text, -- e.g., phone number, bot username, instagram business id
  status text DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected', 'connecting', 'error')),
  config jsonb DEFAULT '{}', -- Platform-specific config (tokens, webhooks, etc.)
  last_connected_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  
  -- Constraint para limitar conexiones por organización y plataforma
  CONSTRAINT unique_org_platform_account UNIQUE (organization_id, platform_type, platform_account_id)
);

-- ========================================
-- UPDATE CONTACTS TABLE FOR MULTI-PLATFORM
-- ========================================
-- Add platform-specific identifier to contacts
ALTER TABLE public.contacts 
ADD COLUMN IF NOT EXISTS platform_type text DEFAULT 'whatsapp' CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'tiktok')),
ADD COLUMN IF NOT EXISTS platform_user_id text, -- e.g., telegram user_id, instagram igid
ADD COLUMN IF NOT EXISTS platform_connection_id uuid REFERENCES public.platform_connections(id) ON DELETE SET NULL;

-- ========================================
-- UPDATE CONVERSATIONS TABLE FOR MULTI-PLATFORM
-- ========================================
ALTER TABLE public.conversations
ADD COLUMN IF NOT EXISTS platform_type text DEFAULT 'whatsapp' CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'tiktok')),
ADD COLUMN IF NOT EXISTS platform_connection_id uuid REFERENCES public.platform_connections(id) ON DELETE SET NULL;

-- ========================================
-- UPDATE MESSAGES TABLE FOR MULTI-PLATFORM
-- ========================================
ALTER TABLE public.messages
ADD COLUMN IF NOT EXISTS platform_type text DEFAULT 'whatsapp' CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'tiktok')),
ADD COLUMN IF NOT EXISTS platform_connection_id uuid REFERENCES public.platform_connections(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS platform_message_id text; -- Platform-specific message ID

-- ========================================
-- UPDATE FLOW ASSIGNMENTS FOR MULTI-PLATFORM
-- ========================================
ALTER TABLE public.flow_assignments
ADD COLUMN IF NOT EXISTS platform_connection_id uuid REFERENCES public.platform_connections(id) ON DELETE CASCADE;

-- Drop old constraint and add new one for platform connections
ALTER TABLE public.flow_assignments
DROP CONSTRAINT IF EXISTS unique_flow_connection;

ALTER TABLE public.flow_assignments
ADD CONSTRAINT unique_flow_connection UNIQUE (flow_id, whatsapp_connection_id, platform_connection_id);

-- ========================================
-- UPDATE FLOW EXECUTIONS FOR MULTI-PLATFORM
-- ========================================
ALTER TABLE public.flow_executions
ADD COLUMN IF NOT EXISTS platform_type text DEFAULT 'whatsapp' CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'tiktok')),
ADD COLUMN IF NOT EXISTS platform_connection_id uuid REFERENCES public.platform_connections(id) ON DELETE SET NULL;

-- ========================================
-- UPDATE ANALYTICS FOR MULTI-PLATFORM
-- ========================================
ALTER TABLE public.analytics
ADD COLUMN IF NOT EXISTS platform_type text DEFAULT 'whatsapp' CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'tiktok')),
ADD COLUMN IF NOT EXISTS platform_connection_id uuid REFERENCES public.platform_connections(id) ON DELETE SET NULL;

-- ========================================
-- MIGRATE EXISTING WHATSAPP CONNECTIONS
-- ========================================
-- Migrate existing whatsapp_connections to platform_connections
INSERT INTO public.platform_connections (id, organization_id, user_id, platform_type, display_name, platform_account_id, status, last_connected_at, created_at, updated_at)
SELECT 
  id,
  organization_id,
  user_id,
  'whatsapp' as platform_type,
  display_name,
  phone_number as platform_account_id,
  status,
  last_connected_at,
  created_at,
  updated_at
FROM public.whatsapp_connections
ON CONFLICT (id) DO NOTHING;

-- Update contacts to reference platform connections
UPDATE public.contacts
SET platform_connection_id = whatsapp_connection_id,
    platform_type = 'whatsapp'
WHERE whatsapp_connection_id IS NOT NULL;

-- Update conversations to reference platform connections
UPDATE public.conversations
SET platform_connection_id = whatsapp_connection_id,
    platform_type = 'whatsapp'
WHERE whatsapp_connection_id IS NOT NULL;

-- Update messages to reference platform connections
UPDATE public.messages
SET platform_connection_id = whatsapp_connection_id,
    platform_type = 'whatsapp',
    platform_message_id = whatsapp_message_id
WHERE whatsapp_connection_id IS NOT NULL;

-- Update flow executions to reference platform connections
UPDATE public.flow_executions
SET platform_connection_id = whatsapp_connection_id,
    platform_type = 'whatsapp'
WHERE whatsapp_connection_id IS NOT NULL;

-- Update analytics to reference platform connections
UPDATE public.analytics
SET platform_connection_id = whatsapp_connection_id,
    platform_type = 'whatsapp'
WHERE whatsapp_connection_id IS NOT NULL;

-- ========================================
-- INDEXES FOR MULTI-PLATFORM
-- ========================================
CREATE INDEX IF NOT EXISTS idx_platform_connections_org_id ON public.platform_connections(organization_id);
CREATE INDEX IF NOT EXISTS idx_platform_connections_platform_type ON public.platform_connections(platform_type);
CREATE INDEX IF NOT EXISTS idx_platform_connections_status ON public.platform_connections(status);
CREATE INDEX IF NOT EXISTS idx_platform_connections_user_id ON public.platform_connections(user_id);

CREATE INDEX IF NOT EXISTS idx_contacts_platform_type ON public.contacts(platform_type);
CREATE INDEX IF NOT EXISTS idx_contacts_platform_user_id ON public.contacts(platform_user_id);
CREATE INDEX IF NOT EXISTS idx_contacts_platform_connection_id ON public.contacts(platform_connection_id);

CREATE INDEX IF NOT EXISTS idx_conversations_platform_type ON public.conversations(platform_type);
CREATE INDEX IF NOT EXISTS idx_conversations_platform_connection_id ON public.conversations(platform_connection_id);

CREATE INDEX IF NOT EXISTS idx_messages_platform_type ON public.messages(platform_type);
CREATE INDEX IF NOT EXISTS idx_messages_platform_connection_id ON public.messages(platform_connection_id);
CREATE INDEX IF NOT EXISTS idx_messages_platform_message_id ON public.messages(platform_message_id);

CREATE INDEX IF NOT EXISTS idx_flow_assignments_platform_connection_id ON public.flow_assignments(platform_connection_id);

CREATE INDEX IF NOT EXISTS idx_flow_executions_platform_type ON public.flow_executions(platform_type);
CREATE INDEX IF NOT EXISTS idx_flow_executions_platform_connection_id ON public.flow_executions(platform_connection_id);

CREATE INDEX IF NOT EXISTS idx_analytics_platform_type ON public.analytics(platform_type);
CREATE INDEX IF NOT EXISTS idx_analytics_platform_connection_id ON public.analytics(platform_connection_id);

-- ========================================
-- TELEGRAM-SPECIFIC TABLES
-- ========================================
CREATE TABLE IF NOT EXISTS public.telegram_bot_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  platform_connection_id uuid NOT NULL REFERENCES public.platform_connections(id) ON DELETE CASCADE,
  bot_token text NOT NULL,
  bot_username text NOT NULL,
  webhook_url text,
  allowed_updates jsonb DEFAULT '["message", "callback_query"]',
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- INSTAGRAM-SPECIFIC TABLES
-- ========================================
CREATE TABLE IF NOT EXISTS public.instagram_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  platform_connection_id uuid NOT NULL REFERENCES public.platform_connections(id) ON DELETE CASCADE,
  instagram_business_account_id text NOT NULL,
  facebook_page_id text NOT NULL,
  access_token text NOT NULL,
  webhook_verify_token text,
  webhook_url text,
  subscribed_fields jsonb DEFAULT '["messages", "messaging_postbacks"]',
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- TIKTOK-SPECIFIC TABLES
-- ========================================
CREATE TABLE IF NOT EXISTS public.tiktok_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  platform_connection_id uuid NOT NULL REFERENCES public.platform_connections(id) ON DELETE CASCADE,
  advertiser_id text,
  access_token text NOT NULL,
  refresh_token text,
  webhook_url text,
  webhook_secret text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- INDEXES FOR PLATFORM-SPECIFIC TABLES
-- ========================================
CREATE INDEX IF NOT EXISTS idx_telegram_bot_configs_platform_connection_id ON public.telegram_bot_configs(platform_connection_id);
CREATE INDEX IF NOT EXISTS idx_instagram_configs_platform_connection_id ON public.instagram_configs(platform_connection_id);
CREATE INDEX IF NOT EXISTS idx_tiktok_configs_platform_connection_id ON public.tiktok_configs(platform_connection_id);

-- ========================================
-- COMMENTS
-- ========================================
-- This migration enables multi-platform support while maintaining backward compatibility
-- with existing WhatsApp connections. The system can now handle:
-- - WhatsApp (existing)
-- - Telegram Bot API
-- - Instagram Graph API (Messaging)
-- - TikTok API (limited messaging support)

-- >>>>>> FILE: schema_multiagent.sql >>>>>>

-- ========================================
-- MULTI-AGENT AND ASSIGNMENT FEATURES
-- ========================================
-- Adds support for chat assignment, transfer, and internal notes

-- ========================================
-- UPDATE CONVERSATIONS TABLE FOR ASSIGNMENT
-- ========================================
ALTER TABLE public.conversations
ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.users(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS assigned_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS assignment_type text CHECK (assignment_type IN ('manual', 'round_robin', 'load_balance', 'auto')),
ADD COLUMN IF NOT EXISTS department text,
ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
ADD COLUMN IF NOT EXISTS is_transferred boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS transferred_from uuid REFERENCES public.users(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS transferred_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS transfer_reason text;

-- ========================================
-- INTERNAL NOTES TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.internal_notes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  note text NOT NULL,
  is_visible_to_all boolean DEFAULT false,
  -- H4 (migración 022): multi-entidad, hilos de un nivel y soft delete
  parent_id uuid REFERENCES public.internal_notes(id) ON DELETE CASCADE,
  entity_type text CHECK (entity_type IN ('conversation','contact','client','deal','task')) DEFAULT 'conversation',
  entity_id uuid,
  deleted_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- AGENT WORKLOAD TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.agent_workload (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  active_conversations integer DEFAULT 0,
  total_conversations_today integer DEFAULT 0,
  avg_response_time_seconds integer DEFAULT 0,
  last_assigned_at timestamp with time zone,
  is_online boolean DEFAULT true,
  is_available boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  
  CONSTRAINT unique_org_user UNIQUE (organization_id, user_id)
);

-- ========================================
-- DEPARTMENTS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  color text DEFAULT '#3B82F6',
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- DEPARTMENT MEMBERS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.department_members (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  is_manager boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  
  CONSTRAINT unique_dept_member UNIQUE (department_id, user_id)
);

-- ========================================
-- ASSIGNMENT RULES TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.assignment_rules (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  rule_type text NOT NULL CHECK (rule_type IN ('round_robin', 'load_balance', 'manual', 'priority', 'skill_based')),
  priority integer DEFAULT 0,
  conditions jsonb DEFAULT '{}',
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- CONVERSATION TRANSFERS LOG
-- ========================================
CREATE TABLE IF NOT EXISTS public.conversation_transfers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  from_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  to_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  to_department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  reason text,
  transferred_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- ADD FACEBOOK MESSENGER TO PLATFORM TYPE
-- ========================================
ALTER TABLE public.platform_connections
DROP CONSTRAINT IF EXISTS platform_connections_platform_type_check;

ALTER TABLE public.platform_connections
ADD CONSTRAINT platform_connections_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

ALTER TABLE public.contacts
DROP CONSTRAINT IF EXISTS contacts_platform_type_check;

ALTER TABLE public.contacts
ADD CONSTRAINT contacts_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

ALTER TABLE public.conversations
DROP CONSTRAINT IF EXISTS conversations_platform_type_check;

ALTER TABLE public.conversations
ADD CONSTRAINT conversations_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

ALTER TABLE public.messages
DROP CONSTRAINT IF EXISTS messages_platform_type_check;

ALTER TABLE public.messages
ADD CONSTRAINT messages_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

ALTER TABLE public.flow_executions
DROP CONSTRAINT IF EXISTS flow_executions_platform_type_check;

ALTER TABLE public.flow_executions
ADD CONSTRAINT flow_executions_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

ALTER TABLE public.analytics
DROP CONSTRAINT IF EXISTS analytics_platform_type_check;

ALTER TABLE public.analytics
ADD CONSTRAINT analytics_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

-- ========================================
-- FACEBOOK MESSENGER CONFIG TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.facebook_messenger_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  platform_connection_id uuid NOT NULL REFERENCES public.platform_connections(id) ON DELETE CASCADE,
  page_id text NOT NULL,
  page_access_token text NOT NULL,
  app_id text NOT NULL,
  app_secret text NOT NULL,
  webhook_verify_token text,
  webhook_url text,
  subscribed_fields jsonb DEFAULT '["messages", "messaging_postbacks"]',
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- MERCADO LIBRE CONFIG TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS public.mercadolibre_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  platform_connection_id uuid NOT NULL REFERENCES public.platform_connections(id) ON DELETE CASCADE,
  seller_id text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  app_id text NOT NULL,
  app_secret text NOT NULL,
  webhook_url text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- ========================================
-- INDEXES FOR NEW TABLES
-- ========================================
CREATE INDEX IF NOT EXISTS idx_conversations_assigned_to ON public.conversations(assigned_to);
CREATE INDEX IF NOT EXISTS idx_conversations_assignment_type ON public.conversations(assignment_type);
CREATE INDEX IF NOT EXISTS idx_conversations_department ON public.conversations(department);
CREATE INDEX IF NOT EXISTS idx_conversations_priority ON public.conversations(priority);
CREATE INDEX IF NOT EXISTS idx_conversations_is_transferred ON public.conversations(is_transferred);

CREATE INDEX IF NOT EXISTS idx_internal_notes_org_id ON public.internal_notes(organization_id);
CREATE INDEX IF NOT EXISTS idx_internal_notes_conversation_id ON public.internal_notes(conversation_id);
CREATE INDEX IF NOT EXISTS idx_internal_notes_user_id ON public.internal_notes(user_id);

CREATE INDEX IF NOT EXISTS idx_agent_workload_org_id ON public.agent_workload(organization_id);
CREATE INDEX IF NOT EXISTS idx_agent_workload_user_id ON public.agent_workload(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_workload_is_online ON public.agent_workload(is_online);
CREATE INDEX IF NOT EXISTS idx_agent_workload_is_available ON public.agent_workload(is_available);

CREATE INDEX IF NOT EXISTS idx_departments_org_id ON public.departments(organization_id);
CREATE INDEX IF NOT EXISTS idx_departments_is_active ON public.departments(is_active);

CREATE INDEX IF NOT EXISTS idx_department_members_dept_id ON public.department_members(department_id);
CREATE INDEX IF NOT EXISTS idx_department_members_user_id ON public.department_members(user_id);

CREATE INDEX IF NOT EXISTS idx_assignment_rules_org_id ON public.assignment_rules(organization_id);
CREATE INDEX IF NOT EXISTS idx_assignment_rules_rule_type ON public.assignment_rules(rule_type);
CREATE INDEX IF NOT EXISTS idx_assignment_rules_is_active ON public.assignment_rules(is_active);

CREATE INDEX IF NOT EXISTS idx_conversation_transfers_org_id ON public.conversation_transfers(organization_id);
CREATE INDEX IF NOT EXISTS idx_conversation_transfers_conversation_id ON public.conversation_transfers(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_transfers_from_user_id ON public.conversation_transfers(from_user_id);
CREATE INDEX IF NOT EXISTS idx_conversation_transfers_to_user_id ON public.conversation_transfers(to_user_id);

CREATE INDEX IF NOT EXISTS idx_facebook_messenger_configs_platform_connection_id ON public.facebook_messenger_configs(platform_connection_id);

CREATE INDEX IF NOT EXISTS idx_mercadolibre_configs_platform_connection_id ON public.mercadolibre_configs(platform_connection_id);

-- ========================================
-- COMMENTS
-- ========================================
-- This migration adds multi-agent features:
-- - Chat assignment (manual, round robin, load balance)
-- - Conversation transfers
-- - Internal notes
-- - Departments
-- - Agent workload tracking
-- - Assignment rules
-- - Facebook Messenger support
-- - Mercado Libre support

-- >>>>>> FILE: schema_operations.sql >>>>>>

-- Operations Module Schema
-- Tables for Calendar, Business Hours, Promotions, Quotes and Orders
-- All tables follow the multi-tenant pattern: organization_id + ON DELETE CASCADE

-- ============ Calendar Events ============
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  event_date date NOT NULL,
  time text,
  duration text,
  description text,
  attendees text,
  type text NOT NULL DEFAULT 'meeting' CHECK (type IN ('meeting', 'demo', 'webinar', 'review', 'call', 'other')),
  color text NOT NULL DEFAULT 'blue',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_org_id ON public.calendar_events(organization_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_org_date ON public.calendar_events(organization_id, event_date);

-- ============ Business Hours ============
CREATE TABLE IF NOT EXISTS public.business_hours (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  day text NOT NULL CHECK (day IN ('Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo')),
  open_time text NOT NULL,
  close_time text NOT NULL,
  auto_response text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_org_day UNIQUE (organization_id, day)
);

CREATE INDEX IF NOT EXISTS idx_business_hours_org_id ON public.business_hours(organization_id);

-- ============ Promotions ============
CREATE TABLE IF NOT EXISTS public.promotions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  discount numeric NOT NULL DEFAULT 0,
  type text NOT NULL DEFAULT 'percentage' CHECK (type IN ('percentage', 'fixed')),
  min_purchase numeric NOT NULL DEFAULT 0,
  usage_limit integer NOT NULL DEFAULT 0,
  used integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  expires_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promotions_org_id ON public.promotions(organization_id);
CREATE INDEX IF NOT EXISTS idx_promotions_org_status ON public.promotions(organization_id, status);

-- ============ Quotes ============
CREATE TABLE IF NOT EXISTS public.quotes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  number text NOT NULL,
  client_name text NOT NULL,
  client_email text,
  client_phone text,
  quote_date date NOT NULL DEFAULT CURRENT_DATE,
  expiry_date date NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'rejected', 'expired')),
  tax_rate numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  notes text,
  created_by text,
  history jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quotes_org_id ON public.quotes(organization_id);
CREATE INDEX IF NOT EXISTS idx_quotes_org_status ON public.quotes(organization_id, status);

-- ============ Quote Items ============
CREATE TABLE IF NOT EXISTS public.quote_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit_price numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quote_items_quote_id ON public.quote_items(quote_id);

-- ============ Orders ============
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer text NOT NULL,
  items integer NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'sent', 'delivered', 'cancelled')),
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  channel text NOT NULL DEFAULT 'WhatsApp',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_org_id ON public.orders(organization_id);
CREATE INDEX IF NOT EXISTS idx_orders_org_status ON public.orders(organization_id, status);

-- >>>>>> FILE: schema_reminders.sql >>>>>>

-- ============================================================
-- SPARKTREE SAAS - ESQUEMA DE RECORDATORIOS
-- Módulo para envío de mensajes automatizados a contactos
-- ============================================================

-- 1. Tabla principal de recordatorios
CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  message_template text NOT NULL,
  whatsapp_connection_id uuid,
  status varchar(50) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled', 'failed')),
  schedule_type varchar(50) NOT NULL DEFAULT 'now'
    CHECK (schedule_type IN ('now', 'once', 'recurring')),
  scheduled_at timestamptz,
  recurring_cron varchar(100),
  recurring_timezone varchar(100) DEFAULT 'America/Lima',
  delay_ms integer DEFAULT 6000,
  total integer DEFAULT 0,
  sent integer DEFAULT 0,
  failed integer DEFAULT 0,
  last_sent_at timestamptz,
  next_run_at timestamptz,
  image_base64 text,
  created_by uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminders_organization_id
  ON public.reminders(organization_id);
CREATE INDEX IF NOT EXISTS idx_reminders_status
  ON public.reminders(status);
CREATE INDEX IF NOT EXISTS idx_reminders_next_run
  ON public.reminders(next_run_at) WHERE status = 'scheduled';

-- 2. Contactos del recordatorio (base de datos aparte importada desde Excel)
CREATE TABLE IF NOT EXISTS public.reminder_contacts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  reminder_id uuid NOT NULL REFERENCES public.reminders(id) ON DELETE CASCADE,
  phone varchar(50) NOT NULL,
  variables jsonb DEFAULT '{}',
  status varchar(50) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  error_message text,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_contacts_reminder_id
  ON public.reminder_contacts(reminder_id);
CREATE INDEX IF NOT EXISTS idx_reminder_contacts_status
  ON public.reminder_contacts(status);

-- 3. Historial de envíos (cada ejecución del recordatorio)
CREATE TABLE IF NOT EXISTS public.reminder_logs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  reminder_id uuid NOT NULL REFERENCES public.reminders(id) ON DELETE CASCADE,
  total_sent integer DEFAULT 0,
  total_failed integer DEFAULT 0,
  started_at timestamptz DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_logs_reminder_id
  ON public.reminder_logs(reminder_id);

-- ============================================================
-- FIN DE MIGRACIÓN
-- ============================================================

-- >>>>>> FILE: schema_message_templates.sql >>>>>>

-- ============================================================
-- SPARKTREE SAAS - ESQUEMA DE PLANTILLAS DE MENSAJES
-- Plantillas reutilizables para campañas, recordatorios, etc.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.message_templates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  category varchar(100) NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'ventas', 'soporte', 'marketing', 'recordatorio', 'cobranza', 'otro')),
  content text NOT NULL,
  variables text[] NOT NULL DEFAULT '{}',
  usage_count integer NOT NULL DEFAULT 0,
  last_used_at timestamptz,
  is_active boolean DEFAULT true,
  created_by uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_message_templates_organization_id
  ON public.message_templates(organization_id);
CREATE INDEX IF NOT EXISTS idx_message_templates_category
  ON public.message_templates(category);

-- ============================================================
-- FIN DE MIGRACIÓN
-- ============================================================

-- >>>>>> FILE: schema_audit.sql >>>>>>

-- ============================================================
-- SPARKTREE SAAS - AUDITORÍA (audit_logs)
-- Aplica en Supabase SQL Editor (o con psql en la base de datos)
-- ============================================================

-- 1. Tabla de auditoría general por organización
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  user_email text,
  action text NOT NULL CHECK (action IN ('CREATE', 'REGISTER', 'UPDATE', 'DELETE', 'LOGIN', 'ASSIGN', 'UNASSIGN', 'TRANSFER', 'REACTIVATE_BOT', 'EXPORT', 'OTHER')),
  resource_type text,
  resource_id text,
  details text,
  ip text,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_organization_id ON public.audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON public.audit_logs(organization_id, created_at DESC);

-- ============================================================
-- FIN DE MIGRACIÓN
-- ============================================================
-- >>>>>> FILE: schema_reconstructed.sql >>>>>>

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

-- >>>>>> FILE: migrations/003_campaigns.sql >>>>>>

-- Migration 003: Campañas de mensajes masivos (carga Excel + WhatsApp)
-- Tabla de campañas y contactos de cada campaña

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.campaigns (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  message_template text NOT NULL,
  whatsapp_connection_id uuid REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'sending', 'paused', 'completed', 'cancelled')),
  delay_ms integer NOT NULL DEFAULT 3000,
  total integer NOT NULL DEFAULT 0,
  sent integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  started_at timestamp with time zone,
  finished_at timestamp with time zone,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campaign_contacts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  phone text NOT NULL,
  variables jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  error_message text,
  sent_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT unique_campaign_contact UNIQUE (campaign_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_campaigns_org ON public.campaigns(organization_id);
CREATE INDEX IF NOT EXISTS idx_campaign_contacts_campaign ON public.campaign_contacts(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_contacts_status ON public.campaign_contacts(campaign_id, status);

-- >>>>>> FILE: migrations/004_mm_api_events.sql >>>>>>

-- MM API for WhatsApp: registro de eventos de onboarding (account_update webhooks)
CREATE TABLE IF NOT EXISTS public.platform_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL DEFAULT 'whatsapp',
  event_type text NOT NULL,
  event_name text,
  waba_id text,
  owner_business_id text,
  ad_account_id text,
  raw_payload jsonb,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_webhook_events_received
  ON public.platform_webhook_events (received_at DESC);

-- >>>>>> FILE: migrations/005_campaigns_marketing_api.sql >>>>>>

-- MM API for WhatsApp: indicar si una campaña envía via /marketing_messages (marketing optimizado)
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS use_marketing_api boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.campaigns.use_marketing_api IS 'Enviar via MM API for WhatsApp (endpoint /marketing_messages) en lugar de Cloud API normal';

-- >>>>>> FILE: migrations/006_chat_media_storage.sql >>>>>>

-- Bucket para archivos (imágenes, videos, audios y documentos) recibidos por
-- WhatsApp. El backend también intenta crearlo automáticamente al subir el
-- primer archivo, pero este script deja el bucket listo en producción.
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-media', 'chat-media', true)
ON CONFLICT (id) DO NOTHING;

-- Acelera la búsqueda de mensajes al procesar "eliminar para todos".
CREATE INDEX IF NOT EXISTS idx_messages_whatsapp_message_id
  ON public.messages (whatsapp_message_id);

-- >>>>>> FILE: migrations/007_meta_messaging.sql >>>>>>

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_contact_identity
  ON public.contacts (organization_id, platform_type, platform_user_id)
  WHERE platform_type IN ('instagram', 'facebook_messenger')
    AND platform_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_message_provider_id
  ON public.messages (organization_id, platform_message_id)
  WHERE platform_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_instagram_config_connection
  ON public.instagram_configs (platform_connection_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_facebook_messenger_config_connection
  ON public.facebook_messenger_configs (platform_connection_id);

-- >>>>>> FILE: migrations/008_multi_tenant_memberships.sql >>>>>>

-- Migration 008: Multi-store memberships and white-label foundations
-- Review before applying. This migration does not modify existing users or plans.

CREATE TABLE IF NOT EXISTS public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'staff', 'agent')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  invited_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_members_unique_user_org UNIQUE (organization_id, user_id)
);

INSERT INTO public.organization_members (organization_id, user_id, role, status)
SELECT
  u.organization_id,
  u.id,
  CASE
    WHEN u.role IN ('admin', 'empresa', 'super_admin') THEN 'admin'
    WHEN u.role = 'staff' THEN 'staff'
    ELSE 'agent'
  END,
  'active'
FROM public.users u
WHERE u.organization_id IS NOT NULL
ON CONFLICT (organization_id, user_id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_organization_members_user_status
  ON public.organization_members(user_id, status);
CREATE INDEX IF NOT EXISTS idx_organization_members_org_role
  ON public.organization_members(organization_id, role);

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS primary_color text,
  ADD COLUMN IF NOT EXISTS secondary_color text,
  ADD COLUMN IF NOT EXISTS custom_domain text;

UPDATE public.organizations
SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'))
  || '-' || left(id::text, 8)
WHERE slug IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_slug_unique
  ON public.organizations(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_custom_domain_unique
  ON public.organizations(custom_domain) WHERE custom_domain IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_organization_members_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_organization_members_updated_at ON public.organization_members;
CREATE TRIGGER set_organization_members_updated_at
BEFORE UPDATE ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.set_organization_members_updated_at();

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

-- >>>>>> FILE: migrations/009_onboarding_invitations_notifications.sql >>>>>>

-- Migration 009: transactional store onboarding, invitations and notification indexes
-- Review before applying. Requires migration 008.

CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'staff', 'agent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  token_hash text NOT NULL UNIQUE,
  invited_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_invitations_unique_email UNIQUE (organization_id, email)
);

CREATE INDEX IF NOT EXISTS idx_organization_invitations_org_status
  ON public.organization_invitations(organization_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_user
  ON public.notifications(organization_id, user_id, (metadata->>'dedupeKey'))
  WHERE (metadata->>'dedupeKey') IS NOT NULL AND user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_category
  ON public.notifications(organization_id, type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_expiry
  ON public.notifications(organization_id, (metadata->>'expiresAt'))
  WHERE (metadata->>'expiresAt') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_methods_one_default
  ON public.payment_methods(organization_id)
  WHERE is_default = true;

CREATE OR REPLACE FUNCTION public.provision_organization(
  p_name text,
  p_slug text,
  p_owner_name text,
  p_owner_email text,
  p_password_hash text,
  p_plan_id uuid DEFAULT NULL,
  p_trial_days integer DEFAULT 14,
  p_logo_url text DEFAULT NULL,
  p_primary_color text DEFAULT NULL,
  p_secondary_color text DEFAULT NULL,
  p_custom_domain text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_organization_id uuid;
  v_user_id uuid;
  v_plan_id uuid;
  v_plan_type text;
  v_plan_cycle text;
  v_legacy_plan text;
  v_status text;
  v_end_date timestamptz;
  v_trial_ends_at timestamptz;
BEGIN
  IF length(trim(p_name)) < 2 OR length(p_name) > 120 THEN
    RAISE EXCEPTION 'Nombre de organización inválido';
  END IF;
  IF p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR length(p_slug) > 63 THEN
    RAISE EXCEPTION 'Slug inválido';
  END IF;
  IF length(trim(p_owner_name)) < 2 OR length(p_owner_name) > 120 THEN
    RAISE EXCEPTION 'Nombre del administrador inválido';
  END IF;
  IF p_owner_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(p_owner_email) > 254 THEN
    RAISE EXCEPTION 'Email inválido';
  END IF;
  IF length(p_password_hash) < 20 THEN
    RAISE EXCEPTION 'Hash de contraseña inválido';
  END IF;
  IF p_trial_days < 0 OR p_trial_days > 14 THEN
    RAISE EXCEPTION 'Período de prueba inválido';
  END IF;
  IF p_custom_domain IS NOT NULL AND p_custom_domain !~ '^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$' THEN
    RAISE EXCEPTION 'Dominio personalizado inválido';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users WHERE lower(email) = lower(p_owner_email)) THEN
    RAISE EXCEPTION 'Ya existe un usuario con este email';
  END IF;

  IF p_plan_id IS NULL THEN
    SELECT id INTO v_plan_id FROM public.plans WHERE type = 'free' AND is_active = true ORDER BY created_at LIMIT 1;
  ELSE
    SELECT id INTO v_plan_id FROM public.plans WHERE id = p_plan_id AND is_active = true;
  END IF;
  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'Plan no encontrado';
  END IF;

  SELECT type, cycle INTO v_plan_type, v_plan_cycle FROM public.plans WHERE id = v_plan_id;
  v_legacy_plan := CASE v_plan_type WHEN 'starter' THEN 'basic' WHEN 'professional' THEN 'pro' ELSE v_plan_type END;
  v_status := CASE WHEN p_trial_days > 0 THEN 'trialing' ELSE 'active' END;
  v_end_date := CASE
    WHEN v_plan_cycle = 'yearly' THEN now() + interval '1 year'
    ELSE now() + interval '1 month'
  END;
  v_trial_ends_at := CASE WHEN p_trial_days > 0 THEN now() + (p_trial_days * interval '1 day') ELSE NULL END;

  INSERT INTO public.organizations (
    name, slug, plan, status, logo_url, primary_color, secondary_color, custom_domain
  ) VALUES (
    trim(p_name), p_slug, v_legacy_plan, 'active', p_logo_url, p_primary_color, p_secondary_color, lower(nullif(trim(p_custom_domain), ''))
  ) RETURNING id INTO v_organization_id;

  INSERT INTO public.users (organization_id, email, full_name, password_hash, role)
  VALUES (v_organization_id, lower(trim(p_owner_email)), trim(p_owner_name), p_password_hash, 'admin')
  RETURNING id INTO v_user_id;

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_organization_id, v_user_id, 'admin', 'active');

  INSERT INTO public.subscriptions (
    organization_id, plan_id, status, cycle, start_date, end_date, trial_ends_at
  ) VALUES (
    v_organization_id, v_plan_id, v_status, v_plan_cycle, now(), v_end_date, v_trial_ends_at
  );

  RETURN jsonb_build_object(
    'organizationId', v_organization_id,
    'userId', v_user_id,
    'slug', p_slug,
    'status', v_status,
    'trialEndsAt', v_trial_ends_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_organization_invitation(
  p_token_hash text,
  p_full_name text,
  p_password_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invitation public.organization_invitations%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_user_id uuid;
BEGIN
  SELECT * INTO v_invitation
  FROM public.organization_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND OR v_invitation.status <> 'pending' OR v_invitation.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitación inválida o expirada';
  END IF;
  IF length(trim(p_full_name)) < 2 OR length(p_full_name) > 120 THEN
    RAISE EXCEPTION 'Nombre inválido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = v_invitation.organization_id AND status = 'active') THEN
    RAISE EXCEPTION 'Organización no disponible';
  END IF;

  SELECT * INTO v_user FROM public.users WHERE lower(email) = lower(v_invitation.email);
  IF FOUND THEN
    v_user_id := v_user.id;
    IF v_user.password_hash IS NULL THEN
      IF p_password_hash IS NULL OR length(p_password_hash) < 20 THEN
        RAISE EXCEPTION 'Contraseña requerida';
      END IF;
      UPDATE public.users SET password_hash = p_password_hash WHERE id = v_user_id;
    END IF;
  ELSE
    IF p_password_hash IS NULL OR length(p_password_hash) < 20 THEN
      RAISE EXCEPTION 'Contraseña requerida';
    END IF;
    INSERT INTO public.users (organization_id, email, full_name, password_hash, role)
    VALUES (v_invitation.organization_id, lower(v_invitation.email), trim(p_full_name), p_password_hash, v_invitation.role)
    RETURNING id INTO v_user_id;
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_invitation.organization_id, v_user_id, v_invitation.role, 'active')
  ON CONFLICT (organization_id, user_id)
  DO UPDATE SET role = EXCLUDED.role, status = 'active', updated_at = now();

  UPDATE public.organization_invitations
  SET status = 'accepted', accepted_at = now(), updated_at = now()
  WHERE id = v_invitation.id;

  RETURN jsonb_build_object('userId', v_user_id, 'organizationId', v_invitation.organization_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_organization_member_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.organization_members%ROWTYPE;
  v_admin_count integer;
  v_role text;
BEGIN
  IF p_role NOT IN ('admin', 'staff', 'agent') THEN
    RAISE EXCEPTION 'Rol inválido';
  END IF;

  PERFORM 1 FROM public.organization_members
  WHERE organization_id = p_organization_id
  ORDER BY user_id
  FOR UPDATE;

  SELECT * INTO v_member
  FROM public.organization_members
  WHERE organization_id = p_organization_id AND user_id = p_user_id;
  IF NOT FOUND OR v_member.status <> 'active' THEN
    RETURN NULL;
  END IF;

  IF v_member.role = 'admin' AND p_role <> 'admin' THEN
    SELECT count(*) INTO v_admin_count
    FROM public.organization_members
    WHERE organization_id = p_organization_id AND role = 'admin' AND status = 'active';
    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'La organización debe conservar al menos un administrador';
    END IF;
  END IF;

  UPDATE public.organization_members
  SET role = p_role, updated_at = now()
  WHERE organization_id = p_organization_id AND user_id = p_user_id
  RETURNING role INTO v_role;

  RETURN jsonb_build_object('userId', p_user_id, 'role', v_role, 'status', 'active');
END;
$$;

REVOKE ALL ON FUNCTION public.provision_organization(text, text, text, text, text, uuid, integer, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_organization_invitation(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_organization_member_role(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_organization(text, text, text, text, text, uuid, integer, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_organization_member_role(uuid, uuid, text) TO service_role;

ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;

-- >>>>>> FILE: migrations/010_atomic_usage_enforcement.sql >>>>>>

BEGIN;

CREATE OR REPLACE FUNCTION public.reserve_organization_usage(
  p_organization_id uuid,
  p_subscription_id uuid,
  p_metrics jsonb,
  p_limits jsonb
)
RETURNS public.usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subscription public.subscriptions%ROWTYPE;
  v_usage public.usage%ROWTYPE;
  v_metric text;
  v_alias text;
  v_current numeric;
  v_increment numeric;
  v_limit numeric;
BEGIN
  IF p_organization_id IS NULL OR p_subscription_id IS NULL
     OR p_metrics IS NULL OR jsonb_typeof(p_metrics) <> 'object'
     OR p_limits IS NULL OR jsonb_typeof(p_limits) <> 'object' THEN
    RAISE EXCEPTION 'Datos de consumo inválidos';
  END IF;

  PERFORM 1 FROM public.subscriptions
  WHERE id = p_subscription_id
  FOR UPDATE;

  SELECT * INTO v_subscription
  FROM public.subscriptions
  WHERE id = p_subscription_id;

  IF NOT FOUND OR v_subscription.organization_id <> p_organization_id THEN
    RAISE EXCEPTION 'Suscripción no encontrada' USING ERRCODE = 'P0002';
  END IF;

  IF v_subscription.status NOT IN ('active', 'trialing')
     OR v_subscription.end_date <= now()
     OR (v_subscription.status = 'trialing' AND (
       v_subscription.trial_ends_at IS NULL OR v_subscription.trial_ends_at <= now()
     )) THEN
    RAISE EXCEPTION 'Suscripción inactiva' USING ERRCODE = 'P0003';
  END IF;

  FOREACH v_metric IN ARRAY ARRAY[
    'users', 'channels', 'messages', 'contacts', 'workflows', 'aiTokens', 'apiCalls', 'storageGb'
  ] LOOP
    v_alias := CASE v_metric
      WHEN 'users' THEN 'maxUsers'
      WHEN 'channels' THEN 'whatsappConnections'
      WHEN 'messages' THEN 'conversations'
      WHEN 'contacts' THEN 'maxContacts'
      WHEN 'storageGb' THEN 'storage'
      ELSE ''
    END;
    v_increment := COALESCE((p_metrics ->> v_metric)::numeric, 0);
    IF v_increment < 0 OR NOT isfinite(v_increment) THEN
      RAISE EXCEPTION 'Métrica inválida: %', v_metric;
    END IF;

    v_limit := COALESCE((p_limits ->> v_metric)::numeric, 0);
    IF v_limit < 0 AND v_limit <> -1 THEN
      RAISE EXCEPTION 'Límite inválido: %', v_metric;
    END IF;
    IF v_limit = -1 THEN
      CONTINUE;
    END IF;

    SELECT COALESCE(SUM(
      COALESCE((u.metrics ->> v_metric)::numeric, (u.metrics ->> v_alias)::numeric, 0)
    ), 0)
    INTO v_current
    FROM public.usage u
    WHERE u.organization_id = p_organization_id
      AND u.subscription_id = p_subscription_id
      AND u.created_at >= v_subscription.start_date
      AND u.created_at <= v_subscription.end_date;

    IF v_current + v_increment > v_limit THEN
      RAISE EXCEPTION 'LIMIT_EXCEEDED:%', v_metric;
    END IF;
  END LOOP;

  INSERT INTO public.usage (
    organization_id,
    subscription_id,
    period_start,
    period_end,
    metrics
  ) VALUES (
    p_organization_id,
    p_subscription_id,
    v_subscription.start_date,
    v_subscription.end_date,
    p_metrics
  ) RETURNING * INTO v_usage;

  RETURN v_usage;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_organization_usage(uuid, uuid, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_organization_usage(uuid, uuid, jsonb, jsonb) TO service_role;

COMMIT;

-- >>>>>> FILE: migrations/011_resource_limit_enforcement.sql >>>>>>

BEGIN;

CREATE OR REPLACE FUNCTION public.get_organization_resource_limit(
  p_organization_id uuid,
  p_metric text
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_type text;
  v_limits jsonb;
  v_value numeric;
  v_default integer;
BEGIN
  IF p_metric NOT IN ('users', 'channels', 'contacts', 'workflows') THEN
    RAISE EXCEPTION 'Métrica de recurso inválida';
  END IF;

  SELECT lower(COALESCE(p.type, o.plan, 'free')), COALESCE(p.limits, '{}'::jsonb)
  INTO v_plan_type, v_limits
  FROM public.organizations o
  LEFT JOIN public.subscriptions s ON s.id = (
    SELECT s2.id FROM public.subscriptions s2
    WHERE s2.organization_id = o.id
      AND s2.status IN ('active', 'trialing')
      AND s2.end_date > now()
      AND (s2.status <> 'trialing' OR (s2.trial_ends_at IS NOT NULL AND s2.trial_ends_at > now()))
    ORDER BY s2.created_at DESC
    LIMIT 1
  )
  LEFT JOIN public.plans p ON p.id = s.plan_id
  WHERE o.id = p_organization_id;

  v_plan_type := CASE v_plan_type
    WHEN 'basic' THEN 'starter'
    WHEN 'pro' THEN 'professional'
    WHEN 'premium' THEN 'professional'
    WHEN 'free' THEN 'free'
    WHEN 'starter' THEN 'starter'
    WHEN 'professional' THEN 'professional'
    WHEN 'enterprise' THEN 'enterprise'
    ELSE 'free'
  END;

  v_default := CASE p_metric
    WHEN 'users' THEN CASE v_plan_type WHEN 'free' THEN 1 WHEN 'starter' THEN 3 WHEN 'professional' THEN 10 ELSE -1 END
    WHEN 'channels' THEN CASE v_plan_type WHEN 'free' THEN 1 WHEN 'starter' THEN 3 WHEN 'professional' THEN 10 ELSE -1 END
    WHEN 'contacts' THEN CASE v_plan_type WHEN 'free' THEN 500 WHEN 'starter' THEN 5000 WHEN 'professional' THEN 50000 ELSE -1 END
    WHEN 'workflows' THEN CASE v_plan_type WHEN 'free' THEN 0 WHEN 'starter' THEN 5 WHEN 'professional' THEN 50 ELSE -1 END
  END;

  v_value := COALESCE(
    (v_limits ->> CASE p_metric
      WHEN 'users' THEN 'users'
      WHEN 'channels' THEN 'channels'
      WHEN 'contacts' THEN 'contacts'
      WHEN 'workflows' THEN 'workflows'
    END)::numeric,
    (v_limits ->> CASE p_metric
      WHEN 'users' THEN 'maxUsers'
      WHEN 'channels' THEN 'whatsappConnections'
      WHEN 'contacts' THEN 'maxContacts'
      ELSE ''
    END)::numeric,
    (v_limits ->> CASE p_metric
      WHEN 'users' THEN 'maxUsers'
      WHEN 'channels' THEN 'maxChannels'
      WHEN 'contacts' THEN 'maxContacts'
      ELSE ''
    END)::numeric,
    v_default
  );

  IF v_value <> -1 AND (v_value < 0 OR v_value <> trunc(v_value)) THEN
    v_value := v_default;
  END IF;
  RETURN v_value::integer;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_organization_subscription(
  p_organization_id uuid,
  p_plan_id uuid,
  p_cycle text DEFAULT 'monthly',
  p_trial_days integer DEFAULT 0
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  v_subscription public.subscriptions%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF p_cycle NOT IN ('monthly', 'yearly') THEN
    RAISE EXCEPTION 'Ciclo inválido';
  END IF;
  IF p_trial_days < 0 OR p_trial_days > 14 THEN
    RAISE EXCEPTION 'Período de prueba inválido';
  END IF;

  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan no encontrado';
  END IF;

  UPDATE public.subscriptions
  SET status = 'cancelled', cancel_at_period_end = false, updated_at = v_now
  WHERE organization_id = p_organization_id AND status IN ('active', 'trialing');

  INSERT INTO public.subscriptions (
    organization_id, plan_id, status, cycle, start_date, end_date, trial_ends_at
  ) VALUES (
    p_organization_id,
    p_plan_id,
    CASE WHEN p_trial_days > 0 THEN 'trialing' ELSE 'active' END,
    p_cycle,
    v_now,
    CASE WHEN p_cycle = 'yearly' THEN v_now + interval '1 year' ELSE v_now + interval '1 month' END,
    CASE WHEN p_trial_days > 0 THEN v_now + (p_trial_days * interval '1 day') ELSE NULL END
  ) RETURNING * INTO v_subscription;

  RETURN v_subscription;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_organization_resource_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_metric text := TG_ARGV[0];
  v_count integer;
  v_limit integer;
BEGIN
  PERFORM 1 FROM public.organizations
  WHERE id = NEW.organization_id
  FOR UPDATE;

  IF TG_TABLE_NAME = 'organization_members' AND TG_OP = 'UPDATE' THEN
    IF (OLD.status = 'active' AND OLD.organization_id = NEW.organization_id) OR NEW.status <> 'active' THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'organization_members' THEN
    SELECT count(*) INTO v_count FROM public.organization_members
    WHERE organization_id = NEW.organization_id AND status = 'active';
  ELSIF TG_TABLE_NAME = 'contacts' THEN
    SELECT count(*) INTO v_count FROM public.contacts
    WHERE organization_id = NEW.organization_id;
  ELSIF TG_TABLE_NAME = 'flows' THEN
    SELECT count(*) INTO v_count FROM public.flows
    WHERE organization_id = NEW.organization_id AND status <> 'archived';
  ELSIF TG_TABLE_NAME IN ('whatsapp_connections', 'platform_connections') THEN
    SELECT
      (SELECT count(*) FROM public.whatsapp_connections WHERE organization_id = NEW.organization_id)
      + (SELECT count(*) FROM public.platform_connections WHERE organization_id = NEW.organization_id)
    INTO v_count;
  ELSE
    RAISE EXCEPTION 'Tabla de recurso no soportada';
  END IF;

  v_limit := public.get_organization_resource_limit(NEW.organization_id, v_metric);
  IF v_limit <> -1 AND v_count > v_limit THEN
    RAISE EXCEPTION 'LIMIT_EXCEEDED:%', v_metric USING ERRCODE = 'P0004';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_members_limit ON public.organization_members;
CREATE TRIGGER enforce_members_limit
AFTER INSERT ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('users');

DROP TRIGGER IF EXISTS enforce_member_activation_limit ON public.organization_members;
CREATE TRIGGER enforce_member_activation_limit
AFTER UPDATE OF status ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('users');

DROP TRIGGER IF EXISTS enforce_contacts_limit ON public.contacts;
CREATE TRIGGER enforce_contacts_limit
AFTER INSERT ON public.contacts
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('contacts');

DROP TRIGGER IF EXISTS enforce_flows_limit ON public.flows;
CREATE TRIGGER enforce_flows_limit
AFTER INSERT ON public.flows
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('workflows');

DROP TRIGGER IF EXISTS enforce_whatsapp_channels_limit ON public.whatsapp_connections;
CREATE TRIGGER enforce_whatsapp_channels_limit
AFTER INSERT ON public.whatsapp_connections
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('channels');

DROP TRIGGER IF EXISTS enforce_platform_channels_limit ON public.platform_connections;
CREATE TRIGGER enforce_platform_channels_limit
AFTER INSERT ON public.platform_connections
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('channels');

REVOKE ALL ON FUNCTION public.get_organization_resource_limit(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_organization_resource_limit() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_organization_subscription(uuid, uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organization_subscription(uuid, uuid, text, integer) TO service_role;

COMMIT;

-- >>>>>> FILE: migrations/012_conversation_tags_potential.sql >>>>>>

BEGIN;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_potential BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_conversations_is_potential
  ON public.conversations (organization_id, is_potential)
  WHERE is_potential = TRUE;

COMMIT;

-- >>>>>> FILE: migrations/013_inbox_message_integrity.sql >>>>>>

-- ============================================================
-- MIGRACIÓN PROPUESTA — NO APLICADA AUTOMÁTICAMENTE
-- Fase G / Auditoría G0, hallazgos #8, #9, #10
--
-- Objetivo: hacer atómica la deduplicación de mensajes y evitar
-- conversaciones duplicadas por carreras select→insert en webhooks.
--
-- ANTES DE APLICAR en producción:
--   1. Ejecutar las queries de "pre-chequeo" de abajo y resolver
--      duplicados existentes (CREATE UNIQUE INDEX falla si hay dupes).
--   2. Aplicar primero en staging y verificar que Baileys/Cloud API
--      siguen insertando correctamente.
--   3. Idealmente acompañado del cambio a INSERT ... ON CONFLICT
--      en webhookController.ts y multiWhatsAppService.ts.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- PRE-CHEQUEO (ejecutar manualmente antes; NO forman parte del COMMIT)
-- ------------------------------------------------------------
-- Duplicados por whatsapp_message_id:
--   SELECT whatsapp_message_id, COUNT(*)
--   FROM public.messages
--   WHERE whatsapp_message_id IS NOT NULL
--   GROUP BY whatsapp_message_id HAVING COUNT(*) > 1;
--
-- Duplicados por platform_message_id (si la columna existe):
--   SELECT platform_message_id, COUNT(*)
--   FROM public.messages
--   WHERE platform_message_id IS NOT NULL
--   GROUP BY platform_message_id HAVING COUNT(*) > 1;
--
-- Conversaciones duplicadas por contacto+canexión:
--   SELECT organization_id, contact_id,
--          COALESCE(whatsapp_connection_id::text, platform_connection_id::text, '') AS conn,
--          COUNT(*)
--   FROM public.conversations
--   GROUP BY 1,2,3 HAVING COUNT(*) > 1;

-- ------------------------------------------------------------
-- 1) Dedup de mensajes por ID de proveedor (wamid de Meta, key.id de Baileys)
-- ------------------------------------------------------------
-- Índices únicos parciales: solo aplican a filas con ID de proveedor.
-- Los mensajes insertados por otros canales sin ID no se ven afectados.

CREATE UNIQUE INDEX IF NOT EXISTS messages_whatsapp_message_id_uidx
  ON public.messages (whatsapp_message_id)
  WHERE whatsapp_message_id IS NOT NULL;

-- platform_message_id existe en el esquema (usado por IG/Messenger/TikTok):
-- se indexa por org porque el mid del proveedor es único por página/cuenta.
CREATE UNIQUE INDEX IF NOT EXISTS messages_platform_message_id_uidx
  ON public.messages (organization_id, platform_message_id)
  WHERE platform_message_id IS NOT NULL;

-- ------------------------------------------------------------
-- 3) Índice parcial para unread inbound (listado + pending count)
-- ------------------------------------------------------------
-- Solo cubre filas inbound no leídas: índice pequeño aunque la tabla
-- messages sea grande. Verificar con EXPLAIN antes de aplicar en prod.

CREATE INDEX IF NOT EXISTS messages_inbound_unread_idx
  ON public.messages (conversation_id)
  WHERE direction = 'inbound' AND status <> 'read';

-- ------------------------------------------------------------
-- 4) Contador liviano de conversaciones pendientes de respuesta
--    (usado por GET /api/conversations/pending-reply-count cada ~12 s)
-- ------------------------------------------------------------
-- count(distinct) en SQL: reemplaza traer todos los IDs de conversación
-- y hasta 20 000 filas de mensajes en cada polling del Inbox.

CREATE OR REPLACE FUNCTION public.pending_reply_conversation_count(p_org uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(DISTINCT m.conversation_id)
  FROM public.messages m
  JOIN public.conversations c ON c.id = m.conversation_id
  WHERE m.organization_id = p_org
    AND c.organization_id = p_org
    AND m.direction = 'inbound'
    AND m.status <> 'read';
$$;

-- ------------------------------------------------------------
-- 2) Una conversación por contacto + conexión de canal
-- ------------------------------------------------------------
-- Cloud API guarda platform_connection_id; Baileys/QR guarda
-- whatsapp_connection_id. COALESCE unifica ambos en una sola clave.
-- Los NULL se colapsan a '' para que la unicidad también aplique a
-- conversaciones sin conexión explícita (edge case).
--
-- NOTA: el webhook de Cloud API busca por (org, contact) sin filtrar
-- conexión; si un contacto hablara por dos conexiones Cloud distintas,
-- el índice permitiría dos filas y el .single() del select fallaría.
-- Verificar el volumen real de ese caso antes de aplicar; si existe,
-- el lookup del webhook debe incluir la conexión en el filtro.

CREATE UNIQUE INDEX IF NOT EXISTS conversations_org_contact_conn_uidx
  ON public.conversations (
    organization_id,
    contact_id,
    COALESCE(whatsapp_connection_id::text, platform_connection_id::text, '')
  );

COMMIT;

-- >>>>>> FILE: migrations/014_tasks_activities.sql >>>>>>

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

-- >>>>>> FILE: migrations/015_assignment_engine.sql >>>>>>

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

-- >>>>>> FILE: migrations/016_sla_engine.sql >>>>>>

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

-- >>>>>> FILE: migrations/017_notification_preferences.sql >>>>>>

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

-- >>>>>> FILE: migrations/018_csat_surveys.sql >>>>>>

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

-- >>>>>> FILE: migrations/019_ai_assistant.sql >>>>>>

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

-- >>>>>> FILE: migrations/020_ai_assistant_prompt.sql >>>>>>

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

-- >>>>>> FILE: migrations/021_org_announcements.sql >>>>>>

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

-- >>>>>> FILE: migrations/022_internal_notes_collaboration.sql >>>>>>

-- ============================================================================
-- Migración 022 — Colaboración interna en notas (H4)
-- Proyecto: Sparktree SparkBots (CRM SaaS multiempresa)
--
-- NO EJECUTAR en el Supabase provisional. Diseñada para instalación desde cero.
-- Depende de: schema_multiagent.sql (internal_notes), 008 (organization_members).
--
-- Convierte internal_notes en un sistema de colaboración:
--   * Soporte multi-entidad: la nota puede colgar de una conversación,
--     contacto, cliente CRM, deal u organization_task.
--     entity_type ∈ ('conversation','contact','client','deal','task')
--     entity_id   = id de la entidad en su tabla correspondiente.
--     conversation_id se mantiene poblado cuando entity_type='conversation'
--     por compatibilidad con el código legacy; pasa a ser nullable.
--   * Respuestas (hilos de un solo nivel): parent_id apunta a la nota raíz.
--     El servicio garantiza parent_id sólo en notas raíz y nunca anida
--     respuestas de respuestas.
--   * Soft delete: deleted_at (las notas nunca se borran físicamente).
--   * Menciones estructuradas: internal_note_mentions (no depende de regex
--     sobre el texto). UNIQUE(note_id, mentioned_user_id) evita duplicados.
--   * Visibilidad explícita: internal_note_viewers para compartir una nota
--     restringida (is_visible_to_all=false) con usuarios concretos.
--
-- Política de visibilidad aplicada por el backend (internalNotesService):
--   is_visible_to_all = true  → todos los miembros activos de la org.
--   is_visible_to_all = false → autor + admins de la org + usuarios en
--     internal_note_viewers + usuarios mencionados en la nota.
--   Una mención NO salta la pertenencia a la organización: el mencionado
--   debe ser miembro activo de la misma org para recibir nota/notificación.
--
-- Índices y FKs incluidos. Sin RLS (deny-by-default), mismo patrón que
-- 017/018/021: el backend usa el cliente service-role y enforcea
-- organization_id = req.organizationId en cada consulta.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. internal_notes: multi-entidad, hilos y soft delete
-- ---------------------------------------------------------------------------
ALTER TABLE public.internal_notes
  ALTER COLUMN conversation_id DROP NOT NULL;

ALTER TABLE public.internal_notes
  ADD COLUMN IF NOT EXISTS parent_id uuid
    REFERENCES public.internal_notes(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS entity_type text
    CHECK (entity_type IN ('conversation','contact','client','deal','task')),
  ADD COLUMN IF NOT EXISTS entity_id uuid,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Backfill: las notas existentes son de conversación.
UPDATE public.internal_notes
SET entity_type = 'conversation',
    entity_id   = conversation_id
WHERE entity_type IS NULL AND conversation_id IS NOT NULL;

-- Filas sin entidad quedan marcadas como conversación solo si tienen
-- conversation_id; el resto queda inválido y el backend las ignora.
ALTER TABLE public.internal_notes
  ALTER COLUMN entity_type SET DEFAULT 'conversation';

CREATE INDEX IF NOT EXISTS idx_internal_notes_entity
  ON public.internal_notes (organization_id, entity_type, entity_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_internal_notes_parent
  ON public.internal_notes (parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_internal_notes_deleted
  ON public.internal_notes (deleted_at)
  WHERE deleted_at IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. internal_note_mentions — usuarios mencionados (@) por nota/respuesta
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.internal_note_mentions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  note_id uuid NOT NULL REFERENCES public.internal_notes(id) ON DELETE CASCADE,
  mentioned_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internal_note_mentions_unique UNIQUE (note_id, mentioned_user_id)
);

CREATE INDEX IF NOT EXISTS idx_internal_note_mentions_note
  ON public.internal_note_mentions (note_id);

CREATE INDEX IF NOT EXISTS idx_internal_note_mentions_user
  ON public.internal_note_mentions (organization_id, mentioned_user_id);

COMMENT ON TABLE public.internal_note_mentions IS
  'Menciones @usuario en notas internas y respuestas (H4). Estructurado, no regex.';

-- ---------------------------------------------------------------------------
-- 3. internal_note_viewers — usuarios con acceso explícito a nota restringida
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.internal_note_viewers (
  note_id uuid NOT NULL REFERENCES public.internal_notes(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (note_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_internal_note_viewers_user
  ON public.internal_note_viewers (organization_id, user_id);

COMMENT ON TABLE public.internal_note_viewers IS
  'Usuarios autorizados explícitamente a ver una nota con is_visible_to_all=false.';

COMMIT;

-- >>>>>> FILE: migrations/023_user_navigation_preferences.sql >>>>>>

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

-- >>>>>> FILE: migration_add_image_column.sql >>>>>>

-- ============================================================
-- MIGRACIÓN: Agregar columna image_base64 a reminders
-- Ejecutar solo si la tabla reminders ya existe
-- ============================================================

-- Agregar columna image_base64 (nullable, para mensajes con imagen)
ALTER TABLE public.reminders ADD COLUMN IF NOT EXISTS image_base64 text;

-- Cambiar default de delay_ms a 6000 (6 segundos)
ALTER TABLE public.reminders ALTER COLUMN delay_ms SET DEFAULT 6000;

-- ============================================================
-- FIN DE MIGRACIÓN
-- ============================================================

-- >>>>>> FILE: migrations/add_meta_template_to_reminders.sql >>>>>>

-- Agrega campos para templates de Meta Cloud API a reminders y campaigns
-- Necesario para enviar recordatorios/campañas via Cloud API (requiere template aprobado por Meta)

ALTER TABLE public.reminders
  ADD COLUMN IF NOT EXISTS meta_template_name varchar(255),
  ADD COLUMN IF NOT EXISTS meta_template_language varchar(10) DEFAULT 'es';

COMMENT ON COLUMN public.reminders.meta_template_name IS 'Nombre del template aprobado por Meta para envíos via Cloud API (obligatorio si la conexión es Cloud API)';
COMMENT ON COLUMN public.reminders.meta_template_language IS 'Código de idioma del template Meta (default: es)';

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS meta_template_name varchar(255),
  ADD COLUMN IF NOT EXISTS meta_template_language varchar(10) DEFAULT 'es';

COMMENT ON COLUMN public.campaigns.meta_template_name IS 'Nombre del template aprobado por Meta para envíos via Cloud API (obligatorio si la conexión es Cloud API)';
COMMENT ON COLUMN public.campaigns.meta_template_language IS 'Código de idioma del template Meta (default: es)';

-- >>>>>> FILE: migrations/add_whatsapp_cloud_platform_type.sql >>>>>>

-- Migration: Add 'whatsapp_cloud' to conversations and messages platform_type CHECK constraints
-- This allows Cloud API conversations to be properly distinguished from QR/Baileys conversations

-- Conversations table
ALTER TABLE public.conversations
DROP CONSTRAINT IF EXISTS conversations_platform_type_check;

ALTER TABLE public.conversations
ADD CONSTRAINT conversations_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

-- Messages table
ALTER TABLE public.messages
DROP CONSTRAINT IF EXISTS messages_platform_type_check;

ALTER TABLE public.messages
ADD CONSTRAINT messages_platform_type_check 
CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

-- >>>>>> FILE: migrations/add_whatsapp_cloud_to_contacts.sql >>>>>>

-- Migration: Add 'whatsapp_cloud' to contacts.platform_type CHECK constraint
-- The contacts table was created with an older schema that didn't include 'whatsapp_cloud'

-- contacts table
ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS contacts_platform_type_check;
ALTER TABLE public.contacts
  ADD CONSTRAINT contacts_platform_type_check
  CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

-- ============================================================================
-- AJUSTE FINAL — platform_connections.platform_type CHECK
-- schema_multiagent.sql recrea este CHECK sin 'whatsapp_cloud'. Se unifica
-- con la lista completa de plataformas que usa el backend.
-- ============================================================================
ALTER TABLE public.platform_connections
  DROP CONSTRAINT IF EXISTS platform_connections_platform_type_check;

ALTER TABLE public.platform_connections
  ADD CONSTRAINT platform_connections_platform_type_check
  CHECK (platform_type IN ('whatsapp', 'whatsapp_cloud', 'telegram', 'instagram', 'facebook_messenger', 'tiktok', 'mercadolibre'));

-- Perfiles de canales vinculados manualmente a una persona del CRM (migración 023).
CREATE TABLE IF NOT EXISTS public.crm_contact_identity_links (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  primary_contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  linked_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, contact_id),
  CONSTRAINT crm_contact_identity_links_not_self CHECK (contact_id <> primary_contact_id)
);
CREATE INDEX IF NOT EXISTS idx_crm_contact_identity_links_primary
  ON public.crm_contact_identity_links (organization_id, primary_contact_id);
ALTER TABLE public.crm_contact_identity_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_contact_identity_links FROM anon, authenticated;

-- Perfil del negocio y módulos confirmados por organización (migración 024).
CREATE TABLE IF NOT EXISTS public.organization_business_profiles (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_type text NOT NULL CHECK (business_type IN ('individual', 'company')),
  industry text NOT NULL DEFAULT 'other',
  description text NOT NULL DEFAULT '',
  template_id text NOT NULL DEFAULT 'other',
  enabled_modules text[] NOT NULL DEFAULT '{}',
  setup_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_org_business_profiles_industry
  ON public.organization_business_profiles (industry);
COMMENT ON TABLE public.organization_business_profiles IS
  'Tipo de titular, actividad y módulos sugeridos/confirmados por organización. No otorga permisos: RBAC y el plan siguen siendo autoridad.';

-- Campos personalizados tipados para entidades del CRM (migración 025).
CREATE TABLE IF NOT EXISTS public.organization_custom_field_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('contact', 'appointment')),
  field_key text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('text', 'number', 'date', 'select', 'boolean')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_required boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, entity_type, field_key), UNIQUE (organization_id, id)
);
CREATE TABLE IF NOT EXISTS public.organization_custom_field_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('contact', 'appointment')),
  entity_id uuid NOT NULL, field_definition_id uuid NOT NULL, value jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_custom_field_values_definition_fk FOREIGN KEY (organization_id, field_definition_id)
    REFERENCES public.organization_custom_field_definitions(organization_id, id) ON DELETE CASCADE,
  UNIQUE (field_definition_id, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_org_custom_field_values_entity ON public.organization_custom_field_values (organization_id, entity_type, entity_id);
ALTER TABLE public.organization_custom_field_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_custom_field_values ENABLE ROW LEVEL SECURITY;

-- Acceso, proveedores propios y cuota mensual de IA por organización (migración 026).
CREATE TABLE IF NOT EXISTS public.organization_ai_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider_source text NOT NULL DEFAULT 'platform' CHECK (provider_source IN ('platform', 'custom')),
  platform_ai_enabled boolean NOT NULL DEFAULT true,
  custom_provider_enabled boolean NOT NULL DEFAULT true,
  monthly_token_limit_override bigint CHECK (monthly_token_limit_override IS NULL OR monthly_token_limit_override >= -1),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.organization_ai_provider_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider varchar(50) NOT NULL CHECK (provider IN ('openai', 'anthropic', 'llama', 'local')),
  api_key text NOT NULL, default_model varchar(255) NOT NULL, base_url text,
  is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, provider)
);
CREATE TABLE IF NOT EXISTS public.organization_ai_usage_periods (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  period_start date NOT NULL, tokens_used bigint NOT NULL DEFAULT 0 CHECK (tokens_used >= 0), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, period_start)
);
ALTER TABLE public.organization_ai_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_ai_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_ai_usage_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_ai_settings FROM anon, authenticated;
REVOKE ALL ON public.organization_ai_provider_configs FROM anon, authenticated;
REVOKE ALL ON public.organization_ai_usage_periods FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_platform_ai_tokens(p_organization_id uuid, p_period_start date, p_tokens bigint, p_limit bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_current bigint;
BEGIN
  IF p_organization_id IS NULL OR p_period_start IS NULL OR p_tokens IS NULL OR p_tokens < 1 OR p_limit IS NULL OR p_limit < -1 THEN RAISE EXCEPTION 'Invalid platform AI reservation'; END IF;
  INSERT INTO public.organization_ai_usage_periods (organization_id, period_start, tokens_used) VALUES (p_organization_id, p_period_start, 0) ON CONFLICT (organization_id, period_start) DO NOTHING;
  SELECT tokens_used INTO v_current FROM public.organization_ai_usage_periods WHERE organization_id = p_organization_id AND period_start = p_period_start FOR UPDATE;
  IF p_limit <> -1 AND v_current + p_tokens > p_limit THEN RAISE EXCEPTION 'AI_LIMIT_EXCEEDED'; END IF;
  UPDATE public.organization_ai_usage_periods SET tokens_used = v_current + p_tokens, updated_at = now() WHERE organization_id = p_organization_id AND period_start = p_period_start;
  RETURN v_current + p_tokens;
END;
$$;
CREATE OR REPLACE FUNCTION public.settle_platform_ai_tokens(p_organization_id uuid, p_period_start date, p_reserved bigint, p_actual bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_used bigint;
BEGIN
  IF p_organization_id IS NULL OR p_period_start IS NULL OR p_reserved IS NULL OR p_reserved < 1 OR p_actual IS NULL OR p_actual < 0 THEN RAISE EXCEPTION 'Invalid platform AI settlement'; END IF;
  UPDATE public.organization_ai_usage_periods SET tokens_used = GREATEST(0, tokens_used - p_reserved + p_actual), updated_at = now()
    WHERE organization_id = p_organization_id AND period_start = p_period_start RETURNING tokens_used INTO v_used;
  RETURN COALESCE(v_used, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_platform_ai_tokens(uuid, date, bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.settle_platform_ai_tokens(uuid, date, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_platform_ai_tokens(uuid, date, bigint, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_platform_ai_tokens(uuid, date, bigint, bigint) TO service_role;
