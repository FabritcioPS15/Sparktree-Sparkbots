import api from '../http';

export interface OrgAnnouncement {
  id: string;
  organizationId: string;
  title: string | null;
  message: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  showPopup: boolean;
  createdBy: string | null;
  createdAt: string;
}

export interface CurrentAnnouncementResponse {
  announcement: OrgAnnouncement | null;
  viewed: boolean;
}

export const getCurrentAnnouncement = async (): Promise<CurrentAnnouncementResponse> => {
  try {
    const response = await api.get('/announcements/current');
    return response.data;
  } catch (error) {
    console.error('Error fetching current announcement:', error);
    throw error;
  }
};

export const markAnnouncementViewed = async (id: string) => {
  try {
    const response = await api.post(`/announcements/${id}/view`);
    return response.data;
  } catch (error) {
    console.error('Error marking announcement viewed:', error);
    throw error;
  }
};
