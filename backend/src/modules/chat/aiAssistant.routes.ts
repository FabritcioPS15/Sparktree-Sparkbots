import { Router, Request, Response } from 'express';
import { requireModuleAccess, requirePermission } from '../../access/access.middleware';
import { aiAssistantService } from './aiAssistant.service';
import { SendMessageError } from './conversationMessenger.service';

const router = Router();

const orgId = (req: Request) => req.organizationId as string | undefined;

const handle = (fn: (req: Request) => Promise<any>) => async (req: Request, res: Response) => {
  try {
    res.json(await fn(req));
  } catch (error: any) {
    if (error instanceof SendMessageError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('[AIAssistant] Error:', error);
    res.status(500).json({ error: error?.message || 'Error del asistente IA' });
  }
};

// GET /api/ai-assistant/status — ¿hay provider configurado?
router.get('/status', requireModuleAccess('ai.use'), handle(async (req) => ({
  available: await aiAssistantService.isAvailable(orgId(req)!),
})));

// POST /api/ai-assistant/conversations/:id/suggest — respuesta sugerida (no envía)
router.post('/conversations/:id/suggest', requireModuleAccess('ai.use'), handle(async (req) =>
  aiAssistantService.suggestReply(orgId(req)!, String(req.params.id))
));

// POST /api/ai-assistant/conversations/:id/summarize — resumen (no envía)
router.post('/conversations/:id/summarize', requireModuleAccess('ai.use'), handle(async (req) =>
  aiAssistantService.summarize(orgId(req)!, String(req.params.id))
));

// GET /api/ai-assistant/conversations/:id/auto-reply — estado del toggle
router.get('/conversations/:id/auto-reply', requireModuleAccess('ai.use'), handle(async (req) =>
  aiAssistantService.getAutoReply(orgId(req)!, String(req.params.id))
));

// GET /api/ai-assistant/prompt — instrucciones personalizadas del asistente
router.get('/prompt', requirePermission('platform.manage'), handle(async (req) =>
  aiAssistantService.getAssistantPrompt(orgId(req)!)
));

// PUT /api/ai-assistant/prompt — { prompt: string } (máx. 2000 chars)
router.put('/prompt', requirePermission('platform.manage'), handle(async (req) =>
  aiAssistantService.setAssistantPrompt(orgId(req)!, String(req.body?.prompt ?? ''))
));

// PUT /api/ai-assistant/conversations/:id/auto-reply — { enabled: boolean }
router.put('/conversations/:id/auto-reply', requireModuleAccess('conversations.respond', 'ai.use'), handle(async (req) => {
  const enabled = !!req.body?.enabled;
  return aiAssistantService.setAutoReply(orgId(req)!, String(req.params.id), enabled, (req as any).userId || null);
}));

export default router;
