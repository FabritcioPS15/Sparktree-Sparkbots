import crypto from 'crypto';
import express, { NextFunction, Request, Response, Router } from 'express';
import { multiPlatformService } from '../integrations/platform/multiPlatformService';
import { getMetaWebhookVerifyToken } from '../integrations/platform/metaGraph';

const router = Router();

const captureRawBody = (req: Request, _res: Response, next: NextFunction): void => {
  if (Buffer.isBuffer(req.body) && !(req as any).rawBody) {
    (req as any).rawBody = req.body;
  }
  next();
};

const asyncRoute = (handler: (req: Request, res: Response) => Promise<void>) => {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      await handler(req, res);
    } catch (error) {
      console.error('[Webhooks] Error processing webhook');
      if (!res.headersSent) {
        res.status(500).json({ error: 'Webhook processing failed' });
      }
    }
  };
};

const verifyMetaWebhook = async (req: Request, res: Response): Promise<void> => {
  const expectedToken = getMetaWebhookVerifyToken();
  if (!expectedToken) {
    res.status(503).json({ error: 'Meta webhook verification is not configured' });
    return;
  }

  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode !== 'subscribe' || typeof token !== 'string' || token !== expectedToken) {
    res.status(403).json({ error: 'Verification failed' });
    return;
  }
  if (challenge === undefined || challenge === null) {
    res.status(400).json({ error: 'Missing hub.challenge' });
    return;
  }

  res.status(200).send(String(challenge));
};

const hasValidMetaSignature = (req: Request): boolean => {
  const signature = req.get('X-Hub-Signature-256');
  const rawBody = (req as any).rawBody;

  if (typeof signature !== 'string' || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) {
    return false;
  }
  if (!Buffer.isBuffer(rawBody)) {
    return false;
  }

  const expected = crypto.createHmac('sha256', process.env.META_APP_SECRET as string).update(rawBody).digest();
  const received = Buffer.from(signature.slice('sha256='.length), 'hex');

  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};

const handleMetaPost = async (req: Request, res: Response, platform: 'instagram' | 'facebook_messenger'): Promise<void> => {
  if (!process.env.META_APP_SECRET) {
    res.status(503).json({ error: 'Meta webhook signature validation is not configured' });
    return;
  }

  if (!hasValidMetaSignature(req)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }

  try {
    req.body = JSON.parse((req as any).rawBody.toString('utf8'));
  } catch {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    res.status(400).json({ error: 'Invalid webhook payload' });
    return;
  }

  await multiPlatformService.handleWebhook(platform, req, res);
};

// WhatsApp webhook is handled by /api/webhook in api.ts (webhookController.ts)
// This file only handles non-WhatsApp platform webhooks

// Telegram webhook
router.get('/telegram', asyncRoute((req, res) => multiPlatformService.verifyWebhook('telegram', req, res)));
router.post('/telegram', asyncRoute((req, res) => multiPlatformService.handleWebhook('telegram', req, res)));

// Instagram webhook
router.get('/instagram', asyncRoute(verifyMetaWebhook));
router.post(
  '/instagram',
  express.raw({ type: 'application/json', limit: '10mb' }),
  captureRawBody,
  asyncRoute((req, res) => handleMetaPost(req, res, 'instagram'))
);

// TikTok webhook
router.get('/tiktok', asyncRoute((req, res) => multiPlatformService.verifyWebhook('tiktok', req, res)));
router.post('/tiktok', asyncRoute((req, res) => multiPlatformService.handleWebhook('tiktok', req, res)));

// Facebook Messenger webhook
router.get('/facebook_messenger', asyncRoute(verifyMetaWebhook));
router.post(
  '/facebook_messenger',
  express.raw({ type: 'application/json', limit: '10mb' }),
  captureRawBody,
  asyncRoute((req, res) => handleMetaPost(req, res, 'facebook_messenger'))
);

// Mercado Libre webhook
router.get('/mercadolibre', asyncRoute((req, res) => multiPlatformService.verifyWebhook('mercadolibre', req, res)));
router.post('/mercadolibre', asyncRoute((req, res) => multiPlatformService.handleWebhook('mercadolibre', req, res)));

export default router;
