import express from 'express';
import { requirePermission } from '../../access/access.middleware';
import { hasPermission } from '../../access/catalog';
import { getMyWorkQueue } from './workQueue.service';

const router = express.Router();

/**
 * GET /api/work-queue
 * Cola de trabajo del usuario autenticado en la organización activa.
 * Secciones sensibles se incluyan según permisos del rol:
 *  - tasks: requiere tasks.read
 *  - unassigned: requiere conversations.assign
 */
router.get('/', requirePermission('conversations.read'), async (req: any, res) => {
  try {
    const orgId = req.organizationId as string | undefined;
    const userId = req.access?.userId || req.user?.id;
    if (!orgId || !userId) {
      return res.status(400).json({ error: 'Organization ID and user required' });
    }
    const role = req.user?.role;
    const canTasks = hasPermission(role, 'tasks.read');
    const canAssign = hasPermission(role, 'conversations.assign');
    const queue = await getMyWorkQueue(orgId, userId, {
      includeTasks: canTasks,
      includeUnassigned: canAssign,
    });
    res.json({ ...queue, sections: { tasks: canTasks, unassigned: canAssign } });
  } catch (e: any) {
    console.error('[workqueue] Error:', e?.message || e);
    res.status(500).json({ error: e?.message || 'Error al obtener la cola de trabajo' });
  }
});

export default router;
