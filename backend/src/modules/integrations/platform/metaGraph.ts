export const getMetaGraphVersion = () => process.env.META_GRAPH_API_VERSION || 'v27.0';

export const getMetaGraphBaseUrl = () => `https://graph.facebook.com/${getMetaGraphVersion()}`;

export const getMetaWebhookVerifyToken = () => process.env.META_WEBHOOK_VERIFY_TOKEN || '';

export const getMetaWebhookUrl = (platform: 'instagram' | 'facebook_messenger') => {
  const baseUrl = (process.env.BACKEND_PUBLIC_URL || process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
  return `${baseUrl}/api/webhooks/${platform}`;
};

export const getMetaErrorMessage = (error: any): string => {
  const graphMessage = error?.response?.data?.error?.message;
  if (typeof graphMessage === 'string') return graphMessage;
  return error instanceof Error ? error.message : 'Error al comunicarse con Meta';
};
