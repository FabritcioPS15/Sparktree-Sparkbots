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

// ---------- H5: Preferencias de notificación ----------

export interface NotificationPreferences {
  mutedCategories: string[];
  desktopEnabled: boolean;
  soundEnabled: boolean;
  quietHours: { start: string; end: string } | null;
}

export interface NotificationCategory {
  id: string;
  label: string;
}

export const getNotificationPreferences = async (): Promise<{ preferences: NotificationPreferences; categories: NotificationCategory[] }> => {
  const response = await api.get('/notifications/preferences');
  return response.data;
};

export const updateNotificationPreferences = async (data: Partial<NotificationPreferences>) => {
  const response = await api.put('/notifications/preferences', data);
  return response.data as { preferences: NotificationPreferences };
};
