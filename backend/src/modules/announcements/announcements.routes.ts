import { Router, Request, Response } from 'express';
import { requirePermission } from '../../access/access.middleware';
import { announcementsService } from './announcements.service';

const router = Router();

const getContext = (req: Request) => ({
  organizationId: req.organizationId!,
  userId: req.userId!,
});

// GET /api/announcements/current — último anuncio popup no visto del usuario
router.get('/current', requirePermission('notifications.read'), async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const current = await announcementsService.getCurrent(organizationId, userId);
    res.json(current || { announcement: null, viewed: false });
  } catch (error) {
    console.error('Error fetching current announcement:', error);
    res.status(500).json({ error: 'No se pudo obtener el anuncio' });
  }
});

// POST /api/announcements/:id/view — marcar como visto (popup cerrado)
router.post('/:id/view', requirePermission('notifications.read'), async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const ok = await announcementsService.markViewed(organizationId, req.params.id, userId);
    if (!ok) return res.status(404).json({ error: 'Anuncio no encontrado' });
    res.json({ success: true });
  } catch (error) {
    console.error('Error marking announcement viewed:', error);
    res.status(500).json({ error: 'No se pudo registrar la vista' });
  }
});

export default router;
