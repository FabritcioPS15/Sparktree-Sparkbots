import api from '../http';

export const getUsers = async () => {
  try {
    const response = await api.get('/users');
    return response.data;
  } catch (error) {
    console.error('Error fetching users:', error);
    throw error;
  }
};

export const getSystemUsers = async () => {
  try {
    const response = await api.get('/admin/users');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.error('Error fetching system users:', error);
    return [];
  }
};

export const getTeamUsers = async (options: { strict?: boolean } = {}) => {
  try {
    const response = await api.get('/users/team');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error: any) {
    if (error?.response?.status !== 429) console.error('Error fetching team users:', error);
    if (options.strict) throw error;
    return [];
  }
};

export const getAuditLogs = async (params: {
  search?: string;
  action?: string;
  userId?: string;
  page?: number;
  pageSize?: number;
} = {}) => {
  try {
    const response = await api.get('/audit-logs', { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    throw error;
  }
};

export const deleteUser = async (id: string) => {
  try {
    const response = await api.delete(`/users/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting user:', error);
    throw error;
  }
};

export const deleteUsersBulk = async (ids: string[]) => {
  try {
    const response = await api.post('/users/delete-bulk', { ids });
    return response.data;
  } catch (error) {
    console.error('Error deleting users bulk:', error);
    throw error;
  }
};
