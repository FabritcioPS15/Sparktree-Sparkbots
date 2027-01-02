import api from '../http';

export interface BusinessModuleOption {
  id: string;
  label: string;
}

export interface OrganizationBusinessProfile {
  business_type: 'individual' | 'company';
  industry: string;
  description: string;
  template_id: string;
  enabled_modules: string[];
  setup_completed_at: string | null;
}

export const getOrganizationBusinessProfile = async (): Promise<{ profile: OrganizationBusinessProfile | null; catalog: BusinessModuleOption[] }> => {
  const response = await api.get('/organizations/business-profile');
  return response.data;
};

export const recommendBusinessModules = async (data: { businessType: string; industry: string; description: string }) => {
  const response = await api.post('/organizations/business-profile/recommend', data);
  return response.data as { templateId: string; enabledModules: string[]; reasons: Record<string, string>; source: 'ia' | 'plantilla' };
};

export const saveOrganizationBusinessProfile = async (data: {
  businessType: 'individual' | 'company';
  industry: string;
  description: string;
  templateId: string;
  enabledModules: string[];
}) => {
  const response = await api.put('/organizations/business-profile', data);
  return response.data;
};

export const getPublicOrganizationBranding = async () => {
  const response = await api.get('/auth/organizations/public');
  return response.data;
};

export const getCurrentOrganization = async () => {
  const response = await api.get('/organizations/current');
  return response.data;
};

export const updateOrganizationBranding = async (data: any) => {
  const response = await api.patch('/organizations/branding', data);
  return response.data;
};

export const getOrganizationMembers = async () => {
  const response = await api.get('/organizations/members');
  return response.data;
};

export const updateOrganizationMemberRole = async (userId: string, role: string) => {
  const response = await api.patch(`/organizations/members/${userId}`, { role });
  return response.data;
};

export const getOrganizationInvitations = async () => {
  const response = await api.get('/organizations/invitations');
  return response.data;
};

export const createOrganizationInvitation = async (data: { email: string; role: string }) => {
  const response = await api.post('/organizations/invitations', data);
  return response.data;
};

export const revokeOrganizationInvitation = async (id: string) => {
  const response = await api.delete(`/organizations/invitations/${id}`);
  return response.data;
};

export const previewOrganizationInvitation = async (token: string) => {
  const response = await api.get(`/auth/invitation/${token}`);
  return response.data;
};

export const acceptOrganizationInvitation = async (data: { token: string; fullName: string; password?: string }) => {
  const response = await api.post('/auth/accept-invitation', data);
  return response.data;
};

export const getOrganizations = async () => {
  const response = await api.get('/auth/organizations');
  return response.data;
};

export const selectOrganization = async (organizationId: string) => {
  const response = await api.post('/auth/organizations/select', { organizationId });
  return response.data;
};
