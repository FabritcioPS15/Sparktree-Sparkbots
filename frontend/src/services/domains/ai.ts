import api from '../http';

// ============ AI Provider endpoints ============
export const getAIProviders = async () => {
  try {
    const response = await api.get('/ai/providers');
    return response.data;
  } catch (error) {
    console.error('Error fetching AI providers:', error);
    throw error;
  }
};

export const saveAIProvider = async (data: { provider: string; apiKey: string; model: string; baseUrl?: string }) => {
  try {
    const response = await api.post('/ai/providers', data);
    return response.data;
  } catch (error) {
    console.error('Error saving AI provider:', error);
    throw error;
  }
};

export const deleteAIProvider = async (provider: string) => {
  try {
    const response = await api.delete(`/ai/providers/${provider}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting AI provider:', error);
    throw error;
  }
};

export const testAIProvider = async (provider: string) => {
  try {
    // El backend valida la configuración global de plataforma.
    const response = await api.post(`/ai/providers/current/${provider}/test`);
    return response.data;
  } catch (error) {
    console.error('Error testing AI provider:', error);
    throw error;
  }
};
