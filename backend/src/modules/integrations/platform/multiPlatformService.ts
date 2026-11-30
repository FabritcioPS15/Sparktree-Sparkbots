import { BasePlatformService, PlatformConnection } from './basePlatformService';
import { telegramService } from './telegramService';
import { instagramService } from './instagramService';
import { tiktokService } from './tiktokService';
import { facebookMessengerService } from './facebookMessengerService';
import { mercadolibreService } from './mercadolibreService';
import { whatsappCloudService } from './whatsappCloudService';
import { supabase } from '../../../core/config/supabase';

export class MultiPlatformService {
  private services: Map<string, BasePlatformService> = new Map();

  constructor() {
    // Register platform services
    this.services.set('telegram', telegramService);
    this.services.set('instagram', instagramService);
    this.services.set('tiktok', tiktokService);
    this.services.set('facebook_messenger', facebookMessengerService);
    this.services.set('mercadolibre', mercadolibreService);
    this.services.set('whatsapp', whatsappCloudService);
  }

  // Initialize all platform connections for an organization
  async initializeOrganizationConnections(organizationId: string) {
    console.log(`[MultiPlatform] Initializing all platform connections for organization ${organizationId}...`);
    
    const { data: connections, error } = await supabase
      .from('platform_connections')
      .select('*')
      .eq('organization_id', organizationId);

    if (error) {
      console.error('Error fetching platform connections:', error);
      return;
    }

    // Initialize connections in parallel
    await Promise.allSettled((connections || []).map(conn => {
      const service = this.services.get(conn.platform_type);
      if (service) {
        return service.initializeConnection(conn);
      }
    }));
  }

  // Initialize all platform connections for a user
  async initializeUserConnections(userId: string) {
    const { data: connections, error } = await supabase
      .from('platform_connections')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      console.error('Error fetching user platform connections:', error);
      return;
    }

    for (const conn of connections || []) {
      const service = this.services.get(conn.platform_type);
      if (service) {
        await service.initializeConnection(conn);
      }
    }
  }

  // Initialize all platform connections (for server startup)
  async initializeAllConnections() {
    console.log('[MultiPlatform] Initializing all platform connections...');
    
    const { data: connections, error } = await supabase
      .from('platform_connections')
      .select('*');

    if (error) {
      console.error('Error fetching all platform connections:', error);
      return;
    }

    // Initialize in parallel to avoid one hang blocking others
    await Promise.allSettled((connections || []).map(conn => {
      const service = this.services.get(conn.platform_type);
      if (service) {
        return service.initializeConnection(conn);
      }
    }));
  }

  // Create a new platform connection
  async createConnection(
    userId: string,
    platformType: 'whatsapp' | 'telegram' | 'instagram' | 'tiktok' | 'facebook_messenger' | 'mercadolibre',
    displayName: string,
    config: Record<string, any>,
    options?: { organizationId?: string; platformAccountId?: string }
  ) {
    const service = this.services.get(platformType);
    if (!service) {
      throw new Error(`Platform service not found for ${platformType}`);
    }

    let organizationId = options?.organizationId;
    if (!organizationId) {
      const { data: orgUser } = await supabase
        .from('users')
        .select('organization_id')
        .eq('id', userId)
        .single();

      if (!orgUser) {
        throw new Error('Usuario no encontrado en organización');
      }
      organizationId = orgUser.organization_id;
    }

    let existingQuery = supabase
      .from('platform_connections')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('platform_type', platformType);

    if (options?.platformAccountId) {
      existingQuery = existingQuery.eq('platform_account_id', options.platformAccountId);
    } else {
      existingQuery = existingQuery.eq('user_id', userId).is('platform_account_id', null);
    }

    const { data: existingConnections } = await existingQuery.order('created_at', { ascending: false }).limit(1);
    const existingConnection = existingConnections?.[0];
    const connectionData = {
      user_id: userId,
      organization_id: organizationId,
      platform_type: platformType,
      display_name: displayName,
      platform_account_id: options?.platformAccountId || null,
      status: 'disconnected',
      config,
      last_connected_at: null,
      updated_at: new Date().toISOString(),
    };

    const { data: connection, error } = existingConnection
      ? await supabase
          .from('platform_connections')
          .update(connectionData)
          .eq('id', existingConnection.id)
          .select()
          .single()
      : await supabase
          .from('platform_connections')
          .insert(connectionData)
          .select()
          .single();

    if (error || !connection) {
      throw new Error('Error creando conexión: ' + (error?.message || 'respuesta vacía'));
    }

    const saveConfig = async (table: string, values: Record<string, any>) => {
      const { data: existingConfig } = await supabase
        .from(table)
        .select('id')
        .eq('platform_connection_id', connection.id)
        .maybeSingle();
      const payload = { ...values, platform_connection_id: connection.id, updated_at: new Date().toISOString() };
      const { error: configError } = existingConfig
        ? await supabase.from(table).update(payload).eq('id', existingConfig.id)
        : await supabase.from(table).insert(payload);
      if (configError) throw new Error(`Error guardando configuración de ${platformType}: ${configError.message}`);
    };

    if (platformType === 'telegram') {
      await saveConfig('telegram_bot_configs', {
        bot_token: config.bot_token,
        bot_username: config.bot_username,
        webhook_verify_token: config.webhook_verify_token,
        webhook_url: config.webhook_url,
      });
    } else if (platformType === 'instagram') {
      await saveConfig('instagram_configs', {
        instagram_business_account_id: config.instagram_business_account_id,
        facebook_page_id: config.facebook_page_id,
        access_token: config.access_token,
        webhook_verify_token: config.webhook_verify_token,
        webhook_url: config.webhook_url,
        subscribed_fields: config.subscribed_fields,
      });
    } else if (platformType === 'tiktok') {
      await saveConfig('tiktok_configs', {
        advertiser_id: config.advertiser_id,
        access_token: config.access_token,
        refresh_token: config.refresh_token,
        webhook_secret: config.webhook_secret,
        webhook_url: config.webhook_url,
      });
    } else if (platformType === 'facebook_messenger') {
      await saveConfig('facebook_messenger_configs', {
        page_id: config.page_id,
        page_access_token: config.page_access_token,
        app_id: config.app_id,
        app_secret: config.app_secret,
        webhook_verify_token: config.webhook_verify_token,
        webhook_url: config.webhook_url,
        subscribed_fields: config.subscribed_fields,
      });
    } else if (platformType === 'mercadolibre') {
      await saveConfig('mercadolibre_configs', {
        seller_id: config.seller_id,
        access_token: config.access_token,
        refresh_token: config.refresh_token,
        app_id: config.app_id,
        app_secret: config.app_secret,
      });
    }

    await service.initializeConnection(connection);
    return connection;
  }

  // Start a platform connection
  async startConnection(connectionId: string) {
    const { data: connection } = await supabase
      .from('platform_connections')
      .select('*')
      .eq('id', connectionId)
      .single();

    if (!connection) {
      throw new Error('Conexión no encontrada');
    }

    const service = this.services.get(connection.platform_type);
    if (!service) {
      throw new Error(`Platform service not found for ${connection.platform_type}`);
    }

    await service.startConnection(connectionId);
  }

  // Delete a platform connection
  async deleteConnection(connectionId: string, userId: string) {
    const { data: connection } = await supabase
      .from('platform_connections')
      .select('*')
      .eq('id', connectionId)
      .single();

    if (!connection) {
      throw new Error('Conexión no encontrada');
    }

    const service = this.services.get(connection.platform_type);
    if (!service) {
      throw new Error(`Platform service not found for ${connection.platform_type}`);
    }

    await service.deleteConnection(connectionId, userId);
  }

  // Get connection status
  async getConnectionStatus(connectionId: string) {
    const { data: connection } = await supabase
      .from('platform_connections')
      .select('*')
      .eq('id', connectionId)
      .single();

    if (!connection) {
      throw new Error('Conexión no encontrada');
    }

    const service = this.services.get(connection.platform_type);
    if (!service) {
      throw new Error(`Platform service not found for ${connection.platform_type}`);
    }

    return await service.getConnectionStatus(connectionId);
  }

  // Handle webhook for a specific platform
  async handleWebhook(platformType: string, req: any, res: any) {
    const service = this.services.get(platformType);
    if (!service) {
      res.status(404).json({ error: 'Platform service not found' });
      return;
    }

    await service.handleWebhook(req, res);
  }

  // Verify webhook for a specific platform
  async verifyWebhook(platformType: string, req: any, res: any) {
    const service = this.services.get(platformType);
    if (!service) {
      res.status(404).json({ error: 'Platform service not found' });
      return;
    }

    await service.verifyWebhook(req, res);
  }

  // Get service adapter for a connection
  async getServiceAdapter(connectionId: string) {
    const { data: connection } = await supabase
      .from('platform_connections')
      .select('*')
      .eq('id', connectionId)
      .single();

    if (!connection) {
      throw new Error('Conexión no encontrada');
    }

    const service = this.services.get(connection.platform_type);
    if (!service) {
      throw new Error(`Platform service not found for ${connection.platform_type}`);
    }

    let platformConnection = service.getConnection(connectionId);
    if (!platformConnection) {
      await service.initializeConnection(connection);
      platformConnection = service.getConnection(connectionId);
    }
    if (!platformConnection) {
      throw new Error('Platform connection not found in memory');
    }

    return service.createServiceAdapter(platformConnection);
  }

  // Get all connections for an organization
  getOrganizationConnections(organizationId: string): PlatformConnection[] {
    const allConnections: PlatformConnection[] = [];
    
    for (const service of this.services.values()) {
      const connections = service.getOrganizationConnections(organizationId);
      allConnections.push(...connections);
    }
    
    return allConnections;
  }

  // Get all connections for a user
  getUserConnections(userId: string): PlatformConnection[] {
    const allConnections: PlatformConnection[] = [];
    
    for (const service of this.services.values()) {
      const connections = service.getUserConnections(userId);
      allConnections.push(...connections);
    }
    
    return allConnections;
  }

  // Get a specific connection
  getConnection(connectionId: string): PlatformConnection | undefined {
    for (const service of this.services.values()) {
      const connection = service.getConnection(connectionId);
      if (connection) {
        return connection;
      }
    }
    return undefined;
  }
}

export const multiPlatformService = new MultiPlatformService();
