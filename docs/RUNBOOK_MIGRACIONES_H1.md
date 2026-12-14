# RUNBOOK — Aplicación de migraciones Supabase (H1.9)

**Proyecto**: Sparktree SparkBots · **Entorno**: desarrollo (`cwozvfsmmrzrpfvraxum`)
**Canal**: Supabase Dashboard → SQL Editor (el backend solo tiene PostgREST/service_role; no puede ejecutar DDL).

> Ejecutar **un script por vez**, en el orden recomendado, y verificar con las consultas del apartado final antes de seguir.

---

## A. Migración 014 — Tareas y actividades (DESBLOQUEA H1)

- **Archivo**: `database/migrations/014_tasks_activities.sql`
- **Dependencias**: `organizations`, `users`, `contacts`, `crm_clients`, `conversations`, `crm_deals` — **todas verificadas existentes** en el proyecto real.
- **Idempotente**: sí (`IF NOT EXISTS` en tablas e índices).
- **Destructiva**: no. Solo crea tablas nuevas; no toca datos existentes.
- **Reversible**: `DROP TABLE public.organization_activities; DROP TABLE public.organization_tasks;` (en ese orden).

### SQL íntegro

```sql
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
```

### Verificación post-ejecución (A)

```sql
-- 1. Tablas existentes
SELECT table_name FROM information_schema.tables
WHERE table_schema='public' AND table_name IN ('organization_tasks','organization_activities');
-- Esperado: 2 filas

-- 2. FKs de organization_tasks
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid='public.organization_tasks'::regclass AND contype='f';
-- Esperado: 9 FK (organizations, users x3, contacts, crm_clients, conversations, crm_deals)

-- 3. Índices
SELECT indexname FROM pg_indexes
WHERE tablename IN ('organization_tasks','organization_activities') ORDER BY indexname;
-- Esperado: 9 + 8 = 17 índices

-- 4. RLS habilitado sin políticas (deny-by-default para anon/authenticated)
SELECT relname, relrowsecurity FROM pg_class
WHERE relname IN ('organization_tasks','organization_activities');
-- Esperado: relrowsecurity = true en ambas; 0 filas en pg_policies para estas tablas
```

**Riesgos**: ninguno relevante — tablas nuevas vacías. Si el script falla con `relation already exists`, es seguro reejecutarlo (todo es `IF NOT EXISTS`).

---

## B. Migración 008 — Membresías multi-tienda (opcional, requiere decisión)

- **Archivo**: `database/migrations/008_multi_tenant_memberships.sql`
- **Dependencias**: `organizations`, `users` — existen.
- **Idempotente**: sí (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`).
- **Efectos**: crea `organization_members` + backfill desde `users.organization_id`; agrega columnas `slug/status/logo_url/primary_color/secondary_color/custom_domain` a `organizations`; backfill de slugs.

### SQL íntegro

```sql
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
```

### Análisis de impacto (obligatorio leer antes de ejecutar)

- **Cambio de comportamiento de auth**: `getUserMemberships` deja de usar el fallback legacy y pasa a leer `organization_members`. El backfill cubre a todos los usuarios con `organization_id` (4 usuarios actuales → 4 membresías). Nadie pierde acceso.
- **Roles**: `users.role='empresa'/'super_admin'/'admin'` → member role `'admin'`; `'staff'` → `'staff'`; resto → `'agent'`. `super_admin` no se ve afectado (bypassa membresías). Un usuario `empresa` pasaría a tener rol de miembro `admin` — equivalente a su alcance actual.
- **`assertUserInOrg` (H1)**: pasará a validar contra la tabla real en vez del fallback `users.organization_id`. Más estricto y correcto.
- **Requisito para 009**: `provision_organization` y `accept_organization_invitation` insertan en `organization_members` y usan columnas nuevas de `organizations` → **009 falla sin 008**.

### Verificación post-ejecución (B)

```sql
SELECT count(*) FROM public.organization_members;           -- Esperado: = count(users con organization_id) = 4
SELECT slug, status FROM public.organizations LIMIT 5;      -- slug generado, status='active'
SELECT column_name FROM information_schema.columns
WHERE table_name='organizations' AND column_name IN ('slug','status','logo_url','primary_color','secondary_color','custom_domain');
-- Esperado: 6 filas
```

**Rollback**: `DROP TABLE public.organization_members;` + `ALTER TABLE public.organizations DROP COLUMN ...` (solo si es imprescindible; el código funciona igual con o sin la tabla gracias al fallback).

---

## C. Migración 009 — Invitaciones y RPCs de onboarding (opcional, requiere 008)

- **Archivo**: `database/migrations/009_onboarding_invitations_notifications.sql`
- **Dependencias**: **008 obligatoria** (organization_members + columnas de organizations); `plans`, `subscriptions`, `payment_methods`, `notifications` — verificadas existentes con las columnas requeridas.
- **Idempotente**: parcialmente — `CREATE TABLE/INDEX IF NOT EXISTS` sí; `CREATE OR REPLACE FUNCTION` sí; el `UPDATE`/`INSERT` no aplica. Reejecutable.
- **Destructiva**: no.

### SQL íntegro

```sql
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
```

### Verificación post-ejecución (C)

```sql
SELECT table_name FROM information_schema.tables
WHERE table_schema='public' AND table_name='organization_invitations';  -- 1 fila
SELECT proname FROM pg_proc WHERE proname IN
  ('provision_organization','accept_organization_invitation','update_organization_member_role');
-- Esperado: 3 filas
SELECT indexname FROM pg_indexes WHERE indexname IN
  ('idx_notifications_dedupe_user','idx_notifications_category','idx_notifications_expiry','idx_payment_methods_one_default');
-- Esperado: 4 filas
```

**Riesgos**: los índices sobre `notifications.metadata` y `payment_methods.is_default` fallarían si esas columnas no existen — ya verificadas en el proyecto real. Los RPC son `SECURITY DEFINER` con `GRANT EXECUTE` solo a `service_role` — la autorización de actor vive en la capa de aplicación (documentado en `docs/RPC_MIGRATIONS.md`).

---

## D. schema_audit.sql — Auditoría (recomendado)

- **Archivo**: `database/schema_audit.sql`
- **Dependencias**: `organizations`, `users` — existen.
- **Idempotente**: sí. **Destructiva**: no.
- **Corregido en H1.9**: el CHECK de `action` ahora incluye `'REGISTER'` (usado por `auth.routes.ts` en signup; sin él, ese evento fallaba el CHECK silenciosamente).

### SQL íntegro

```sql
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
```

### Verificación post-ejecución (D)

```sql
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name='audit_logs' ORDER BY ordinal_position;  -- 13 columnas
-- Prueba funcional: INSERT real vía service_role desde el backend
-- (cualquier mutación de tasks/campaigns debe aparecer en audit_logs)
```

**Nota**: sin esta tabla, `auditLogService.log` falla silenciosamente (console.error) — la app funciona pero **no hay auditoría persistida**. Es la pieza que falta para que I6/H1 audit realmente.

---

## Orden recomendado

| Paso | Script | Cuándo | Bloquea |
|---|---|---|---|
| 1 | **014** | Ya | H1 completo (tasks/activities) |
| 2 | **D — schema_audit** | Recomendado pronto | Auditoría real de toda la app |
| 3 | **008** | Cuando se quieran invitaciones/multi-tienda | 009, onboarding |
| 4 | **009** | Después de 008 | Onboarding transaccional e invitaciones |

014 y schema_audit son independientes entre sí y de 008/009 — pueden aplicarse en cualquier orden. **008 → 009 es orden obligatorio.**

## Consultas de verificación global

```sql
-- Estado de todas las tablas relevantes de una vez
SELECT table_name FROM information_schema.tables
WHERE table_schema='public' AND table_name IN
 ('organization_tasks','organization_activities','organization_members',
  'organization_invitations','audit_logs')
ORDER BY table_name;
-- Esperado según lo aplicado: subconjunto de las 5.
```
