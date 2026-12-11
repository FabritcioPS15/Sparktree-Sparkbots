import api from '../http';

// ========== MESSAGE TEMPLATES ==========
export const getMessageTemplates = async (category?: string) => {
  try {
    const params = category && category !== 'all' ? { category } : {};
    const response = await api.get('/message-templates', { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching message templates:', error);
    throw error;
  }
};

export const getMessageTemplate = async (id: string) => {
  try {
    const response = await api.get(`/message-templates/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching message template:', error);
    throw error;
  }
};

export const getMessageTemplateStats = async () => {
  try {
    const response = await api.get('/message-templates/stats');
    return response.data;
  } catch (error) {
    console.error('Error fetching message template stats:', error);
    throw error;
  }
};

export const createMessageTemplate = async (data: {
  name: string;
  category: string;
  content: string;
}) => {
  try {
    const response = await api.post('/message-templates', data);
    return response.data;
  } catch (error) {
    console.error('Error creating message template:', error);
    throw error;
  }
};

export const updateMessageTemplate = async (id: string, data: {
  name?: string;
  category?: string;
  content?: string;
}) => {
  try {
    const response = await api.put(`/message-templates/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating message template:', error);
    throw error;
  }
};

export const deleteMessageTemplate = async (id: string) => {
  try {
    const response = await api.delete(`/message-templates/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting message template:', error);
    throw error;
  }
};

// ─── WhatsApp Cloud API — Templates de Meta ────────────────────────────────

/** Obtiene todos los templates de Meta (APPROVED, PENDING, REJECTED…) de una conexión */
