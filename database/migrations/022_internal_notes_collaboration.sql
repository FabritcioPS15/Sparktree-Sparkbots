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
