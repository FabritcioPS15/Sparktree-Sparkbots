import api from '../http';

export const getNotifications = async (filters: { category?: string; scope?: string; read?: string; limit?: number; offset?: number } = {}) => {
  const response = await api.get('/notifications', { params: filters });
  return response.data;
};

export const publishNotification = async (data: any) => {
  const response = await api.post('/notifications/publish', data);
  return response.data;
};

export const setNotificationRead = async (id: string, read: boolean) => {
  const response = await api.patch(`/notifications/${id}/${read ? 'read' : 'unread'}`);
  return response.data;
};

export const markAllNotificationsRead = async () => {
  const response = await api.post('/notifications/read-all');
  return response.data;
};

export const deleteNotification = async (id: string) => {
  const response = await api.delete(`/notifications/${id}`);
  return response.data;
};

export const clearNotifications = async () => {
  const response = await api.delete('/notifications');
  return response.data;
};
