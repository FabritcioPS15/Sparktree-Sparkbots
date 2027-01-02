import express from 'express';
import * as XLSX from 'xlsx';
import { supabase } from '../../core/config/supabase';
import { multiWhatsAppService } from '../integrations/multiWhatsAppService';
import { whatsappCloudService } from '../integrations/platform/whatsappCloudService';
import { multiPlatformService } from '../integrations/platform/multiPlatformService';
import { auditLogService } from '../audit/auditLogService';
import { sendQuotaError } from '../../billing/quota';
import { sanitizeSearchTerm } from '../../shared/utils/sanitizeSearch';
import { requirePermission } from '../../access/access.middleware';
import { onConversationMessage } from '../sla/slaEngine.service';
import {
  insertOutboundMessage,
  getActivePlatformConnection,
  getActiveCloudConnection,
  resolveActiveBaileysConnection,
} from './conversationMessenger.service';

const router = express.Router();

async function addActiveFlowNames(contacts: any[], organizationId: string) {
  const flowIds = [...new Set(contacts
    .map(contact => contact?.custom_attributes?.active_flow_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (!flowIds.length) return contacts;

  const { data, error } = await supabase
    .from('flows')
    .select('id, name')
    .eq('organization_id', organizationId)
    .in('id', flowIds);
  if (error) throw error;

  const names = new Map((data || []).map((flow: any) => [flow.id, flow.name]));
  return contacts.map(contact => {
    const flowId = contact?.custom_attributes?.active_flow_id;
    const flowName = flowId ? names.get(flowId) : null;
    return flowName
      ? { ...contact, custom_attributes: { ...contact.custom_attributes, active_flow_name: flowName } }
      : contact;
  });
}

// Gate explícito del catálogo de permisos: todos los roles actuales tienen
// conversations.read, así que esto documenta el contrato sin cambiar acceso.
// Las mutaciones sensible llevan gates adicionales por ruta.
router.use(requirePermission('conversations.read'));

// Fetch the most recent message per conversation without N+1 queries:
// repeatedly batch-fetch ordered messages for the still-uncovered ids.
async function fetchLatestMessagePerConversation(
  convIds: string[],
  select: string,
  extraEq?: { column: string; value: any }[]
): Promise<Map<string, any>> {
  const result = new Map<string, any>();
  let remaining = [...convIds];

  for (let round = 0; round < 3 && remaining.length > 0; round++) {
    let query = supabase
      .from('messages')
      .select(select)
      .in('conversation_id', remaining)
      .order('created_at', { ascending: false })
      .limit(Math.min(remaining.length * 25, 5000));

    for (const eq of extraEq || []) {
      query = query.eq(eq.column, eq.value);
    }

    const { data, error } = await query;
    if (error) {
      console.warn('[Conversations API] Batched message fetch failed:', error);
      break;
    }
    for (const msg of (data || []) as any[]) {
      if (!result.has(msg.conversation_id)) {
        result.set(msg.conversation_id, msg);
      }
    }
    remaining = remaining.filter((id) => !result.has(id));
  }

  return result;
}

// GET /api/conversations
// Query params: limit (max 200), offset | page, search (contact name/phone).
router.get('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 50, 1), 200);
    const pageParam = parseInt(req.query.page as string);
    const offsetParam = parseInt(req.query.offset as string);
    const offset = Number.isFinite(offsetParam) && offsetParam >= 0
      ? offsetParam
      : Number.isFinite(pageParam) && pageParam > 1
        ? (pageParam - 1) * limit
        : 0;
    const search = sanitizeSearchTerm(req.query.search);
    const requestedContactId = typeof req.query.contactId === 'string' ? req.query.contactId : '';
    const requestedContactIds = typeof req.query.contactIds === 'string'
      ? req.query.contactIds.split(',').filter(Boolean).slice(0, 100)
      : [];

    // Server-side search: resolve matching contacts first, then filter
    // conversations by contact_id. Keeps the tenant filter on both queries.
    let contactIdFilter: string[] | null = null;
    if (search) {
      const { data: matchContacts, error: contactsErr } = await supabase
        .from('contacts')
        .select('id')
        .eq('organization_id', orgId)
        .or(`profile_name.ilike.%${search}%,phone_number.ilike.%${search}%`)
        .limit(200);

      if (contactsErr) {
        console.error('[Conversations API] Search contacts error:', contactsErr);
        return res.status(500).json({ error: 'Failed to search conversations' });
      }
      contactIdFilter = (matchContacts || []).map((c: any) => c.id);
      if (contactIdFilter.length === 0) return res.json([]);
    }

    // 1. Fetch conversations + contacts (with bot_state inside contacts)
    let convQuery = supabase
      .from('conversations')
      // TODO(migración pendiente): cuando se aplique database/migrations/012_conversation_tags_potential.sql
      // en Supabase, restaurar 'tags, is_potential' en este select.
      .select('id, contact_id, last_message_at, status, assigned_to, created_at, platform_type, platform_connection_id, whatsapp_connection_id, organization_id, contacts(phone_number, profile_name, profile_picture, custom_attributes, bot_state)')
      .eq('organization_id', orgId)
      .order('last_message_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (contactIdFilter) {
      convQuery = convQuery.in('contact_id', contactIdFilter);
    }
    if (requestedContactId) {
      convQuery = convQuery.eq('contact_id', requestedContactId);
    }
    if (requestedContactIds.length > 0) {
      convQuery = convQuery.in('contact_id', requestedContactIds);
    }

    const { data: conversations, error } = await convQuery;

    if (error) {
      console.error('[Conversations API] DB Error:', error);
      return res.status(500).json({ error: 'Failed to fetch conversations' });
    }

    if (!conversations || conversations.length === 0) {
      return res.json([]);
    }

    const convIds = conversations.map((c: any) => c.id);

    // 2+3+3.5. Paralelizar la carga de agentes y de mensajes (último + no-leídos)
    const [agentsResult, messagesResult] = await Promise.all([
      // Agent names
      (async () => {
        const assignedUserIds = Array.from(new Set(conversations.map((c: any) => c.assigned_to).filter(Boolean)));
        const agentMap = new Map<string, any>();
        if (assignedUserIds.length > 0) {
          try {
            const { data: agentsData } = await supabase
              .from('users')
              .select('id, name, email, avatar_url')
              .in('id', assignedUserIds);
            if (agentsData) {
              agentsData.forEach((agent: any) => agentMap.set(agent.id, agent));
            }
          } catch (e) {
            console.warn('[Conversations API] Failed to fetch agent info:', e);
          }
        }
        return agentMap;
      })(),

      // 3+3.5. Query global de mensajes recientes para obtener el último de cada
      // conversación. Sin ventana de 7 días: antes las conversaciones antiguas
      // mostraban "Sin mensajes". Si una conversación no entra en el límite
      // global, se consulta su último mensaje individualmente.
      (async () => {
        const { data: msgs, error: msgsErr } = await supabase
          .from('messages')
          .select('conversation_id, content, created_at, direction')
          .in('conversation_id', convIds)
          .order('created_at', { ascending: false })
          .limit(2000);

        const lastMsgMap = new Map<string, string>();
        const lastInboundMessageMap = new Map<string, string>();
        const unreadMap = new Map<string, number>();

        if (msgsErr) {
          console.warn('[Conversations API] Failed to fetch last messages:', msgsErr);
        } else if (msgs) {
          for (const msg of msgs) {
            if (!lastMsgMap.has(msg.conversation_id)) {
              lastMsgMap.set(msg.conversation_id, msg.content);
            }
            if (msg.direction === 'inbound' && !lastInboundMessageMap.has(msg.conversation_id)) {
              lastInboundMessageMap.set(msg.conversation_id, msg.created_at);
            }
          }
        }

        const missingConvIds = convIds.filter((id: string) => !lastMsgMap.has(id));
        const missingInboundConvIds = convIds.filter((id: string) => !lastInboundMessageMap.has(id));

        // Batched fallbacks: antes había una query por conversación (N+1).
        // Ahora se agrupan en pocas consultas ordenadas.
        const [fallbackLast, fallbackInbound, unreadResult] = await Promise.all([
          missingConvIds.length
            ? fetchLatestMessagePerConversation(missingConvIds, 'conversation_id, content, created_at')
            : Promise.resolve(new Map<string, any>()),
          missingInboundConvIds.length
            ? fetchLatestMessagePerConversation(missingInboundConvIds, 'conversation_id, created_at', [{ column: 'direction', value: 'inbound' }])
            : Promise.resolve(new Map<string, any>()),
          supabase
            .from('messages')
            .select('conversation_id')
            .in('conversation_id', convIds)
            .eq('direction', 'inbound')
            .neq('status', 'read')
            .limit(10000)
        ]);

        for (const [convId, msg] of fallbackLast) {
          if (msg?.content !== undefined && msg?.content !== null) {
            lastMsgMap.set(convId, msg.content);
          }
        }

        for (const [convId, msg] of fallbackInbound) {
          if (msg?.created_at) {
            lastInboundMessageMap.set(convId, msg.created_at);
          }
        }

        const { data: unreadMsgs } = unreadResult;
        if (unreadMsgs) {
          for (const msg of unreadMsgs) {
            unreadMap.set(msg.conversation_id, (unreadMap.get(msg.conversation_id) || 0) + 1);
          }
        }

        return { lastMsgMap, lastInboundMessageMap, unreadMap };
      })(),
    ]);

    const agentMap = agentsResult;
    const { lastMsgMap, lastInboundMessageMap, unreadMap } = messagesResult;

    // Conexiones Cloud API de WhatsApp de la org (para distinguir Cloud API de QR/Baileys)
    const { data: cloudConns } = await supabase
      .from('platform_connections')
      .select('id')
      .eq('organization_id', orgId)
      .in('platform_type', ['whatsapp', 'whatsapp_cloud']);
    const cloudConnIds = new Set((cloudConns || []).map((c: any) => c.id));

    // 4. Format response
    const formattedConversations = conversations.map((conv: any) => {
      const storedPhone = conv.contacts?.phone_number || '';
      const phoneDigits = storedPhone.replace(/\D/g, '');
      const isSyntheticPhone = storedPhone.startsWith('lid:') || storedPhone.startsWith('jid:')
        || storedPhone.startsWith('ig:') || storedPhone.startsWith('fb:');
      const isLidPhone = isSyntheticPhone || storedPhone.endsWith('@lid') || storedPhone.length > 15 || phoneDigits.length > 15;
      const displayPhone = isLidPhone ? '' : storedPhone;

      return {
        _id: conv.id,
        id: conv.id,
        contactId: {
          id: conv.contact_id,
          _id: conv.contact_id,
          phoneNumber: displayPhone || 'Desconocido',
          name: (conv.contacts?.profile_name && conv.contacts.profile_name !== 'Sin nombre')
            ? conv.contacts.profile_name
            : (displayPhone || 'Sin nombre'),
          profilePicture: conv.contacts?.profile_picture || null,
          isGroup: conv.contacts?.custom_attributes?.is_group ||
                   conv.contacts?.phone_number?.includes('-') ||
                   (displayPhone && displayPhone.length > 15)
        },
        lastMessageAt: conv.last_message_at,
        lastInboundMessageAt: lastInboundMessageMap.get(conv.id) || null,
        lastMessageContent: lastMsgMap.get(conv.id) || 'Sin mensajes',
        channel: conv.platform_type || 'whatsapp',
        isCloudApi: cloudConnIds.has(conv.platform_connection_id),
        unreadCount: unreadMap.get(conv.id) || 0,
        status: conv.status,
        botState: conv.contacts?.bot_state || 'main_menu',
        assignedTo: conv.assigned_to,
        assignedAgent: conv.assigned_to ? agentMap.get(conv.assigned_to) || null : null,
        tags: Array.isArray(conv.tags) ? conv.tags : [],
        isPotential: Boolean(conv.is_potential),
        createdAt: conv.created_at
      };
    });

    res.json(formattedConversations);
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    console.error('[Conversations API] Error:', error);
    res.status(500).json({ error: 'Failed to fetch conversations' });
  }
});

// GET /api/conversations/pending-reply-count
// Counts conversations with at least one inbound message not marked as read.
router.get('/pending-reply-count', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    // Vía rápida: count(distinct) en SQL (requiere la función de la migración 013).
    // Evita traer todos los IDs de conversación + hasta 20k filas en cada poll.
    const { data: rpcCount, error: rpcError } = await supabase.rpc('pending_reply_conversation_count', { p_org: orgId });
    if (!rpcError && rpcCount !== null && rpcCount !== undefined) {
      return res.json({ count: Number(rpcCount) || 0 });
    }

    // Fallback (previo a aplicar la migración): lógica original.
    const { data: conversations, error: convError } = await supabase
      .from('conversations')
      .select('id')
      .eq('organization_id', orgId);

    if (convError) throw convError;

    const conversationIds = (conversations || []).map((c: any) => c.id).filter(Boolean);
    if (conversationIds.length === 0) return res.json({ count: 0 });

    const { data: unreadMessages, error: msgsError } = await supabase
      .from('messages')
      .select('conversation_id')
      .in('conversation_id', conversationIds)
      .eq('direction', 'inbound')
      .neq('status', 'read')
      .limit(20000);

    if (msgsError) throw msgsError;

    const pendingIds = new Set(
      (unreadMessages || [])
        .map((msg: any) => msg.conversation_id)
        .filter(Boolean)
    );

    res.json({ count: pendingIds.size });
  } catch (error: any) {
    console.error('[Conversations pending-reply-count] Error:', error);
    res.status(500).json({ error: 'Failed to count pending conversations' });
  }
});

// GET /api/conversations/:id/messages
router.get('/:id/messages', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
    const offset = parseInt(req.query.offset as string) || 0;

    const { data: messages } = await supabase
      .from('messages')
      .select('id, content, created_at, direction, type, status')
      .eq('conversation_id', req.params.id)
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    // Return in chronological order
    const formattedMessages = (messages || []).reverse().map((msg: any) => ({
      _id: msg.id,
      direction: msg.direction,
      content: msg.content,
      createdAt: msg.created_at,
      type: msg.type,
      status: msg.status
    }));

    // The agent is viewing this conversation → mark its inbound messages as read
    // so the "No leídos" count clears (fire-and-forget, non-blocking).
    void (async () => {
      try {
        await supabase
          .from('messages')
          .update({ status: 'read' })
          .eq('conversation_id', req.params.id)
          .eq('organization_id', orgId)
          .eq('direction', 'inbound')
          .neq('status', 'read');
      } catch (e: any) {
        console.warn('[Conversations] Failed to mark messages as read:', e?.message);
      }
    })();

    res.json(formattedMessages);
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// POST /api/conversations/:id/reactivate-bot — clears contact bot_state (handoff/capture)
// so the bot resumes responding to this conversation.
router.post('/:id/reactivate-bot', requirePermission('conversations.respond'), async (req, res) => {
  try {
    const { id } = req.params;
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data: conversation } = await supabase
      .from('conversations')
      .select('id, contact_id, contacts(custom_attributes)')
      .eq('id', id)
      .eq('organization_id', orgId)
      .single();

    if (!conversation?.contact_id) {
      return res.status(404).json({ error: 'Conversación no encontrada' });
    }

    const currentAttributes = (conversation as any)?.contacts?.custom_attributes || {};
    const { error } = await supabase
      .from('contacts')
      .update({
        bot_state: null,
        custom_attributes: { ...currentAttributes, flow_history: [] }
      })
      .eq('id', conversation.contact_id)
      .eq('organization_id', orgId);

    if (error) {
      return res.status(500).json({ error: 'No se pudo reactivar el bot' });
    }

    // Auditoría
    auditLogService.log({
      organizationId: orgId,
      userId: (req as any).user?.id,
      userEmail: (req as any).user?.email,
      action: 'REACTIVATE_BOT',
      resourceType: 'conversation',
      resourceId: id,
      details: 'Bot reactivado manualmente en la conversación',
      ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'localhost'
    });

    res.json({ success: true, message: 'Bot reactivado' });
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    res.status(500).json({ error: 'Failed to reactivate bot' });
  }
});

// POST /api/conversations/:id/send — envía por WhatsApp, Instagram o Messenger
router.post('/:id/send', requirePermission('conversations.respond'), async (req, res) => {
  try {
    const { id } = req.params;
    const { text, mediaUrl, mediaType, caption, location } = req.body;
    const locationLatitude = Number(location?.latitude);
    const locationLongitude = Number(location?.longitude);
    const hasLocation = !!location
      && Number.isFinite(locationLatitude)
      && Number.isFinite(locationLongitude)
      && locationLatitude >= -90 && locationLatitude <= 90
      && locationLongitude >= -180 && locationLongitude <= 180;

    if (!text && !mediaUrl && !hasLocation) {
      return res.status(400).json({ error: 'El mensaje, el archivo o la ubicación no pueden estar vacíos' });
    }

    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data: conversation, error: convError } = await supabase
      .from('conversations')
      .select('*, contacts(phone_number, platform_user_id, custom_attributes)')
      .eq('id', id)
      .eq('organization_id', orgId)
      .single();

    if (convError || !conversation) {
      return res.status(404).json({ error: 'Conversación no encontrada' });
    }

    const isMetaPlatform = conversation.platform_type === 'instagram' || conversation.platform_type === 'facebook_messenger';
    const metaRecipient = (conversation.contacts as any)?.platform_user_id
      || (conversation.contacts as any)?.custom_attributes?.instagram_id
      || (conversation.contacts as any)?.custom_attributes?.facebook_messenger_id;
    const storedPhone = conversation.contacts?.phone_number;
    const contactJid: string | undefined = (conversation.contacts as any)?.custom_attributes?.whatsapp_jid
      || (conversation as any).external_id;

    let correctedPhone = '';

    if (isMetaPlatform) {
      if (!metaRecipient) {
        return res.status(400).json({ error: 'El contacto no tiene un identificador de Meta registrado.' });
      }
    } else if (storedPhone) {
      const cleanPhone = storedPhone.replace(/\D/g, '');
      correctedPhone = cleanPhone;
      console.log(`[Conversations] Using stored phone: ${storedPhone} -> cleaned: ${cleanPhone}`);

      // Si el número tiene 9 dígitos y no empieza con código de país, asumimos que es de Perú
      if (cleanPhone.length === 9 && !cleanPhone.startsWith('51')) {
        correctedPhone = '51' + cleanPhone;
        console.log(`[Conversations] Converted 9-digit number to Peruvian format: ${correctedPhone}`);
      }
    } else if (contactJid) {
      // Extraer número del JID (ej: "51987654321@s.whatsapp.net" -> "51987654321")
      correctedPhone = contactJid.split('@')[0].split(':')[0].replace(/\D/g, '');
      console.log(`[Conversations] No phone_number, extracted from JID: ${contactJid} -> ${correctedPhone}`);
    }

    if (!isMetaPlatform && !correctedPhone) {
      return res.status(400).json({ 
        error: 'El contacto no tiene número de teléfono registrado. Puede que este contacto aún no haya enviado un mensaje.' 
      });
    }

    console.log(`[Conversations] Sending via provider: ${conversation.platform_type || 'baileys'}`);

    let savedMessage: any;
    let sendResult: any = null;

    // ── ROUTER DE PROVEEDOR ──────────────────────────────────────────────────
    // La conexión Cloud API se identifica por la presencia de platform_connection_id
    // (el platform_type puede ser 'whatsapp' o 'whatsapp_cloud').
    if (isMetaPlatform) {
      if (!conversation.platform_connection_id) {
        return res.status(503).json({ error: 'La conversación no tiene una conexión de Meta asociada.' });
      }
      const platformConn = await getActivePlatformConnection(
        conversation.platform_connection_id,
        orgId,
        [conversation.platform_type]
      );
      if (!platformConn) {
        return res.status(404).json({ error: 'La conexión de Meta no pertenece a esta organización o no está activa' });
      }
      const adapter = await multiPlatformService.getServiceAdapter(platformConn.id);
      if (hasLocation) {
        return res.status(400).json({ error: 'Este canal no permite enviar ubicaciones.' });
      }
      if (mediaUrl) {
        sendResult = await adapter.sendMediaMessage(metaRecipient, mediaUrl, {
          type: mediaType || 'image',
          caption: text || caption || '',
        });
      } else {
        sendResult = await adapter.sendTextMessage(metaRecipient, text.trim());
      }
    } else if ((conversation.platform_type === 'whatsapp_cloud' || conversation.platform_type === 'whatsapp') && conversation.platform_connection_id) {
      const cloudConn = await getActiveCloudConnection(conversation.platform_connection_id, orgId);
      if (!cloudConn) {
        return res.status(404).json({ error: 'La conexión de WhatsApp Cloud API no pertenece a esta organización o no está activa' });
      }
      const adapter = whatsappCloudService.createServiceAdapter(cloudConn);

      if (hasLocation) {
        if (!adapter.sendLocationMessage) {
          return res.status(400).json({ error: 'El proveedor no permite enviar ubicaciones.' });
        }
        sendResult = await adapter.sendLocationMessage(correctedPhone, {
          latitude: Number(location.latitude),
          longitude: Number(location.longitude),
          name: location.name,
          address: location.address,
        });
      } else if (mediaUrl) {
        const isBase64 = typeof mediaUrl === 'string' && mediaUrl.startsWith('data:');
        if (isBase64 && adapter.sendMediaBuffer) {
          sendResult = await adapter.sendMediaBuffer(correctedPhone, mediaUrl, {
            type: mediaType || 'image',
            caption: text || caption || '',
            filename: req.body.filename,
          });
        } else {
          sendResult = await adapter.sendMediaMessage(correctedPhone, mediaUrl, {
            type: mediaType || 'image',
            caption: text || caption || '',
          });
        }
      } else {
        sendResult = await adapter.sendTextMessage(correctedPhone, text.trim());
      }
    } else {
      const reqConnId = req.body.whatsapp_connection_id || req.body.connectionId;
      const selectedConnId = reqConnId || conversation.platform_connection_id || undefined;
      const { record, connection: activeConn } = await resolveActiveBaileysConnection(selectedConnId, orgId);
      if (selectedConnId && !record) {
        return res.status(404).json({ error: 'La conexión WhatsApp no pertenece a esta organización o no está activa' });
      }
      if (!activeConn) {
        return res.status(503).json({ error: 'WhatsApp no está conectado para esta organización. Por favor conecta el dispositivo primero.' });
      }

      const adapter = multiWhatsAppService.createWaServiceAdapter(activeConn);

      if (hasLocation) {
        if (!adapter.sendLocationMessage) {
          return res.status(400).json({ error: 'El proveedor no permite enviar ubicaciones.' });
        }
        sendResult = await adapter.sendLocationMessage(correctedPhone, {
          latitude: Number(location.latitude),
          longitude: Number(location.longitude),
          name: location.name,
          address: location.address,
        }, { jid: contactJid });
      } else if (mediaUrl) {
        sendResult = await adapter.sendMediaMessage(correctedPhone, mediaUrl, {
          jid: contactJid,
          type: mediaType || 'image',
          caption: text || caption || '',
        });
      } else {
        sendResult = await adapter.sendTextMessage(correctedPhone, text.trim(), { jid: contactJid });
      }
    }
    // ────────────────────────────────────────────────────────────────────────

    // Save message to DB
    const isBase64Media = typeof mediaUrl === 'string' && mediaUrl.startsWith('data:');
    // Extraer el id del proveedor (p.ej. wamid de WhatsApp Cloud API) del resultado
    // del envío. Se persiste en messages.whatsapp_message_id para que el webhook
    // de status (delivered/read/failed) pueda hacer match y actualizar los checks.
    const msgId =
      (sendResult as any)?.messages?.[0]?.id ||
      (sendResult as any)?.message_id ||
      (sendResult as any)?.id ||
      (sendResult as any)?.key?.id ||
      null;
    // Los stickers se guardan como 'image' en la BD (CHECK constraint), pero el
    // contenido conserva type:'sticker' para que el chat los dibuje sin burbuja.
    const dbMediaType = mediaType === 'sticker' ? 'image' : (mediaType || 'image');
    const mediaContent = mediaUrl
      ? {
          url: mediaUrl,
          type: mediaType || 'image',
          filename: req.body.filename || 'adjunto',
          caption: (isBase64Media ? req.body.caption : text) || '',
        }
      : null;

    const { data: msg, error: msgInsertError } = await insertOutboundMessage({
      organization_id: orgId,
      conversation_id: id,
      contact_id: conversation.contact_id,
      direction: 'outbound',
      type: hasLocation ? 'location' : mediaUrl ? dbMediaType : 'text',
      platform_type: conversation.platform_type,
      platform_connection_id: isMetaPlatform ? conversation.platform_connection_id : null,
      whatsapp_message_id: isMetaPlatform ? null : msgId,
      platform_message_id: isMetaPlatform ? msgId : null,
      content: hasLocation
        ? JSON.stringify({
            type: 'location',
            location: {
              latitude: Number(location.latitude),
              longitude: Number(location.longitude),
              name: location.name || undefined,
              address: location.address || undefined,
            },
          })
        : mediaContent
        ? JSON.stringify(mediaContent)
        : (text || '').trim(),
      status: 'sent',
      sent_by: (req as any).userId || null,
    }, true);
    if (msgInsertError) console.error('[Conversations] message insert error:', msgInsertError.message);

    savedMessage = msg;

    // Motor SLA: la respuesta del agente puede cerrar primera/respuesta SLA
    void onConversationMessage(orgId, id).catch(() => {});

    // Update conversation last_message_at
    await supabase
      .from('conversations')
      .update({ last_message_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', orgId);

    // El agente respondió → marcar inbound como leídos (fire-and-forget)
    void (async () => {
      try {
        await supabase
          .from('messages')
          .update({ status: 'read' })
          .eq('conversation_id', id)
          .eq('organization_id', orgId)
          .eq('direction', 'inbound')
          .neq('status', 'read');
      } catch (e: any) {
        console.warn('[Conversations] Failed to mark messages as read on reply:', e?.message);
      }
    })();

    res.json({
      _id: savedMessage?.id,
      direction: 'outbound',
      content: hasLocation
        ? {
            type: 'location',
            location: {
              latitude: Number(location.latitude),
              longitude: Number(location.longitude),
              name: location.name || undefined,
              address: location.address || undefined,
            },
          }
        : mediaContent || (text || '').trim(),
      createdAt: savedMessage?.created_at,
      type: hasLocation ? 'location' : mediaUrl ? (mediaType || 'image') : 'text',
      status: 'sent'
    });
  } catch (error: any) {
    if (sendQuotaError(res, error)) return;
    console.error('Error sending message:', error);
    res.status(500).json({ error: error.message || 'Error al enviar el mensaje' });
  }
});

// POST /api/conversations/start — Inicia una conversación nueva
// Con Cloud API: envía un template aprobado; Con Baileys: envía texto libre
router.post('/start', requirePermission('conversations.respond'), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { phoneNumber, text, templateName, languageCode, components, connectionId, provider } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: 'El número de teléfono es obligatorio' });
    }

    // Normalizar número
    const cleanPhone = phoneNumber.replace(/\D/g, '');
    const normalizedPhone = (cleanPhone.length === 9 && !cleanPhone.startsWith('51'))
      ? '51' + cleanPhone
      : cleanPhone;

    let conversationPlatformType = 'whatsapp';
    let platformConnectionId: string | null = null;
    let messageContent = '';
    let sendMessage: () => Promise<any>;

    if (provider === 'whatsapp_cloud' && connectionId) {
      if (!templateName) {
        return res.status(400).json({ error: 'Se requiere un template para iniciar conversaciones con Cloud API' });
      }

      const cloudConn = await getActiveCloudConnection(connectionId, orgId);
      if (!cloudConn) {
        return res.status(404).json({ error: 'La conexión Cloud API no pertenece a esta organización o no está activa' });
      }

      const adapter = whatsappCloudService.createServiceAdapter(cloudConn);
      sendMessage = () => adapter.sendTemplateMessage!(normalizedPhone, templateName, languageCode || 'es', components || []);
      conversationPlatformType = 'whatsapp_cloud';
      platformConnectionId = cloudConn.id;
      messageContent = `[Template: ${templateName}]`;
    } else {
      if (!text) {
        return res.status(400).json({ error: 'Se requiere un mensaje de texto para iniciar la conversación' });
      }

      const { record, connection: activeConn } = await resolveActiveBaileysConnection(connectionId, orgId);
      if (connectionId && !record) {
        return res.status(404).json({ error: 'La conexión WhatsApp no pertenece a esta organización o no está activa' });
      }
      if (!activeConn) {
        return res.status(503).json({ error: 'WhatsApp (Baileys) no está conectado' });
      }

      const adapter = multiWhatsAppService.createWaServiceAdapter(activeConn);
      sendMessage = () => adapter.sendTextMessage(normalizedPhone, text.trim());
      platformConnectionId = activeConn.id || null;
      messageContent = text.trim();
    }

    const { data: contact, error: contactError } = await supabase
      .from('contacts')
      .upsert({
        organization_id: orgId,
        phone_number: normalizedPhone,
        profile_name: 'Sin nombre',
        last_active_at: new Date().toISOString(),
      }, { onConflict: 'organization_id,phone_number' })
      .select()
      .single();

    if (contactError || !contact) {
      return res.status(500).json({ error: 'No se pudo crear el contacto' });
    }

    await sendMessage();

    // Buscar conversación existente o crear una nueva
    let { data: conversation } = await supabase
      .from('conversations')
      .select('*')
      .eq('organization_id', orgId)
      .eq('contact_id', contact.id)
      .eq('platform_type', conversationPlatformType)
      .eq('platform_connection_id', platformConnectionId)
      .maybeSingle();

    if (!conversation) {
      const { data: newConv } = await supabase
        .from('conversations')
        .insert({
          organization_id: orgId,
          contact_id: contact.id,
          platform_type: conversationPlatformType,
          platform_connection_id: platformConnectionId,
          status: 'open',
          last_message_at: new Date().toISOString(),
        })
        .select()
        .single();
      conversation = newConv;
    }

    // Guardar el mensaje enviado
    if (conversation) {
      const { error: startMsgErr } = await insertOutboundMessage({
        organization_id: orgId,
        conversation_id: conversation.id,
        contact_id: contact.id,
        direction: 'outbound',
        type: 'text',
        platform_type: conversationPlatformType,
        platform_connection_id: platformConnectionId,
        content: messageContent,
        status: 'sent',
        sent_by: (req as any).userId || null,
      }, true);
      if (startMsgErr) console.error('[Conversations/start] message insert error:', startMsgErr.message);

      void onConversationMessage(orgId, conversation.id).catch(() => {});

      await supabase
        .from('conversations')
        .update({ last_message_at: new Date().toISOString() })
        .eq('id', conversation.id)
        .eq('organization_id', orgId);
    }

    res.json({
      success: true,
      conversation,
      contact,
    });
  } catch (error: any) {
    if (sendQuotaError(res, error)) return;
    console.error('[Conversations/start] Error:', error);
    res.status(500).json({ error: error.message || 'Error al iniciar la conversación' });
  }
});

// PATCH /api/conversations/:id - update tags / potential flag
router.patch('/:id', requirePermission('conversations.respond'), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const updates: Record<string, any> = {};

    if (req.body.tags !== undefined) {
      if (!Array.isArray(req.body.tags)) {
        return res.status(400).json({ error: 'tags debe ser un arreglo' });
      }
      const tags = Array.from(new Set(
        req.body.tags
          .filter((t: any) => typeof t === 'string')
          .map((t: string) => t.trim())
          .filter((t: string) => t.length > 0 && t.length <= 32)
      )).slice(0, 20);
      updates.tags = tags;
    }

    if (req.body.isPotential !== undefined) {
      updates.is_potential = Boolean(req.body.isPotential);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No hay campos para actualizar' });
    }

    const { data, error } = await supabase
      .from('conversations')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('id, tags, is_potential')
      .maybeSingle();

    if (error) {
      console.error('[Conversations PATCH] Error:', error);
      // TODO(migración pendiente): tags/is_potential requieren database/migrations/012_conversation_tags_potential.sql
      if (error.code === '42703') {
        return res.status(503).json({ error: 'Tags no disponibles: falta aplicar la migración 012 en la base de datos' });
      }
      return res.status(500).json({ error: 'Failed to update conversation' });
    }
    if (!data) return res.status(404).json({ error: 'Conversation not found' });

    res.json({
      id: data.id,
      tags: Array.isArray(data.tags) ? data.tags : [],
      isPotential: Boolean(data.is_potential),
    });
  } catch (error: any) {
    console.error('[Conversations PATCH] Error:', error);
    res.status(500).json({ error: error.message || 'Failed to update conversation' });
  }
});

// DELETE /api/conversations/:id
// DELETE es destructivo: se reserva a roles con conversations.assign
// (staff/admin/super_admin). Los agents no tienen ese permiso en el catálogo.
router.delete('/:id', requirePermission('conversations.assign'), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', req.params.id)
      .eq('organization_id', orgId);

    if (error) throw error;
    res.json({ success: true });
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    console.error('Error deleting conversation:', error);
    res.status(500).json({ error: 'Failed to delete conversation' });
  }
});

// GET /api/contacts - Get all contacts with platform info
// Query params: limit (max 500), offset | page, search (name/phone).
router.post('/contacts/parse-excel', express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'El archivo Excel está vacío o no se pudo leer.' });
    }
    const workbook = XLSX.read(req.body, { type: 'buffer', cellDates: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return res.status(400).json({ error: 'El archivo no contiene hojas para importar.' });

    const worksheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, defval: '' }) as string[][];
    const normalize = (value: unknown) => String(value || '').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const headerIndex = matrix.slice(0, 12).findIndex(row => row.some(cell => ['nombre', 'name', 'cliente', 'contacto', 'razonsocial'].includes(normalize(cell))));
    if (headerIndex < 0) return res.status(400).json({ error: 'No encontramos encabezados de clientes en la primera hoja. Usa “Nombre” o “Name”.' });

    const rows = matrix.slice(headerIndex).map(row => row.map(cell => String(cell ?? '').trim()));
    if (rows.length > 10_001) return res.status(400).json({ error: 'El archivo supera el límite de 10,000 filas. Divídelo en partes más pequeñas.' });
    res.json({ rows });
  } catch (error) {
    console.error('[Contacts] Error parsing client Excel:', error);
    res.status(400).json({ error: 'No se pudo leer el Excel. Comprueba que sea un archivo .xls o .xlsx válido.' });
  }
});

router.get('/contacts', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 100, 1), 500);
    const pageParam = parseInt(req.query.page as string);
    const offsetParam = parseInt(req.query.offset as string);
    const offset = Number.isFinite(offsetParam) && offsetParam >= 0
      ? offsetParam
      : Number.isFinite(pageParam) && pageParam > 1
        ? (pageParam - 1) * limit
        : 0;
    const search = sanitizeSearchTerm(req.query.search);

    let query = supabase
      .from('contacts')
      .select('*')
      .eq('organization_id', orgId)
      .order('last_active_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (search) {
      query = query.or(`profile_name.ilike.%${search}%,phone_number.ilike.%${search}%`);
    }

    const { data: contacts, error } = await query;

    if (error) {
      console.error('Error fetching contacts:', error);
      return res.status(500).json({ error: 'Failed to fetch contacts' });
    }

    // Log para debug: ver qué datos están llegando
    if (contacts && contacts.length > 0) {
      console.log('[Contacts API] First contact:', contacts[0]);
    }

    res.json(await addActiveFlowNames(contacts || [], orgId));
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    console.error('Error fetching contacts:', error);
    res.status(500).json({ error: 'Failed to fetch contacts' });
  }
});

// GET /api/conversations/contacts/paged - V6: directorio paginado en servidor.
// Devuelve { items, total } para que el frontend no tenga que descargar la
// colección completa. Soporta search (nombre/teléfono) y sort (recent|name).
// Los filtros de canal/agente/estado siguen resolviéndose en cliente porque
// dependen de normalización multi-campo (detectChannel) que no es portable
// a SQL de forma fiable.
router.get('/contacts/paged', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 24, 1), 100);
    const offsetParam = parseInt(req.query.offset as string);
    const pageParam = parseInt(req.query.page as string);
    const offset = Number.isFinite(offsetParam) && offsetParam >= 0
      ? offsetParam
      : Number.isFinite(pageParam) && pageParam > 1
        ? (pageParam - 1) * limit
        : 0;
    const search = sanitizeSearchTerm(req.query.search);
    const sort = ['oldest', 'name_asc', 'name_desc'].includes(String(req.query.sort))
      ? String(req.query.sort)
      : 'recent';

    let query = supabase
      .from('contacts')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId);

    if (search) {
      query = query.or(`profile_name.ilike.%${search}%,phone_number.ilike.%${search}%`);
    }

    if (sort === 'name_asc') {
      query = query.order('profile_name', { ascending: true, nullsFirst: false });
    } else if (sort === 'name_desc') {
      query = query.order('profile_name', { ascending: false, nullsFirst: false });
    } else {
      const ascending = sort === 'oldest';
      query = query
        .order('last_active_at', { ascending, nullsFirst: false })
        .order('created_at', { ascending, nullsFirst: false });
    }

    const { data: contacts, count, error } = await query.range(offset, offset + limit - 1);

    if (error) {
      console.error('Error fetching paged contacts:', error);
      return res.status(500).json({ error: 'Failed to fetch contacts' });
    }

    res.json({ items: await addActiveFlowNames(contacts || [], orgId), total: count ?? 0 });
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    console.error('Error fetching paged contacts:', error);
    res.status(500).json({ error: 'Failed to fetch contacts' });
  }
});

// GET /api/conversations/:id - single conversation with the same shape as the
// list endpoint. Used for deep links to conversations outside the loaded pages.
// NOTE: must stay registered AFTER /contacts and /pending-reply-count so the
// single-segment param does not swallow those routes.
router.get('/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;

    const { data: conv, error } = await supabase
      .from('conversations')
      // TODO(migración pendiente): igual que en GET /, restaurar 'tags, is_potential'
      // cuando se aplique database/migrations/012_conversation_tags_potential.sql.
      .select('id, contact_id, last_message_at, status, assigned_to, created_at, platform_type, platform_connection_id, whatsapp_connection_id, organization_id, contacts(phone_number, profile_name, profile_picture, custom_attributes, bot_state)')
      .eq('id', id)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (error) {
      console.error('[Conversations API] Single fetch error:', error);
      return res.status(500).json({ error: 'Failed to fetch conversation' });
    }
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    const convId = conv.id;

    const [lastMsgRes, lastInboundRes, unreadRes, agentRes, cloudRes] = await Promise.all([
      supabase
        .from('messages')
        .select('content, created_at')
        .eq('conversation_id', convId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('messages')
        .select('created_at')
        .eq('conversation_id', convId)
        .eq('direction', 'inbound')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', convId)
        .eq('direction', 'inbound')
        .neq('status', 'read'),
      conv.assigned_to
        ? supabase
            .from('users')
            .select('id, name, email, avatar_url')
            .eq('id', conv.assigned_to)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('platform_connections')
        .select('id')
        .eq('organization_id', orgId)
        .eq('id', conv.platform_connection_id)
        .in('platform_type', ['whatsapp', 'whatsapp_cloud'])
        .maybeSingle(),
    ]);

    if (lastMsgRes.error) console.warn('[Conversations API] last message error:', lastMsgRes.error);
    if (lastInboundRes.error) console.warn('[Conversations API] last inbound error:', lastInboundRes.error);
    if (unreadRes.error) console.warn('[Conversations API] unread count error:', unreadRes.error);

    // El join contacts se tipa como array aunque en runtime es objeto (muchos-a-uno).
    const contact: any = (conv as any).contacts;
    const storedPhone = contact?.phone_number || '';
    const phoneDigits = storedPhone.replace(/\D/g, '');
    const isSyntheticPhone = storedPhone.startsWith('lid:') || storedPhone.startsWith('jid:')
      || storedPhone.startsWith('ig:') || storedPhone.startsWith('fb:');
    const isLidPhone = isSyntheticPhone || storedPhone.endsWith('@lid') || storedPhone.length > 15 || phoneDigits.length > 15;
    const displayPhone = isLidPhone ? '' : storedPhone;

    res.json({
      _id: conv.id,
      id: conv.id,
      contactId: {
        id: conv.contact_id,
        _id: conv.contact_id,
        phoneNumber: displayPhone || 'Desconocido',
        name: (contact?.profile_name && contact.profile_name !== 'Sin nombre')
          ? contact.profile_name
          : (displayPhone || 'Sin nombre'),
        profilePicture: contact?.profile_picture || null,
        isGroup: contact?.custom_attributes?.is_group ||
                 contact?.phone_number?.includes('-') ||
                 (displayPhone && displayPhone.length > 15)
      },
      lastMessageAt: conv.last_message_at,
      lastInboundMessageAt: lastInboundRes.data?.created_at || null,
      lastMessageContent: lastMsgRes.data?.content ?? 'Sin mensajes',
      channel: conv.platform_type || 'whatsapp',
      isCloudApi: Boolean(cloudRes.data),
      unreadCount: unreadRes.count || 0,
      status: conv.status,
      botState: contact?.bot_state || 'main_menu',
      assignedTo: conv.assigned_to,
      assignedAgent: conv.assigned_to ? agentRes.data || null : null,
      tags: [],
      isPotential: false,
      createdAt: conv.created_at
    });
  } catch (error) {
    if (sendQuotaError(res, error)) return;
    console.error('[Conversations API] Single fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

export default router;


