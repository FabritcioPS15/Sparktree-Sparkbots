import api from '../http';

export const getAdminOrganizations = async () => {
  try {
    const response = await api.get('/admin/organizations');
    return response.data;
  } catch (error) {
    console.error('Error fetching organizations:', error);
    throw error;
  }
};

export const createOrganization = async (orgData: any) => {
  try {
    const response = await api.post('/admin/organizations', orgData);
    return response.data;
  } catch (error) {
    console.error('Error creating organization:', error);
    throw error;
  }
};

export const updateOrganization = async (id: string, orgData: any) => {
  try {
    const response = await api.put(`/admin/organizations/${id}`, orgData);
    return response.data;
  } catch (error) {
    console.error('Error updating organization:', error);
    throw error;
  }
};

export const deleteOrganization = async (id: string) => {
  try {
    const response = await api.delete(`/admin/organizations/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting organization:', error);
    throw error;
  }
};

export const updateOrganizationPayment = async (id: string, paymentStatus: string) => {
  try {
    const response = await api.put(`/admin/organizations/${id}/payment`, { paymentStatus });
    return response.data;
  } catch (error) {
    console.error('Error updating payment:', error);
    throw error;
  }
};

export interface OrganizationAnnouncementPayload {
  notification: string;
  showPopup: boolean;
  title?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export const updateOrganizationNotification = async (id: string, payload: OrganizationAnnouncementPayload) => {
  try {
    const response = await api.put(`/admin/organizations/${id}/notification`, {
      notification: payload.notification,
      showPopup: payload.showPopup,
      title: payload.title || null,
      imageUrl: payload.imageUrl || null,
      ctaLabel: payload.ctaLabel || null,
      ctaUrl: payload.ctaUrl || null,
    });
    return response.data;
  } catch (error) {
    console.error('Error updating notification:', error);
    throw error;
  }
};

export const getOrganizationProfile = async (id: string) => {
  try {
    const response = await api.get(`/admin/organizations/${id}/profile`);
    return response.data;
  } catch (error) {
    console.error('Error fetching organization profile:', error);
    throw error;
  }
};

export const getOrganizationNotifications = async () => {
  try {
    const response = await api.get('/admin/organizations/notifications');
    return response.data;
  } catch (error) {
    console.error('Error fetching notifications:', error);
    throw error;
  }
};
