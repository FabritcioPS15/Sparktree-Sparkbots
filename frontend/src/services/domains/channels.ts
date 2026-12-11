import api from '../http';

export const getQRStatus = async () => {
  try {
    const response = await api.get('/qr/status');
    return response.data;
  } catch (error) {
    console.error('Error fetching QR status:', error);
    throw error;
  }
};

export const initializeQR = async () => {
  try {
    const response = await api.post('/qr/init');
    return response.data;
  } catch (error) {
    console.error('Error initializing QR:', error);
    throw error;
  }
};

export const logoutQR = async () => {
  try {
    const response = await api.post('/qr/logout');
    return response.data;
  } catch (error) {
    console.error('Error logging out QR:', error);
    throw error;
  }
};

export const getPlatformConnections = async () => {
  try {
    const response = await api.get('/platform/connections');
    return response.data;
  } catch (error) {
    console.error('Error fetching platform connections:', error);
    return [];
  }
};

export const createPlatformConnection = async (data: { platformType: string; displayName: string; config: any }) => {
  try {
    const response = await api.post('/platform/connections', data);
    return response.data;
  } catch (error) {
    console.error('Error creating platform connection:', error);
    throw error;
  }
};

export const startPlatformConnection = async (id: string) => {
  try {
    const response = await api.post(`/platform/connections/${id}/start`);
    return response.data;
  } catch (error) {
    console.error('Error starting platform connection:', error);
    throw error;
  }
};

export const deletePlatformConnection = async (id: string) => {
  try {
    const response = await api.post(`/platform/connections/${id}/delete`);
    return response.data;
  } catch (error) {
    console.error('Error deleting platform connection:', error);
    throw error;
  }
};

export type MetaPlatform = 'instagram' | 'facebook_messenger';

export interface MetaOAuthPage {
  id: string;
  name: string;
  picture?: string;
  instagramAccount?: {
    id: string;
    username?: string;
    name?: string;
    picture?: string;
  };
}

export const getMetaOAuthConfig = async () => {
  const response = await api.get('/meta/oauth/config');
  return response.data as { configured: boolean; redirectUri?: string; error?: string };
};

export const authorizeMetaConnection = async (platform: MetaPlatform) => {
  const response = await api.get('/meta/oauth/authorize', { params: { platform } });
  return response.data as { authorizeUrl: string };
};

export const getMetaOAuthGrant = async (grantToken: string) => {
  const response = await api.post('/meta/oauth/grant', { grantToken });
  return response.data as { platform: MetaPlatform; pages: MetaOAuthPage[] };
};

export const completeMetaOAuthConnection = async (grantToken: string, pageId: string) => {
  const response = await api.post('/meta/oauth/complete', { grantToken, pageId });
  return response.data as {
    message: string;
    connection: { id: string; platformType: MetaPlatform; displayName: string; platformAccountId: string; status: string };
  };
};

export const getMarketingMessagesEligibility = async (id: string) => {
  try {
    const response = await api.get(`/platform/connections/${id}/marketing-eligibility`);
    return response.data;
  } catch (error) {
    console.error('Error fetching MM API eligibility:', error);
    throw error;
  }
};

export const createWhatsAppCloudConnection = async (data: {
  phoneNumberId: string;
  accessToken: string;
  displayName: string;
  webhookVerifyToken?: string;
  phoneNumber?: string;
}) => {
  try {
    const response = await api.post('/platform/whatsapp-cloud', data);
    return response.data;
  } catch (error) {
    console.error('Error creating WhatsApp Cloud connection:', error);
    throw error;
  }
};

export const updateWhatsAppCloudPhone = async (connectionId: string, phoneNumber: string) => {
  try {
    const response = await api.patch(`/platform/connections/${connectionId}/phone`, { phoneNumber });
    return response.data;
  } catch (error) {
    console.error('Error updating WhatsApp Cloud phone number:', error);
    throw error;
  }
};

export const getConnectionTemplates = async (connectionId: string) => {
  try {
    const response = await api.get(`/platform/connections/${connectionId}/templates`);
    return response.data;
  } catch (error) {
    console.error('Error fetching connection templates:', error);
    throw error;
  }
};

/** Envía un nuevo template a Meta para aprobación */

export const createConnectionTemplate = async (connectionId: string, data: {
  name: string;
  category: string;
  language: string;
  parameter_format?: 'named' | 'positional';
  components: any[];
}) => {
  try {
    const response = await api.post(`/platform/connections/${connectionId}/templates`, data);
    return response.data;
  } catch (error) {
    console.error('Error creating connection template:', error);
    throw error;
  }
};

/** Edita un template existente en Meta */

export const updateConnectionTemplate = async (connectionId: string, templateId: string, data: {
  category?: string;
  components: any[];
}) => {
  try {
    const response = await api.put(`/platform/connections/${connectionId}/templates/${encodeURIComponent(templateId)}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating connection template:', error);
    throw error;
  }
};

/** Actualiza el WABA ID de una conexión Cloud API existente */

export const updateConnectionWabaId = async (connectionId: string, wabaId: string) => {
  try {
    const response = await api.patch(`/platform/connections/${connectionId}/waba`, { wabaId });
    return response.data;
  } catch (error) {
    console.error('Error updating connection WABA ID:', error);
    throw error;
  }
};

/** Elimina un template de Meta */

export const deleteConnectionTemplate = async (connectionId: string, templateName: string, templateId?: string) => {
  try {
    const params = templateId ? `?templateId=${templateId}` : '';
    const response = await api.delete(`/platform/connections/${connectionId}/templates/${encodeURIComponent(templateName)}${params}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting connection template:', error);
    throw error;
  }
};

export default api;
