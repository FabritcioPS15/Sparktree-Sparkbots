import api from '../http';

// ============ Business Hours endpoints ============
export const getBusinessHours = async () => {
  try {
    const response = await api.get('/business-hours');
    return response.data;
  } catch (error) {
    console.error('Error fetching business hours:', error);
    throw error;
  }
};

export const createBusinessHour = async (data: any) => {
  try {
    const response = await api.post('/business-hours', data);
    return response.data;
  } catch (error) {
    console.error('Error creating business hour:', error);
    throw error;
  }
};

export const updateBusinessHour = async (id: string, data: any) => {
  try {
    const response = await api.put(`/business-hours/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating business hour:', error);
    throw error;
  }
};

export const deleteBusinessHour = async (id: string) => {
  try {
    const response = await api.delete(`/business-hours/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting business hour:', error);
    throw error;
  }
};
