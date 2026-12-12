import api from '../http';

// ============ Knowledge Base (RAG) endpoints ============
export const getKnowledgeBases = async () => {
  try {
    const response = await api.get('/knowledge/bases');
    return response.data;
  } catch (error) {
    console.error('Error fetching knowledge bases:', error);
    throw error;
  }
};

export const createKnowledgeBase = async (data: { name: string; description?: string }) => {
  try {
    const response = await api.post('/knowledge/bases', data);
    return response.data;
  } catch (error) {
    console.error('Error creating knowledge base:', error);
    throw error;
  }
};

export const deleteKnowledgeBase = async (id: string) => {
  try {
    const response = await api.delete(`/knowledge/bases/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting knowledge base:', error);
    throw error;
  }
};

export const getKnowledgeDocuments = async (baseId: string) => {
  try {
    const response = await api.get(`/knowledge/bases/${baseId}/documents`);
    return response.data;
  } catch (error) {
    console.error('Error fetching knowledge documents:', error);
    throw error;
  }
};

export const addDocument = async (baseId: string, data: { title: string; content?: string; url?: string; type: string }) => {
  try {
    const response = await api.post(`/knowledge/bases/${baseId}/documents`, data);
    return response.data;
  } catch (error) {
    console.error('Error adding knowledge document:', error);
    throw error;
  }
};

export const deleteDocument = async (_baseId: string, docId: string) => {
  try {
    const response = await api.delete(`/knowledge/documents/${docId}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting knowledge document:', error);
    throw error;
  }
};

export const ragQuery = async (data: {
  knowledgeBaseId: string;
  query: string;
  topK?: number;
  minSimilarity?: number;
}) => {
  try {
    const response = await api.post('/knowledge/rag', data);
    return response.data;
  } catch (error) {
    console.error('Error executing RAG query:', error);
    throw error;
  }
};
