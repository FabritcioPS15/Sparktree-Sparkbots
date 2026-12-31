import api from '../http';

export const getAnalytics = async (channel: string = 'all') => {
  try {
    const response = await api.get('/analytics', {
      params: channel && channel !== 'all' ? { channel } : undefined,
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching analytics:', error);
    throw error;
  }
};

export const getDashboardAnalytics = async (range: string = '7d') => {
  try {
    const response = await api.get(`/analytics/dashboard?range=${range}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching dashboard analytics:', error);
    throw error;
  }
};
