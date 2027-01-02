import api from '../http';

export const getContacts = async () => {
  try {
    // Usar el endpoint /conversations/contacts que devuelve TODOS los contactos
    // de la org, incluidos los creados al iniciar una conversación desde el
    // negocio y los clientes que escribieron por Cloud API.
    // El backend pagina (default limit=100, max=500): iterar hasta agotar.
    const PAGE_SIZE = 500;
    const MAX_CONTACTS = 5000;
    const contactsFromDb: any[] = [];
    for (let offset = 0; offset < MAX_CONTACTS; offset += PAGE_SIZE) {
      const response = await api.get('/conversations/contacts', {
        params: { limit: PAGE_SIZE, offset },
      });
      const page = Array.isArray(response.data) ? response.data : [];
      contactsFromDb.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    // Obtener el número de WhatsApp de la conexión activa
    let whatsappLineNumber = '';
    try {
      const connectionsResponse = await api.get('/whatsapp-connections');
      const connections = Array.isArray(connectionsResponse.data) ? connectionsResponse.data : [];
      const activeConnection = connections.find((c: any) => c.status === 'connected');
      if (activeConnection && activeConnection.phone_number) {
        whatsappLineNumber = activeConnection.phone_number;
      }
    } catch (e) {
      console.log('Could not fetch WhatsApp connections:', e);
    }

    // Mapear conversation_id por contacto (solo los que ya tienen conversación)
    const convByContact = new Map();
    try {
      const convResponse = await api.get('/conversations');
      const conversations = Array.isArray(convResponse.data) ? convResponse.data : [];
      conversations.forEach((conv: any) => {
        const contactId = conv.contactId?.id || conv.contactId?._id || conv.contact?.id || conv.contact_id;
        if (contactId && !convByContact.has(contactId)) {
          convByContact.set(contactId, conv.id || conv._id);
        }
      });
    } catch (e) {
      console.log('Could not fetch conversations:', e);
    }

    const contacts = contactsFromDb.map((c: any) => {
      const phoneNumber = c.phone_number || '';
      return {
        id: c.id,
        conversation_id: convByContact.get(c.id) || null,
        phone_number: phoneNumber || 'Desconocido',
        profile_name: c.profile_name || phoneNumber || 'Sin nombre',
        profile_picture: c.profile_picture || null,
        platform_type: c.platform_type || 'whatsapp',
        bot_state: c.bot_state || 'main_menu',
        assigned_to: c.assigned_to || null,
        assigned_agent: c.assigned_agent || null,
        last_active_at: c.last_active_at,
        whatsapp_line_number: whatsappLineNumber,
        custom_attributes: {
          ...(c.custom_attributes || {}),
          whatsapp_jid: phoneNumber,
          real_phone_number: phoneNumber,
        },
      };
    });

    return contacts;
  } catch (error) {
    console.error('Error fetching contacts:', error);
    throw error;
  }
};

// V6 — directorio paginado en servidor: devuelve { items, total } sin
// descargar la colección completa. Usado por Clientes en la vista por
// defecto (sin filtros de canal/agente/estado).
export const getContactsPage = async (params: {
  limit: number;
  offset: number;
  search?: string;
  sort?: 'recent' | 'oldest' | 'name_asc' | 'name_desc';
}) => {
  const response = await api.get('/conversations/contacts/paged', { params });
  return {
    items: Array.isArray(response.data?.items) ? response.data.items : [],
    total: typeof response.data?.total === 'number' ? response.data.total : 0,
  };
};

export const assignAgentToConversation = async (conversationId: string, userId: string) => {
  try {
    const response = await api.post('/assignment/assign', { conversationId, userId });
    return response.data;
  } catch (error) {
    console.error('Error assigning agent to conversation:', error);
    throw error;
  }
};

export const getConversations = async (options?: { all?: boolean; limit?: number; offset?: number; contactId?: string; contactIds?: string[] }) => {
  try {
    if (options?.contactId || options?.contactIds?.length) {
      const response = await api.get('/conversations', {
        params: {
          ...(options.contactId ? { contactId: options.contactId } : { contactIds: options.contactIds?.join(',') }),
          limit: options.limit || 200,
          offset: options.offset || 0,
        },
      });
      return Array.isArray(response.data) ? response.data : [];
    }
    if (!options?.all && options?.limit === undefined) {
      const response = await api.get('/conversations');
      return response.data;
    }

    if (!options?.all) {
      const response = await api.get('/conversations', {
        params: { limit: options?.limit, offset: options?.offset || 0 }
      });
      return response.data;
    }

    // Paginar hasta agotar resultados (tope de seguridad de 1000)
    const PAGE_SIZE = 200;
    const MAX_CONVERSATIONS = 1000;
    const all: any[] = [];
    for (let offset = 0; offset < MAX_CONVERSATIONS; offset += PAGE_SIZE) {
      const response = await api.get('/conversations', { params: { limit: PAGE_SIZE, offset } });
      const page = Array.isArray(response.data) ? response.data : [];
      all.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return all;
  } catch (error: any) {
    if (error?.response?.status !== 429) console.error('Error fetching conversations:', error);
    throw error;
  }
};

export const getConversationById = async (id: string) => {
  try {
    const response = await api.get(`/conversations/${id}`);
    return response.data;
  } catch (error: any) {
    if (error?.response?.status !== 429) console.error('Error fetching conversation:', error);
    throw error;
  }
};

export const getConversationMessages = async (id: string) => {
  try {
    const response = await api.get(`/conversations/${id}/messages`);
    return response.data;
  } catch (error: any) {
    if (error?.response?.status !== 429) console.error('Error fetching messages:', error);
    throw error;
  }
};

export const deleteConversation = async (id: string) => {
  try {
    const response = await api.delete(`/conversations/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting conversation:', error);
    throw error;
  }
};

// ============ Búsqueda global (header) ============
// Búsqueda server-side: el backend filtra por nombre/teléfono y pagina.
export const searchContactsGlobal = async (query: string, limit = 5) => {
  const q = query.trim();
  if (!q) return [];
  const response = await api.get('/conversations/contacts', {
    params: { search: q, limit, page: 1 },
  });
  return Array.isArray(response.data) ? response.data : [];
};

export const searchConversationsGlobal = async (query: string, limit = 5) => {
  const q = query.trim();
  if (!q) return [];
  const response = await api.get('/conversations', {
    params: { search: q, limit, page: 1 },
  });
  return Array.isArray(response.data) ? response.data : [];
};

// ============ Internal notes (notas internas por conversación) ============
export const getInternalNotes = async (conversationId: string) => {
  try {
    const response = await api.get(`/internal-notes/${conversationId}`);
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.error('Error fetching internal notes:', error);
    throw error;
  }
};

export const createInternalNote = async (conversationId: string, note: string, isVisibleToAll = false) => {
  try {
    const response = await api.post('/internal-notes', { conversationId, note, isVisibleToAll });
    return response.data?.note || response.data;
  } catch (error) {
    console.error('Error creating internal note:', error);
    throw error;
  }
};
