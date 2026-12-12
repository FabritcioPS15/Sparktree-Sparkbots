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
