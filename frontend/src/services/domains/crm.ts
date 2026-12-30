import api from '../http';

export const getClients = async () => {
  try {
    const response = await api.get('/crm/clients');
    return response.data;
  } catch (error) {
    console.error('Error fetching clients:', error);
    throw error;
  }
};

export const getLeads = async () => {
  try {
    const response = await api.get('/leads');
    return response.data;
  } catch (error) {
    console.error('Error fetching leads:', error);
    throw error; // Let the component handle the fallback
  }
};

export const updateLead = async (id: string, data: { name?: string; phone?: string; email?: string }) => {
  try {
    const response = await api.patch(`/leads/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating lead:', error);
    throw error;
  }
};

// CRM endpoints
export const getCrmClients = async (params?: { limit?: number; offset?: number }) => {
  try {
    const response = await api.get('/crm/clients', { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching CRM clients:', error);
    throw error;
  }
};

export const createCrmClient = async (data: any) => {
  try {
    const response = await api.post('/crm/clients', data);
    return response.data;
  } catch (error) {
    console.error('Error creating CRM client:', error);
    throw error;
  }
};

export const updateCrmClient = async (id: string, data: any) => {
  try {
    const response = await api.put(`/crm/clients/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating CRM client:', error);
    throw error;
  }
};

export const deleteCrmClient = async (id: string) => {
  try {
    const response = await api.delete(`/crm/clients/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting CRM client:', error);
    throw error;
  }
};

export const getCrmDeals = async () => {
  try {
    const response = await api.get('/crm/deals');
    return response.data;
  } catch (error) {
    console.error('Error fetching CRM deals:', error);
    throw error;
  }
};

export const createCrmDeal = async (data: any) => {
  try {
    const response = await api.post('/crm/deals', data);
    return response.data;
  } catch (error) {
    console.error('Error creating CRM deal:', error);
    throw error;
  }
};

export const updateCrmDeal = async (id: string, data: any) => {
  try {
    const response = await api.put(`/crm/deals/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating CRM deal:', error);
    throw error;
  }
};

export const deleteCrmDeal = async (id: string) => {
  try {
    const response = await api.delete(`/crm/deals/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting CRM deal:', error);
    throw error;
  }
};

export const getCrmPipeline = async () => {
  try {
    const response = await api.get('/crm/pipeline');
    return response.data;
  } catch (error) {
    console.error('Error fetching CRM pipeline:', error);
    throw error;
  }
};

export const getCrmDashboard = async () => {
  try {
    const response = await api.get('/crm/dashboard');
    return response.data;
  } catch (error) {
    console.error('Error fetching CRM dashboard:', error);
    throw error;
  }
};
