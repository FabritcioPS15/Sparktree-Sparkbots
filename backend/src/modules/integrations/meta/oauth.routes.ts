import { Router, Response } from 'express';
import { tenantMiddleware, TenantRequest } from '../../../core/middleware/tenant';
import { multiPlatformService } from '../platform/multiPlatformService';
import { getMetaWebhookUrl } from '../platform/metaGraph';
import {
  buildMetaAuthorizeUrl,
  getMetaGrantPages,
  getMetaOAuthConfigStatus,
  handleMetaOAuthCallback,
  selectMetaGrantPage,
} from './oauth.service';
import { MetaPlatform } from './oauthTokens';

const router = Router();

const isMetaPlatform = (value: unknown): value is MetaPlatform => value === 'instagram' || value === 'facebook_messenger';

router.get('/config', tenantMiddleware, (_req: TenantRequest, res: Response) => {
  res.json(getMetaOAuthConfigStatus());
});

router.get('/authorize', tenantMiddleware, (req: TenantRequest, res: Response) => {
  try {
    const platform = req.query.platform;
    if (!isMetaPlatform(platform)) {
      return res.status(400).json({ error: 'Plataforma inválida. Usa instagram o facebook_messenger.' });
    }
    if (!req.user?.id || !req.organizationId) {
      return res.status(401).json({ error: 'Sesión u organización no disponibles' });
    }
    const authorizeUrl = buildMetaAuthorizeUrl(platform, req.user.id, req.organizationId);
    return res.json({ authorizeUrl });
  } catch (error: any) {
    return res.status(503).json({ error: error.message });
  }
});

export const metaOAuthCallback = async (req: any, res: Response) => {
  try {
    const redirectUrl = await handleMetaOAuthCallback(req.query as Record<string, unknown>);
    return res.redirect(302, redirectUrl);
  } catch (error: any) {
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
    const url = new URL(`${frontendUrl}/meta/callback`);
    url.hash = new URLSearchParams({ error: 'No se pudo completar la autorización con Meta.' }).toString();
    return res.redirect(302, url.toString());
  }
};

router.get('/callback', metaOAuthCallback);

router.post('/grant', tenantMiddleware, (req: TenantRequest, res: Response) => {
  try {
    const { grantToken } = req.body;
    if (!grantToken || !req.user?.id || !req.organizationId) {
      return res.status(400).json({ error: 'Autorización incompleta' });
    }
    return res.json(getMetaGrantPages(grantToken, req.user.id, req.organizationId));
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/complete', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const { grantToken, pageId } = req.body;
    if (!grantToken || !pageId || !req.user?.id || !req.organizationId) {
      return res.status(400).json({ error: 'Faltan datos para completar la conexión' });
    }

    const { platform, page } = selectMetaGrantPage(grantToken, pageId, req.user.id, req.organizationId);
    const webhookVerifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
    const appSecret = process.env.META_APP_SECRET;
    const appId = process.env.META_APP_ID;
    if (!webhookVerifyToken || !appSecret || !appId) {
      return res.status(503).json({ error: 'META_APP_ID, META_APP_SECRET y META_WEBHOOK_VERIFY_TOKEN son obligatorios' });
    }

    const webhookUrl = getMetaWebhookUrl(platform);
    const platformAccountId = platform === 'instagram' ? page.instagramAccount!.id : page.id;
    const displayName = platform === 'instagram'
      ? (page.instagramAccount?.username ? `@${page.instagramAccount.username.replace(/^@/, '')}` : page.instagramAccount?.name || page.name)
      : page.name;
    const config = platform === 'instagram'
      ? {
          instagram_business_account_id: platformAccountId,
          facebook_page_id: page.id,
          access_token: page.accessToken,
          webhook_verify_token: webhookVerifyToken,
          webhook_url: webhookUrl,
          subscribed_fields: ['messages', 'messaging_postbacks'],
          username: page.instagramAccount?.username,
          profile_picture: page.instagramAccount?.picture,
        }
      : {
          page_id: page.id,
          page_access_token: page.accessToken,
          app_id: appId,
          app_secret: appSecret,
          webhook_verify_token: webhookVerifyToken,
          webhook_url: webhookUrl,
          subscribed_fields: ['messages', 'messaging_postbacks'],
          profile_picture: page.picture,
        };

    const connection = await multiPlatformService.createConnection(
      req.user.id,
      platform,
      displayName,
      config,
      { organizationId: req.organizationId, platformAccountId },
    );

    try {
      await multiPlatformService.startConnection(connection.id);
    } catch (error: any) {
      return res.status(502).json({
        error: `La credencial se guardó, pero Meta no confirmó la conexión: ${error.message}`,
        connectionId: connection.id,
      });
    }

    return res.json({
      message: 'Conexión completada',
      connection: {
        id: connection.id,
        platformType: platform,
        displayName,
        platformAccountId,
        status: 'connected',
      },
    });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
