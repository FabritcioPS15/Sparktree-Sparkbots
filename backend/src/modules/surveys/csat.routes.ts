import { Router, Request, Response } from 'express';
import { requireModuleAccess } from '../../access/access.middleware';
import { csatService } from './csat.service';
import { loadConversationForSend, sendConversationText, SendMessageError } from '../chat/conversationMessenger.service';

const router = Router();

const orgId = (req: Request) => req.organizationId as string | undefined;

// GET /api/surveys — listado admin (reports.read)
router.get('/', requireModuleAccess('reports.read'), async (req: Request, res: Response) => {
  try {
    const result = await csatService.listSurveys(orgId(req)!, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      offset: req.query.offset ? Number(req.query.offset) : undefined,
    });
    res.json(result);
  } catch (error: any) {
    console.error('Error listing CSAT surveys:', error);
    res.status(500).json({ error: error?.message || 'No se pudieron obtener las encuestas' });
  }
});

// GET /api/surveys/stats?days=30 — métricas CSAT (reports.read)
router.get('/stats', requireModuleAccess('reports.read'), async (req: Request, res: Response) => {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
    res.json(await csatService.getCsatStats(orgId(req)!, days));
  } catch (error: any) {
    console.error('Error getting CSAT stats:', error);
    res.status(500).json({ error: error?.message || 'No se pudieron obtener las métricas CSAT' });
  }
});

// POST /api/surveys/:conversationId — creación manual (conversations.respond)
// Normalmente la encuesta se crea sola al cerrar la conversación; este endpoint
// permite regenerarla si fue deshabilitada o nunca se creó.
router.post('/:conversationId', requireModuleAccess('conversations.respond'), async (req: Request, res: Response) => {
  try {
    const survey = await csatService.createSurveyForConversation(orgId(req)!, String(req.params.conversationId));
    if (!survey) {
      return res.status(409).json({ error: 'Ya existe una encuesta para esta conversación o no aplica' });
    }
    res.status(201).json({ survey });
  } catch (error: any) {
    console.error('Error creating CSAT survey:', error);
    res.status(500).json({ error: error?.message || 'No se pudo crear la encuesta' });
  }
});

// POST /api/surveys/:conversationId/send — envía el link de la encuesta por el
// canal de la conversación (WhatsApp/Instagram/Messenger). Crea la encuesta si
// no existe; el mensaje queda como outbound sender_type='system'.
router.post('/:conversationId/send', requireModuleAccess('conversations.respond'), async (req: Request, res: Response) => {
  try {
    const org = orgId(req)!;
    const conversationId = String(req.params.conversationId);

    const conversation = await loadConversationForSend(org, conversationId);
    if (!conversation) return res.status(404).json({ error: 'Conversación no encontrada' });
    if ((conversation as any).status && (conversation as any).status !== 'closed') {
      return res.status(400).json({ error: 'La conversación debe estar cerrada para enviar la encuesta' });
    }

    // Asegurar que existe la encuesta (idempotente) y obtener su token.
    let survey = await csatService.getSurveyForConversation(org, conversationId);
    if (!survey || survey.status === 'disabled') {
      survey = await csatService.createSurveyForConversation(org, conversationId);
    }
    if (!survey) {
      return res.status(409).json({ error: 'Ya existe una encuesta para esta conversación o no aplica' });
    }
    if (survey.status === 'responded') {
      return res.status(409).json({ error: 'La encuesta ya fue respondida' });
    }

    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
    const link = `${frontendUrl}/survey/${survey.token}`;
    const text = `¡Hola! Gracias por contactarnos. ¿Podrías calificar la atención que recibiste? Toma menos de un minuto:\n${link}`;

    const { message } = await sendConversationText(org, conversation, text, {
      sentBy: (req as any).userId || null,
      senderType: 'system',
      dedupeKey: `csat:${survey.id}`,
    });

    res.json({ success: true, surveyId: survey.id, token: survey.token, message });
  } catch (error: any) {
    if (error instanceof SendMessageError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error sending CSAT survey:', error);
    res.status(500).json({ error: error?.message || 'No se pudo enviar la encuesta' });
  }
});

export default router;
