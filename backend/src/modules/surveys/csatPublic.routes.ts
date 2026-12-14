import { Router, Request, Response } from 'express';
import { csatService } from './csat.service';

/**
 * Rutas públicas de encuestas CSAT — SIN autenticación.
 * Se montan antes del middleware authenticateToken (igual que /api/webhooks).
 * Solo exponen datos mínimos por token; el token es un UUID no adivinable.
 */
const router = Router();

// GET /api/public/surveys/:token — estado de la encuesta + nombre de org
router.get('/:token', async (req: Request, res: Response) => {
  try {
    const view = await csatService.getPublicSurvey(String(req.params.token));
    res.json(view);
  } catch (error: any) {
    console.error('Error getting public survey:', error);
    res.status(500).json({ error: 'No se pudo cargar la encuesta' });
  }
});

// POST /api/public/surveys/:token/respond — { rating: 1-5, comment?: string }
router.post('/:token/respond', async (req: Request, res: Response) => {
  try {
    const result = await csatService.submitSurvey(String(req.params.token), {
      rating: req.body?.rating,
      comment: req.body?.comment,
    });
    if (!result.ok) {
      const status = result.error === 'token_invalido' ? 404
        : result.error === 'encuesta_cerrada' ? 410
        : result.error === 'no_disponible' ? 503
        : 400;
      return res.status(status).json({ error: result.error });
    }
    res.json({ success: true, alreadyResponded: result.alreadyResponded });
  } catch (error: any) {
    console.error('Error submitting survey:', error);
    res.status(500).json({ error: 'No se pudo registrar tu respuesta' });
  }
});

export default router;
