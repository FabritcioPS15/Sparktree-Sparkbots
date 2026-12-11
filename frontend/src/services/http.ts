import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add a request interceptor to include auth headers
api.interceptors.request.use((config) => {
  const savedSession = localStorage.getItem('sparkbot_session');
  if (savedSession) {
    try {
      const { organizationId } = JSON.parse(savedSession);
      if (organizationId && !/^\/auth\/(login|register|accept-invitation)$/.test(config.url || '')) {
        config.headers['X-Organization-ID'] = organizationId;
      }
    } catch (e) {
      console.error('Interceptor: Failed to parse session', e);
    }
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

// A 401 means the stored session no longer resolves to a valid user (expired
// JWT_SECRET, user deleted, or a session carried over from another
// environment). Drop it and send the user to /login instead of letting every
// request fail silently.
let redirectingToLogin = false;

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;

    if (status === 401 && !redirectingToLogin) {
      const onLoginPage = window.location.pathname === '/login';
      const isAuthRequest = error?.config?.url?.includes('/auth/login');

      // Do not clear the session while on the login form: that request is the
      // one trying to create a session in the first place.
      if (!isAuthRequest && !onLoginPage) {
        localStorage.removeItem('sparkbot_session');
        redirectingToLogin = true;
        console.warn('Session invalid or expired, redirecting to login');
        window.location.href = '/login';
      }
    }

    if (status === 429) {
      const retryAfter = error?.response?.data?.retryAfter;
      console.warn(
        `Rate limit exceeded.${retryAfter ? ` Retry in ${retryAfter}s.` : ''}`
      );
    }

    return Promise.reject(error);
  }
);

export default api;
