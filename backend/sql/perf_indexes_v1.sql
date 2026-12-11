-- =====================================================================
-- perf_indexes_v1.sql
-- Índices de rendimiento para los endpoints calientes del inbox/CRM.
--
-- Aplicar en el SQL Editor de Supabase (o equivalente). Todas las
-- sentencias son CREATE INDEX IF NOT EXISTS: idempotentes y no
-- destructivas. En tablas grandes considerar CREATE INDEX CONCURRENTLY
-- ejecutando cada sentencia por separado para no bloquear escrituras.
-- =====================================================================

-- Lista de conversaciones: filtro por tenant + orden por última actividad.
CREATE INDEX IF NOT EXISTS idx_conversations_org_lastmsg
  ON public.conversations (organization_id, last_message_at DESC);

-- Búsqueda de conversaciones por contacto (contact_id ya tiene FK; este
-- índice compuesto acelera el filtro .in('contact_id', ...) del search).
CREATE INDEX IF NOT EXISTS idx_conversations_org_contact
  ON public.conversations (organization_id, contact_id);

-- Último mensaje por conversación e historial: (conversation_id, created_at).
CREATE INDEX IF NOT EXISTS idx_messages_conv_created
  ON public.messages (conversation_id, created_at DESC);

-- Último mensaje INBOUND por conversación (ventana 24h / lastInboundMessageAt)
-- y conteo de no leídos: direction dentro del mismo índice compuesto.
CREATE INDEX IF NOT EXISTS idx_messages_conv_direction_created
  ON public.messages (conversation_id, direction, created_at DESC);

-- Contactos: lista ordenada por última actividad dentro del tenant.
CREATE INDEX IF NOT EXISTS idx_contacts_org_lastactive
  ON public.contacts (organization_id, last_active_at DESC);

-- Búsqueda server-side de contactos (ilike '%term%' sobre nombre/teléfono).
-- NOTA: para que ilike con comodines al inicio sea realmente rápido en
-- tablas grandes, activar pg_trgm y usar índices GIN:
--   CREATE EXTENSION IF NOT EXISTS pg_trgm;
--   CREATE INDEX IF NOT EXISTS idx_contacts_profile_name_trgm
--     ON public.contacts USING gin (profile_name gin_trgm_ops);
--   CREATE INDEX IF NOT EXISTS idx_contacts_phone_trgm
--     ON public.contacts USING gin (phone_number gin_trgm_ops);
-- Mientras pg_trgm no esté activo, las columnas B-tree simples igual
-- ayudan a acotar por tenant antes del filtro de texto.
CREATE INDEX IF NOT EXISTS idx_contacts_org_name
  ON public.contacts (organization_id, profile_name);
CREATE INDEX IF NOT EXISTS idx_contacts_org_phone
  ON public.contacts (organization_id, phone_number);
