import api from '../http';

// Auth endpoints
export const getCurrentSession = async () => {
  const response = await api.get('/auth/me');
  return response.data;
};

export const login = async (email: string, password: string) => {
  try {
    const response = await api.post('/auth/login', { email, password });
    return response.data;
  } catch (error) {
    console.error('Error logging in:', error);
    throw error;
  }
};

export const devLogin = async (email: string, role?: string) => {
  const response = await api.post('/auth/dev-login', { email, role });
  return response.data;
};

export const register = async (data: { email: string; password: string; name: string; organizationName: string; organizationSlug?: string; planId?: string; trialDays?: number }) => {
  try {
    const response = await api.post('/auth/register', data);
    return response.data;
  } catch (error) {
    console.error('Error registering:', error);
    throw error;
  }
};

export const recoverPassword = async (email: string) => {
  try {
    const response = await api.post('/auth/recover-password', { email });
    return response.data;
  } catch (error) {
    console.error('Error recovering password:', error);
    throw error;
  }
};

export const resetPassword = async (token: string, newPassword: string) => {
  try {
    const response = await api.post('/auth/reset-password', { token, newPassword });
    return response.data;
  } catch (error) {
    console.error('Error resetting password:', error);
    throw error;
  }
};

export const logout = async () => {
  try {
    const response = await api.post('/auth/logout');
    return response.data;
  } catch (error) {
    console.error('Error logging out:', error);
    throw error;
  }
};
