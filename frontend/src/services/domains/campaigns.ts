import api from '../http';

// ============ Campaigns (mensajes masivos desde Excel) endpoints ============
export const parseCampaignExcel = async (fileName: string, base64Data: string) => {
  try {
    const response = await api.post('/campaigns/parse-excel', { fileName, base64Data });
    return response.data;
  } catch (error) {
    console.error('Error parsing campaign Excel:', error);
    throw error;
  }
};

export const getCampaigns = async () => {
  try {
    const response = await api.get('/campaigns');
    return response.data;
  } catch (error) {
    console.error('Error fetching campaigns:', error);
    throw error;
  }
};

export const getCampaign = async (id: string) => {
  try {
    const response = await api.get(`/campaigns/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching campaign:', error);
    throw error;
  }
};

export const createCampaign = async (data: any) => {
  try {
    const response = await api.post('/campaigns', data);
    return response.data;
  } catch (error) {
    console.error('Error creating campaign:', error);
    throw error;
  }
};

export const updateCampaign = async (id: string, data: any) => {
  try {
    const response = await api.put(`/campaigns/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating campaign:', error);
    throw error;
  }
};

export const sendCampaign = async (id: string) => {
  try {
    const response = await api.post(`/campaigns/${id}/send`);
    return response.data;
  } catch (error) {
    console.error('Error sending campaign:', error);
    throw error;
  }
};

export const pauseCampaign = async (id: string) => {
  try {
    const response = await api.post(`/campaigns/${id}/pause`);
    return response.data;
  } catch (error) {
    console.error('Error pausing campaign:', error);
    throw error;
  }
};

export const resumeCampaign = async (id: string) => {
  try {
    const response = await api.post(`/campaigns/${id}/resume`);
    return response.data;
  } catch (error) {
    console.error('Error resuming campaign:', error);
    throw error;
  }
};

export const deleteCampaign = async (id: string) => {
  try {
    const response = await api.delete(`/campaigns/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting campaign:', error);
    throw error;
  }
};
