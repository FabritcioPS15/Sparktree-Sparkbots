import api from '../http';

// ============ Quotes endpoints ============
export const getQuotes = async () => {
  try {
    const response = await api.get('/quotes');
    return response.data;
  } catch (error) {
    console.error('Error fetching quotes:', error);
    throw error;
  }
};

export const createQuote = async (data: any) => {
  try {
    const response = await api.post('/quotes', data);
    return response.data;
  } catch (error) {
    console.error('Error creating quote:', error);
    throw error;
  }
};

export const updateQuote = async (id: string, data: any) => {
  try {
    const response = await api.put(`/quotes/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating quote:', error);
    throw error;
  }
};

export const deleteQuote = async (id: string) => {
  try {
    const response = await api.delete(`/quotes/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting quote:', error);
    throw error;
  }
};
