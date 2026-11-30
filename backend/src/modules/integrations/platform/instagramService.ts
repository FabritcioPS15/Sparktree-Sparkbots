import axios from 'axios';
import { supabase } from '../../../core/config/supabase';
import { billingService } from '../../billing/billing.service';
import { normalizeMessageType } from '../../../shared/utils/messageType';
import { handleIncomingMessage } from '../../bots/engine/flow-core';
import { BasePlatformService, PlatformConnection, PlatformMessage, PlatformServiceAdapter } from './basePlatformService';
import { getMetaErrorMessage, getMetaGraphBaseUrl, getMetaWebhookVerifyToken } from './metaGraph';

export class InstagramService extends BasePlatformService {
  private processingMessages = new Map<string, Promise<void>>();

  getPlatformType(): 'instagram' {
    return 'instagram';
  }

  async initializeConnection(connectionData: any): Promise<void> {
    const initialConfig = connectionData.config || {};
    const connection: PlatformConnection = {
      id: connectionData.id,
      userId: connectionData.user_id,
      organizationId: connectionData.organization_id,
      platformType: 'instagram',
      displayName: connectionData.display_name,
      platformAccountId: connectionData.platform_account_id || initialConfig.instagram_business_account_id,
      status: connectionData.status || 'disconnected',
      config: { ...initialConfig },
      lastConnectedAt: connectionData.last_connected_at ? new Date(connectionData.last_connected_at) : undefined
    };

    this.connections.set(connection.id, connection);

    const { data: instaConfig, error } = await supabase
      .from('instagram_configs')
      .select('*')
      .eq('platform_connection_id', connection.id)
      .maybeSingle();

    if (error) {
      console.warn(`[Instagram] No se pudo cargar la configuración: ${getMetaErrorMessage(error)}`);
    }

    connection.config = { ...connection.config, ...(instaConfig || {}) };
    connection.platformAccountId = connection.config.instagram_business_account_id || connection.platformAccountId;

    if (connection.status === 'connected') {
      try {
        await this.subscribeToPage(connection, connection.config);
      } catch (error) {
        const safeError = this.toSafeError(error, 'No se pudo suscribir la página de Instagram');
        console.error(`[Instagram] ${safeError.message}`);
        await this.markConnectionError(connection.id);
        throw safeError;
      }
    }
  }

  async startConnection(connectionId: string): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection) throw new Error('Instagram connection not found');

    try {
      const instaConfig = await this.loadConfig(connectionId, connection.config);
      const { pageId, instagramAccountId, accessToken } = this.requireConfig(instaConfig);

      const response = await axios.get(`${getMetaGraphBaseUrl()}/${pageId}`, {
        params: {
          fields: 'id,name,instagram_business_account{id,username,name,profile_picture_url}',
          access_token: accessToken
        }
      });

      if (response.data?.id !== pageId) {
        throw new Error('La página devuelta por Meta no coincide con facebook_page_id');
      }

      if (response.data?.instagram_business_account?.id !== instagramAccountId) {
        throw new Error('La cuenta de Instagram devuelta por Meta no coincide con instagram_business_account_id');
      }

      connection.config = instaConfig;
      await this.subscribeToPage(connection, instaConfig);
      await this.updateConnectionStatus(connectionId, 'connected', instagramAccountId);
    } catch (error) {
      const safeError = this.toSafeError(error, 'No se pudo iniciar la conexión de Instagram');
      console.error(`[Instagram] ${safeError.message}`);
      await this.markConnectionError(connectionId);
      throw safeError;
    }
  }

  async deleteConnection(connectionId: string, userId: string): Promise<void> {
    const connection = this.connections.get(connectionId);
    let config = connection?.config || {};

    try {
      config = await this.loadConfig(connectionId, config);
    } catch (error) {
      console.warn(`[Instagram] No se pudo cargar la configuración para eliminar la suscripción: ${getMetaErrorMessage(error)}`);
    }

    const pageId = config.facebook_page_id;
    const accessToken = config.access_token;

    if (pageId && accessToken) {
      try {
        await axios.delete(`${getMetaGraphBaseUrl()}/${pageId}/subscribed_apps`, {
          params: { access_token: accessToken }
        });
      } catch (error) {
        console.warn(`[Instagram] No se pudo eliminar la suscripción de Meta: ${getMetaErrorMessage(error)}`);
      }
    } else {
      console.warn('[Instagram] No se pudo eliminar la suscripción de Meta: configuración incompleta');
    }

    const { error: connectionError } = await supabase
      .from('platform_connections')
      .delete()
      .eq('id', connectionId)
      .eq('user_id', userId);

    if (connectionError) {
      throw new Error(`No se pudo eliminar la conexión de Instagram: ${connectionError.message}`);
    }

    this.connections.delete(connectionId);

    const { error: configError } = await supabase
      .from('instagram_configs')
      .delete()
      .eq('platform_connection_id', connectionId);

    if (configError) {
      throw new Error(`No se pudo eliminar la configuración de Instagram: ${configError.message}`);
    }
  }

  async processIncomingMessage(rawMessage: any, connection: PlatformConnection): Promise<void> {
    const entries = Array.isArray(rawMessage?.entry) ? rawMessage.entry : [];
    let firstError: unknown;

    for (const entry of entries) {
      const messagingEvents = Array.isArray(entry?.messaging) ? entry.messaging : [];

      for (const messaging of messagingEvents) {
        if (!messaging?.message || messaging.is_echo === true || messaging.message.is_echo === true) {
          continue;
        }

        try {
          await this.processMessagingEvent(messaging, connection);
        } catch (error) {
          const safeError = this.toSafeError(error, 'No se pudo procesar un mensaje de Instagram');
          console.error(`[Instagram] ${safeError.message}`);
          firstError ||= safeError;
        }
      }
    }

    if (firstError) throw firstError;
  }

  async handleWebhook(req: any, res: any): Promise<void> {
    const body = req.body;
    if (body?.object !== 'instagram' || !Array.isArray(body?.entry)) {
      res.status(400).json({ error: 'Invalid Instagram webhook payload' });
      return;
    }

    let missingConnection = false;
    let invalidEntry = false;
    let firstError: unknown;

    for (const entry of body.entry) {
      if (!entry?.id) {
        invalidEntry = true;
        continue;
      }

      const connection = this.findConnectionByAccountId(entry.id);
      if (!connection) {
        missingConnection = true;
        console.warn(`[Instagram] No se encontró conexión para la cuenta ${entry.id}`);
        continue;
      }

      try {
        await this.processIncomingMessage({ ...body, entry: [entry] }, connection);
      } catch (error) {
        firstError ||= error;
      }
    }

    if (firstError) throw firstError;
    if (invalidEntry) {
      res.status(400).json({ error: 'Instagram webhook entry is missing id' });
      return;
    }
    if (missingConnection) {
      res.status(404).json({ error: 'Connection not found' });
      return;
    }

    res.status(200).json({ status: 'ok' });
  }

  async verifyWebhook(req: any, res: any): Promise<void> {
    const expectedToken = getMetaWebhookVerifyToken();
    if (!expectedToken) {
      res.status(503).json({ error: 'Meta webhook verification is not configured' });
      return;
    }

    if (
      req.query['hub.mode'] === 'subscribe' &&
      typeof req.query['hub.verify_token'] === 'string' &&
      req.query['hub.verify_token'] === expectedToken &&
      req.query['hub.challenge'] !== undefined
    ) {
      res.status(200).send(String(req.query['hub.challenge']));
      return;
    }

    res.status(403).json({ error: 'Verification failed' });
  }

  async getConnectionStatus(connectionId: string): Promise<any> {
    const connection = this.connections.get(connectionId);
    if (!connection) return null;

    let config = connection.config;
    try {
      config = await this.loadConfig(connectionId, config);
    } catch (error) {
      console.warn(`[Instagram] No se pudo actualizar la configuración en memoria: ${getMetaErrorMessage(error)}`);
    }

    return {
      id: connection.id,
      platformType: connection.platformType,
      status: connection.status,
      displayName: connection.displayName,
      platformAccountId: connection.platformAccountId,
      instagramBusinessAccountId: config.instagram_business_account_id,
      facebookPageId: config.facebook_page_id,
      lastConnectedAt: connection.lastConnectedAt
    };
  }

  createServiceAdapter(connection: PlatformConnection): PlatformServiceAdapter {
    return {
      sendTextMessage: async (to: string, body: string) => {
        return this.sendGraphMessage(connection, to, { text: body });
      },

      sendButtonMessage: async (to: string, bodyText: string, buttons: any[]) => {
        const quickReplies = buttons.map((btn, index) => ({
          content_type: 'text',
          title: btn.text || btn.title || `Opción ${index + 1}`,
          payload: String(btn.id ?? btn.value ?? btn.payload ?? `btn-${index + 1}`)
        }));

        const response = await this.sendGraphMessage(connection, to, {
          text: bodyText,
          quick_replies: quickReplies
        });

        const buttonMapping: Record<string, string> = {};
        buttons.forEach((btn, index) => {
          buttonMapping[String(index + 1)] = String(btn.id ?? btn.value ?? btn.payload ?? `btn-${index + 1}`);
        });

        return { ...response, buttonMapping, isNumericButtons: false };
      },

      sendMediaMessage: async (to: string, url: string, options?: any) => {
        const requestedType = String(options?.type || options?.mediaType || 'image').toLowerCase();
        const attachmentType = requestedType === 'image' || requestedType === 'video' ? requestedType : 'file';

        return this.sendGraphMessage(connection, to, {
          attachment: {
            type: attachmentType,
            payload: { url, is_reusable: true }
          }
        });
      }
    };
  }

  private async processMessagingEvent(messaging: any, connection: PlatformConnection): Promise<void> {
    const message = this.parseInstagramMessage(messaging);
    if (!message) return;

    const key = `${connection.organizationId}:${message.id}`;
    const pending = this.processingMessages.get(key);
    if (pending) {
      await pending;
      return;
    }

    const task = this.processParsedMessage(message, messaging.sender.id, connection);
    this.processingMessages.set(key, task);

    try {
      await task;
    } finally {
      if (this.processingMessages.get(key) === task) {
        this.processingMessages.delete(key);
      }
    }
  }

  private async processParsedMessage(message: PlatformMessage, senderId: string, connection: PlatformConnection): Promise<void> {
    const { contact, conversation, isDuplicate } = await this.saveMessageData(message, senderId, connection);
    if (isDuplicate) return;

    console.log(`[Instagram] Incoming message from ${senderId} on connection ${connection.displayName}`);

    const organizationConfig = {
      organizationId: connection.organizationId,
      conversationId: conversation.id,
      contactId: contact.id,
      platformConnectionId: connection.id,
      platformType: 'instagram',
      senderId
    };

    const formattedMessage = this.formatMessageForFlow(message, senderId);
    if (message.type === 'interactive') {
      const replyText = message.interactive?.quick_reply?.payload || message.interactive?.quick_reply?.text || '';
      formattedMessage.type = 'text';
      formattedMessage.text = { body: replyText };
    }

    await handleIncomingMessage(formattedMessage, senderId, organizationConfig, this.createServiceAdapter(connection));
  }

  private async sendGraphMessage(connection: PlatformConnection, to: string, message: Record<string, any>): Promise<any> {
    await billingService.consumeUsage(connection.organizationId, { messages: 1 });
    const config = await this.loadConfig(connection.id, connection.config);
    const { instagramAccountId, accessToken } = this.requireConfig(config);

    try {
      const response = await axios.post(
        `${getMetaGraphBaseUrl()}/${instagramAccountId}/messages`,
        { recipient: { id: to }, message },
        { params: { access_token: accessToken } }
      );
      return response.data;
    } catch (error) {
      throw this.toSafeError(error, 'Instagram Graph API request failed');
    }
  }

  private async subscribeToPage(connection: PlatformConnection, config: any): Promise<void> {
    const { pageId, accessToken } = this.requireConfig(config);

    const response = await axios.post(
      `${getMetaGraphBaseUrl()}/${pageId}/subscribed_apps`,
      null,
      {
        params: {
          access_token: accessToken,
          subscribed_fields: 'messages,messaging_postbacks'
        }
      }
    );

    if (response.data?.success === false) {
      throw new Error('Meta no confirmó la suscripción de la página de Instagram');
    }

    console.log(`[Instagram] Webhook subscribed for ${connection.displayName}`);
  }

  private parseInstagramMessage(messaging: any): PlatformMessage | null {
    const message = messaging?.message;
    const senderId = messaging?.sender?.id;
    const messageId = message?.mid;

    if (!message || messaging.is_echo === true || message.is_echo === true) return null;
    if (typeof senderId !== 'string' || typeof messageId !== 'string' || !messageId) return null;

    const platformMessage: PlatformMessage = {
      id: messageId,
      from: senderId,
      type: 'text',
      raw: messaging
    };

    if (typeof message.text === 'string') {
      platformMessage.text = message.text;
    } else if (Array.isArray(message.attachments) && message.attachments.length > 0) {
      const attachment = message.attachments[0];
      const attachmentType = attachment?.type;

      if (attachmentType === 'image' || attachmentType === 'video' || attachmentType === 'audio') {
        platformMessage.type = attachmentType;
        platformMessage.media = { type: attachmentType, url: attachment.payload?.url };
      } else if (attachmentType === 'file' || attachmentType === 'document') {
        platformMessage.type = 'document';
        platformMessage.media = { type: 'document', url: attachment.payload?.url };
      }
    } else if (message.quick_reply) {
      const payload = String(message.quick_reply.payload || '');
      platformMessage.type = 'interactive';
      platformMessage.interactive = {
        type: 'quick_reply',
        quick_reply: { payload, text: payload }
      };
    }

    return platformMessage;
  }

  private async saveMessageData(
    message: PlatformMessage,
    senderId: string,
    connection: PlatformConnection
  ): Promise<{ contact: any; conversation: any; isDuplicate: boolean }> {
    const { data: existingMessage, error: duplicateError } = await supabase
      .from('messages')
      .select('id')
      .eq('organization_id', connection.organizationId)
      .eq('platform_message_id', message.id)
      .limit(1)
      .maybeSingle();

    if (duplicateError) {
      throw new Error(`No se pudo verificar el mensaje duplicado de Instagram: ${duplicateError.message}`);
    }
    if (existingMessage) {
      return { contact: null, conversation: null, isDuplicate: true };
    }

    const now = new Date().toISOString();
    let { data: contact, error: contactError } = await supabase
      .from('contacts')
      .select('*')
      .eq('organization_id', connection.organizationId)
      .eq('platform_type', 'instagram')
      .eq('platform_user_id', senderId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (contactError) {
      throw new Error(`No se pudo buscar el contacto de Instagram: ${contactError.message}`);
    }

    if (contact) {
      const { data: updatedContact, error: updateError } = await supabase
        .from('contacts')
        .update({ last_active_at: now, platform_connection_id: connection.id })
        .eq('id', contact.id)
        .eq('organization_id', connection.organizationId)
        .select()
        .single();

      if (updateError || !updatedContact) {
        throw new Error(`No se pudo actualizar el contacto de Instagram: ${updateError?.message || 'sin datos'}`);
      }
      contact = updatedContact;
    } else {
      const { data: newContact, error: insertError } = await supabase
        .from('contacts')
        .insert({
          organization_id: connection.organizationId,
          platform_type: 'instagram',
          platform_user_id: senderId,
          platform_connection_id: connection.id,
          phone_number: `ig:${senderId}`,
          custom_attributes: { instagram_id: senderId },
          last_active_at: now
        })
        .select()
        .single();

      if (insertError || !newContact) {
        throw new Error(`No se pudo crear el contacto de Instagram: ${insertError?.message || 'sin datos'}`);
      }
      contact = newContact;
    }

    let { data: conversation, error: conversationError } = await supabase
      .from('conversations')
      .select('*')
      .eq('organization_id', connection.organizationId)
      .eq('contact_id', contact.id)
      .eq('platform_type', 'instagram')
      .order('last_message_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (conversationError) {
      throw new Error(`No se pudo buscar la conversación de Instagram: ${conversationError.message}`);
    }

    if (!conversation) {
      const { data: newConversation, error: insertConversationError } = await supabase
        .from('conversations')
        .insert({
          organization_id: connection.organizationId,
          contact_id: contact.id,
          platform_type: 'instagram',
          platform_connection_id: connection.id
        })
        .select()
        .single();

      if (insertConversationError || !newConversation) {
        throw new Error(`No se pudo crear la conversación de Instagram: ${insertConversationError?.message || 'sin datos'}`);
      }
      conversation = newConversation;
    }

    const { error: messageError } = await supabase.from('messages').insert({
      organization_id: connection.organizationId,
      conversation_id: conversation.id,
      contact_id: contact.id,
      platform_type: 'instagram',
      platform_connection_id: connection.id,
      direction: 'inbound',
      type: message.type === 'interactive' ? 'text' : normalizeMessageType(message.type, message.media?.type),
      content: JSON.stringify(message),
      media_url: message.media?.url || null,
      platform_message_id: message.id
    });

    if (messageError) {
      throw new Error(`No se pudo guardar el mensaje de Instagram: ${messageError.message}`);
    }

    const { data: updatedConversation, error: updateConversationError } = await supabase
      .from('conversations')
      .update({ last_message_at: now, updated_at: now, platform_connection_id: connection.id })
      .eq('id', conversation.id)
      .eq('organization_id', connection.organizationId)
      .select()
      .single();

    if (updateConversationError || !updatedConversation) {
      throw new Error(`No se pudo actualizar la conversación de Instagram: ${updateConversationError?.message || 'sin datos'}`);
    }

    return { contact, conversation: updatedConversation, isDuplicate: false };
  }

  private async updateConnectionStatus(connectionId: string, status: string, platformAccountId?: string): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection) throw new Error('Instagram connection not found');

    connection.status = status as PlatformConnection['status'];
    if (platformAccountId) connection.platformAccountId = platformAccountId;
    if (status === 'connected') connection.lastConnectedAt = new Date();
    if (status === 'error') connection.lastConnectedAt = undefined;

    const updateData: Record<string, any> = {
      status,
      last_connected_at: status === 'connected' ? new Date().toISOString() : null
    };
    if (platformAccountId) updateData.platform_account_id = platformAccountId;

    const { error } = await supabase
      .from('platform_connections')
      .update(updateData)
      .eq('id', connectionId);

    if (error) {
      throw new Error(`No se pudo actualizar el estado de Instagram: ${error.message}`);
    }
  }

  private async markConnectionError(connectionId: string): Promise<void> {
    try {
      await this.updateConnectionStatus(connectionId, 'error');
    } catch (error) {
      console.warn(`[Instagram] No se pudo persistir el estado de error: ${getMetaErrorMessage(error)}`);
    }
  }

  private async loadConfig(connectionId: string, fallback: Record<string, any>): Promise<Record<string, any>> {
    const { data, error } = await supabase
      .from('instagram_configs')
      .select('*')
      .eq('platform_connection_id', connectionId)
      .maybeSingle();

    if (error) {
      throw new Error(`No se pudo cargar la configuración de Instagram: ${error.message}`);
    }

    return { ...fallback, ...(data || {}) };
  }

  private requireConfig(config: Record<string, any>): { pageId: string; instagramAccountId: string; accessToken: string } {
    const pageId = config.facebook_page_id;
    const instagramAccountId = config.instagram_business_account_id;
    const accessToken = config.access_token;

    if (typeof pageId !== 'string' || !pageId || typeof instagramAccountId !== 'string' || !instagramAccountId || typeof accessToken !== 'string' || !accessToken) {
      throw new Error('La configuración de Instagram está incompleta');
    }

    return { pageId, instagramAccountId, accessToken };
  }

  private findConnectionByAccountId(accountId: string): PlatformConnection | null {
    for (const connection of this.connections.values()) {
      if (
        connection.platformAccountId === accountId ||
        connection.config?.instagram_business_account_id === accountId
      ) {
        return connection;
      }
    }
    return null;
  }

  private toSafeError(error: any, context: string): Error {
    return new Error(`${context}: ${getMetaErrorMessage(error)}`);
  }
}

export const instagramService = new InstagramService();
