import api from '../http';

// ============ Promotions endpoints ============
export const getPromotions = async () => {
  try {
    const response = await api.get('/promotions');
    return response.data;
  } catch (error) {
    console.error('Error fetching promotions:', error);
    throw error;
  }
};

export const createPromotion = async (data: any) => {
  try {
    const response = await api.post('/promotions', data);
    return response.data;
  } catch (error) {
    console.error('Error creating promotion:', error);
    throw error;
  }
};

export const updatePromotion = async (id: string, data: any) => {
  try {
    const response = await api.put(`/promotions/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating promotion:', error);
    throw error;
  }
};

export const deletePromotion = async (id: string) => {
  try {
    const response = await api.delete(`/promotions/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting promotion:', error);
    throw error;
  }
};
