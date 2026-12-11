import api from '../http';

// Billing endpoints
export const getPlans = async () => {
  try {
    const response = await api.get('/billing/plans');
    return response.data;
  } catch (error) {
    console.error('Error fetching plans:', error);
    throw error;
  }
};

export const getPlan = async (id: string) => {
  try {
    const response = await api.get(`/billing/plans/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching plan:', error);
    throw error;
  }
};

export const createSubscription = async (data: { tenantId: string; planId: string; cycle: string; trialDays?: number }) => {
  try {
    const response = await api.post('/billing/subscriptions', data);
    return response.data;
  } catch (error) {
    console.error('Error creating subscription:', error);
    throw error;
  }
};

export const getSubscription = async (tenantId: string) => {
  try {
    const response = await api.get(`/billing/subscriptions/${tenantId}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching subscription:', error);
    throw error;
  }
};

export const updateSubscription = async (id: string, updates: any) => {
  try {
    const response = await api.put(`/billing/subscriptions/${id}`, updates);
    return response.data;
  } catch (error) {
    console.error('Error updating subscription:', error);
    throw error;
  }
};

export const cancelSubscription = async (id: string, cancelAtPeriodEnd: boolean = true) => {
  try {
    const response = await api.post(`/billing/subscriptions/${id}/cancel`, { cancelAtPeriodEnd });
    return response.data;
  } catch (error) {
    console.error('Error cancelling subscription:', error);
    throw error;
  }
};

export const getInvoices = async (tenantId: string) => {
  try {
    const response = await api.get(`/billing/invoices/${tenantId}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching invoices:', error);
    throw error;
  }
};

export const createInvoice = async (data: { tenantId: string; subscriptionId: string; items: any[] }) => {
  try {
    const response = await api.post('/billing/invoices', data);
    return response.data;
  } catch (error) {
    console.error('Error creating invoice:', error);
    throw error;
  }
};

export const payInvoice = async (id: string, paymentMethodId: string) => {
  try {
    const response = await api.post(`/billing/invoices/${id}/pay`, { paymentMethodId });
    return response.data;
  } catch (error) {
    console.error('Error paying invoice:', error);
    throw error;
  }
};

export const getPaymentMethods = async (tenantId: string) => {
  try {
    const response = await api.get(`/billing/payment-methods/${tenantId}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching payment methods:', error);
    throw error;
  }
};

export const addPaymentMethod = async (data: any) => {
  try {
    const response = await api.post('/billing/payment-methods', data);
    return response.data;
  } catch (error) {
    console.error('Error adding payment method:', error);
    throw error;
  }
};

export const setDefaultPaymentMethod = async (id: string, tenantId: string) => {
  try {
    const response = await api.put(`/billing/payment-methods/${id}/default`, { tenantId });
    return response.data;
  } catch (error) {
    console.error('Error setting default payment method:', error);
    throw error;
  }
};

export const recordUsage = async (data: { tenantId: string; subscriptionId: string; metrics: any }) => {
  try {
    const response = await api.post('/billing/usage', data);
    return response.data;
  } catch (error) {
    console.error('Error recording usage:', error);
    throw error;
  }
};

export const getUsage = async (tenantId: string, startDate?: Date, endDate?: Date) => {
  try {
    const params: any = {};
    if (startDate) params.startDate = startDate.toISOString();
    if (endDate) params.endDate = endDate.toISOString();
    const response = await api.get(`/billing/usage/${tenantId}`, { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching usage:', error);
    throw error;
  }
};

export const checkLimits = async (tenantId: string) => {
  try {
    const response = await api.get(`/billing/limits/${tenantId}`);
    return response.data;
  } catch (error) {
    console.error('Error checking limits:', error);
    throw error;
  }
};

export const getPublicPlans = async () => {
  const response = await api.get('/auth/plans');
  return response.data;
};
