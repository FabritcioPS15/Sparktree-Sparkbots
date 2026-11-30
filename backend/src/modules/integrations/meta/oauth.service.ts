import axios from 'axios';
import { getMetaErrorMessage, getMetaGraphBaseUrl, getMetaGraphVersion } from '../platform/metaGraph';
import {
  createMetaGrantToken,
  createMetaOAuthState,
  MetaGrantPage,
  MetaPlatform,
  readMetaGrantToken,
  readMetaOAuthState,
} from './oauthTokens';

const getFrontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

const getRedirectUri = () => {
  const explicit = process.env.META_OAUTH_REDIRECT_URI;
  if (explicit) return explicit;
  const backendUrl = (process.env.BACKEND_PUBLIC_URL || process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
  return `${backendUrl}/api/meta/oauth/callback`;
};

const getRequiredConfig = () => {
  const config = {
    appId: process.env.META_APP_ID,
    appSecret: process.env.META_APP_SECRET,
    webhookVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
    redirectUri: getRedirectUri(),
  };
  const missing = Object.entries(config)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missing.length > 0) {
    throw new Error(`Falta configurar Meta en el backend: ${missing.join(', ')}`);
  }
  return config as NonNullable<typeof config> & { appId: string; appSecret: string; webhookVerifyToken: string; redirectUri: string };
};

const getScopes = (platform: MetaPlatform) => platform === 'instagram'
  ? ['instagram_basic', 'instagram_manage_messages', 'pages_show_list', 'pages_manage_metadata']
  : ['pages_show_list', 'pages_messaging', 'pages_manage_metadata'];

export const buildMetaAuthorizeUrl = (platform: MetaPlatform, userId: string, organizationId: string) => {
  const { appId, redirectUri } = getRequiredConfig();
  const state = createMetaOAuthState({ platform, userId, organizationId });
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state,
    response_type: 'code',
    scope: getScopes(platform).join(','),
  });
  return `https://www.facebook.com/${getMetaGraphVersion()}/dialog/oauth?${params.toString()}`;
};

const fetchPages = async (userAccessToken: string): Promise<MetaGrantPage[]> => {
  const pages: MetaGrantPage[] = [];
  let nextUrl: string | undefined = `${getMetaGraphBaseUrl()}/me/accounts`;

  while (nextUrl) {
    const response: any = nextUrl.startsWith(getMetaGraphBaseUrl())
      ? await axios.get(nextUrl, {
          params: {
            access_token: userAccessToken,
            fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url},tasks',
            limit: 100,
          },
        })
      : await axios.get(nextUrl);

    for (const page of response.data?.data || []) {
      if (!page?.id || !page?.access_token) continue;
      const picture = typeof page.picture === 'string' ? page.picture : page.picture?.data?.url;
      const instagram = page.instagram_business_account;
      pages.push({
        id: String(page.id),
        name: String(page.name || `Página ${page.id}`),
        picture,
        accessToken: String(page.access_token),
        instagramAccount: instagram?.id ? {
          id: String(instagram.id),
          username: instagram.username,
          name: instagram.name,
          picture: instagram.profile_picture_url,
        } : undefined,
      });
    }
    nextUrl = response.data?.paging?.next;
  }

  return pages;
};

const frontendCallbackUrl = (params: { grant?: string; platform?: MetaPlatform; error?: string }) => {
  const url = new URL(`${getFrontendUrl()}/meta/callback`);
  if (params.grant) {
    url.hash = new URLSearchParams({ grant: params.grant, platform: params.platform || '' }).toString();
  } else if (params.error) {
    url.hash = new URLSearchParams({
      error: params.error,
      ...(params.platform ? { platform: params.platform } : {}),
    }).toString();
  }
  return url.toString();
};

const getStatePlatform = (stateToken: string): MetaPlatform | undefined => {
  if (!stateToken) return undefined;
  try {
    return readMetaOAuthState(stateToken).platform;
  } catch {
    return undefined;
  }
};

export const handleMetaOAuthCallback = async (query: Record<string, unknown>) => {
  const code = typeof query.code === 'string' ? query.code : '';
  const stateToken = typeof query.state === 'string' ? query.state : '';
  const oauthError = typeof query.error === 'string' ? query.error : '';
  const errorDescription = typeof query.error_description === 'string' ? query.error_description : '';
  const platform = getStatePlatform(stateToken);

  if (oauthError || !code) {
    return frontendCallbackUrl({
      error: errorDescription || 'No autorizaste el acceso con Facebook. Puedes intentarlo nuevamente.',
      platform,
    });
  }

  try {
    const state = readMetaOAuthState(stateToken);
    const { appId, appSecret, redirectUri } = getRequiredConfig();
    const baseUrl = getMetaGraphBaseUrl();

    const shortTokenResponse = await axios.get(`${baseUrl}/oauth/access_token`, {
      params: {
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
      },
    });
    const shortToken = shortTokenResponse.data?.access_token;
    if (!shortToken) throw new Error('Meta no devolvió un token de acceso');

    const longTokenResponse = await axios.get(`${baseUrl}/oauth/access_token`, {
      params: {
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortToken,
      },
    });
    const userAccessToken = longTokenResponse.data?.access_token;
    if (!userAccessToken) throw new Error('Meta no devolvió un token de larga duración');

    const allPages = await fetchPages(userAccessToken);
    const pages = state.platform === 'instagram'
      ? allPages.filter(page => page.instagramAccount?.id)
      : allPages;

    if (pages.length === 0) {
      throw new Error(state.platform === 'instagram'
        ? 'No encontramos una cuenta profesional de Instagram vinculada a tus páginas de Facebook.'
        : 'No encontramos páginas de Facebook administradas por esta cuenta.');
    }

    const grant = createMetaGrantToken({
      platform: state.platform,
      userId: state.userId,
      organizationId: state.organizationId,
      pages,
    });
    return frontendCallbackUrl({ grant, platform: state.platform });
  } catch (error: any) {
    console.error('[Meta OAuth] Error en callback:', getMetaErrorMessage(error));
    return frontendCallbackUrl({ error: getMetaErrorMessage(error), platform });
  }
};

export const getMetaGrantPages = (grantToken: string, userId: string, organizationId: string) => {
  const grant = readMetaGrantToken(grantToken);
  if (grant.userId !== userId || grant.organizationId !== organizationId) {
    throw new Error('Esta autorización pertenece a otra sesión');
  }
  return {
    platform: grant.platform,
    pages: grant.pages.map(page => ({
      id: page.id,
      name: page.name,
      picture: page.picture,
      instagramAccount: page.instagramAccount,
    })),
  };
};

export const selectMetaGrantPage = (grantToken: string, pageId: string, userId: string, organizationId: string) => {
  const grant = readMetaGrantToken(grantToken);
  if (grant.userId !== userId || grant.organizationId !== organizationId) {
    throw new Error('Esta autorización pertenece a otra sesión');
  }
  const page = grant.pages.find(item => item.id === pageId);
  if (!page) throw new Error('La página seleccionada no está incluida en la autorización');
  return { platform: grant.platform, page };
};

export const getMetaOAuthConfigStatus = () => {
  try {
    const config = getRequiredConfig();
    return {
      configured: true,
      redirectUri: config.redirectUri,
      webhookVerifyTokenConfigured: Boolean(config.webhookVerifyToken),
    };
  } catch (error: any) {
    return { configured: false, error: error.message };
  }
};
