import { supabase } from '../../core/config/supabase';
import { multiWhatsAppService } from '../integrations/multiWhatsAppService';
import { whatsappCloudService } from '../integrations/platform/whatsappCloudService';
import { multiPlatformService } from '../integrations/platform/multiPlatformService';
import { onConversationMessage } from '../sla/slaEngine.service';

/**
 * H7 — Messenger centralizado de conversaciones.
 *
 * Punto único de entrega de mensajes salientes por el canal de la conversación
 * (WhatsApp Baileys, WhatsApp Cloud API, Instagram, Facebook Messenger).
 * Lo usan el endpoint del Inbox, el envío de encuestas CSAT y las funciones
 * de IA (sugerencia/auto-respuesta). Todo mensaje enviado queda persistido en
 * `messages` como outbound y dispara los hooks de SLA.
 */

export class SendMessageError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Inserta un mensaje saliente con sender_type/sent_by (migración 016).
 * Si las columnas aún no existen (42703), reintenta sin ellas para no romper
 * el envío de mensajes en el esquema provisional.
 */
export async function insertOutboundMessage(payload: Record<string, any>, withSender = true) {
  const base = { ...payload };
  if (withSender) {
    base.sender_type = base.sender_type || 'agent';
    if (!base.sent_by) base.sent_by = null;
  }
  const { data, error } = await supabase.from('messages').insert(base).select().single();
  if (error && error.code === '42703' && withSender) {
    const { sender_type, sent_by, ...rest } = base;
    void sender_type; void sent_by;
    return supabase.from('messages').insert(rest).select().single();
  }
  return { data, error };
}

export async function getActivePlatformConnection(
  connectionId: string,
  organizationId: string,
  platformTypes: string[]
) {
  const { data, error } = await supabase
    .from('platform_connections')
    .select('*')
    .eq('id', connectionId)
    .eq('organization_id', organizationId)
    .eq('status', 'connected')
    .in('platform_type', platformTypes)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function getActiveCloudConnection(connectionId: string, organizationId: string) {
  const data = await getActivePlatformConnection(connectionId, organizationId, ['whatsapp', 'whatsapp_cloud']);
  if (!data) return null;

  await whatsappCloudService.initializeConnection(data);
  const connection = whatsappCloudService.getConnection(data.id);
  if (!connection || connection.organizationId !== organizationId || connection.status !== 'connected') {
    return null;
  }
  return connection;
}

export async function resolveActiveBaileysConnection(connectionId: string | undefined, organizationId: string) {
  const connections = multiWhatsAppService.getOrganizationConnections(organizationId);
  const selectedConnectionId = connectionId || connections.find((connection: any) => connection.status === 'connected')?.id;

  if (!selectedConnectionId) return { record: null, connection: null };

  const { data: record, error } = await supabase
    .from('whatsapp_connections')
    .select('*')
    .eq('id', selectedConnectionId)
    .eq('organization_id', organizationId)
    .eq('status', 'connected')
    .maybeSingle();

  if (error) throw error;

  const connection = record
    ? connections.find((item: any) => item.id === record.id && item.status === 'connected')
    : null;
  return { record, connection };
}

export interface ConversationForSend {
  id: string;
  organization_id: string;
  contact_id: string | null;
  platform_type: string | null;
  platform_connection_id: string | null;
  external_id?: string | null;
  contacts?: any;
}

export interface SendTextOptions {
  /** userId que origina el envío (agente). null/undefined = sistema/IA. */
  sentBy?: string | null;
  /** 'agent' (default) | 'bot' | 'system' — registrado en sender_type si existe. */
  senderType?: 'agent' | 'bot' | 'system';
  /** Marcador para deduplicar envíos automáticos (p.ej. 'csat', 'ai-autoreply'). */
  dedupeKey?: string;
}

/**
 * Envía un mensaje de TEXTO por el canal de la conversación y lo persiste.
 * Lanza SendMessageError con status HTTP apropiado ante errores de validación
 * o de conexión; otros errores (p.ej. cuota) se propagan tal cual.
 */
export async function sendConversationText(
  orgId: string,
  conversation: ConversationForSend,
  text: string,
  opts: SendTextOptions = {}
): Promise<{ message: any; sendResult: any }> {
  const body = text?.trim();
  if (!body) throw new SendMessageError(400, 'El mensaje no puede estar vacío');

  const isMetaPlatform = conversation.platform_type === 'instagram' || conversation.platform_type === 'facebook_messenger';
  const metaRecipient = conversation.contacts?.platform_user_id
    || conversation.contacts?.custom_attributes?.instagram_id
    || conversation.contacts?.custom_attributes?.facebook_messenger_id;
  const storedPhone = conversation.contacts?.phone_number;
  const contactJid: string | undefined = conversation.contacts?.custom_attributes?.whatsapp_jid
    || conversation.external_id || undefined;

  let correctedPhone = '';

  if (isMetaPlatform) {
    if (!metaRecipient) {
      throw new SendMessageError(400, 'El contacto no tiene un identificador de Meta registrado.');
    }
  } else if (storedPhone) {
    const cleanPhone = storedPhone.replace(/\D/g, '');
    correctedPhone = cleanPhone;
    if (cleanPhone.length === 9 && !cleanPhone.startsWith('51')) {
      correctedPhone = '51' + cleanPhone;
    }
  } else if (contactJid) {
    correctedPhone = contactJid.split('@')[0].split(':')[0].replace(/\D/g, '');
  }

  if (!isMetaPlatform && !correctedPhone) {
    throw new SendMessageError(400, 'El contacto no tiene número de teléfono registrado.');
  }

  let sendResult: any = null;

  if (isMetaPlatform) {
    if (!conversation.platform_connection_id) {
      throw new SendMessageError(503, 'La conversación no tiene una conexión de Meta asociada.');
    }
    const platformConn = await getActivePlatformConnection(
      conversation.platform_connection_id,
      orgId,
      [conversation.platform_type as string]
    );
    if (!platformConn) {
      throw new SendMessageError(404, 'La conexión de Meta no pertenece a esta organización o no está activa');
    }
    const adapter = await multiPlatformService.getServiceAdapter(platformConn.id);
    sendResult = await adapter.sendTextMessage(metaRecipient, body);
  } else if ((conversation.platform_type === 'whatsapp_cloud' || conversation.platform_type === 'whatsapp') && conversation.platform_connection_id) {
    const cloudConn = await getActiveCloudConnection(conversation.platform_connection_id, orgId);
    if (!cloudConn) {
      throw new SendMessageError(404, 'La conexión de WhatsApp Cloud API no pertenece a esta organización o no está activa');
    }
    const adapter = whatsappCloudService.createServiceAdapter(cloudConn);
    sendResult = await adapter.sendTextMessage(correctedPhone, body);
  } else {
    const { connection: activeConn } = await resolveActiveBaileysConnection(conversation.platform_connection_id || undefined, orgId);
    if (!activeConn) {
      throw new SendMessageError(503, 'WhatsApp no está conectado para esta organización.');
    }
    const adapter = multiWhatsAppService.createWaServiceAdapter(activeConn);
    sendResult = await adapter.sendTextMessage(correctedPhone, body, { jid: contactJid });
  }

  const msgId =
    (sendResult as any)?.messages?.[0]?.id ||
    (sendResult as any)?.message_id ||
    (sendResult as any)?.id ||
    (sendResult as any)?.key?.id ||
    null;

  const { data: msg, error: msgInsertError } = await insertOutboundMessage({
    organization_id: orgId,
    conversation_id: conversation.id,
    contact_id: conversation.contact_id,
    direction: 'outbound',
    type: 'text',
    platform_type: conversation.platform_type,
    platform_connection_id: isMetaPlatform ? conversation.platform_connection_id : null,
    whatsapp_message_id: isMetaPlatform ? null : msgId,
    platform_message_id: isMetaPlatform ? msgId : null,
    content: body,
    status: 'sent',
    sent_by: opts.sentBy ?? null,
    sender_type: opts.senderType || 'agent',
    ...(opts.dedupeKey ? { metadata: { dedupe_key: opts.dedupeKey } } : {}),
  }, true);
  if (msgInsertError) console.error('[Messenger] message insert error:', msgInsertError.message);

  void onConversationMessage(orgId, conversation.id).catch(() => {});

  await supabase
    .from('conversations')
    .update({ last_message_at: new Date().toISOString() })
    .eq('id', conversation.id)
    .eq('organization_id', orgId);

  void (async () => {
    try {
      await supabase
        .from('messages')
        .update({ status: 'read' })
        .eq('conversation_id', conversation.id)
        .eq('organization_id', orgId)
        .eq('direction', 'inbound')
        .neq('status', 'read');
    } catch (e: any) {
      console.warn('[Messenger] Failed to mark messages as read:', e?.message);
    }
  })();

  return { message: msg, sendResult };
}

/**
 * Carga la conversación con los datos de contacto necesarios para enviar.
 * Devuelve null si no existe o no pertenece a la organización.
 */
export async function loadConversationForSend(orgId: string, conversationId: string) {
  const { data: conversation, error } = await supabase
    .from('conversations')
    .select('*, contacts(phone_number, platform_user_id, custom_attributes)')
    .eq('id', conversationId)
    .eq('organization_id', orgId)
    .single();
  if (error || !conversation) return null;
  return conversation as ConversationForSend;
}
