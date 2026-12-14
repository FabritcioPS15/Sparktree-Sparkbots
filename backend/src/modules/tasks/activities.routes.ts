import { Router, Request, Response } from 'express';
import { activitiesService } from './activities.service';
import { TaskError } from './tasks.service';
import { auditLogService, AuditLogEntry } from '../audit/auditLogService';

const router = Router();

const clientIp = (req: Request): string =>
  (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
  || req.socket?.remoteAddress
  || 'localhost';

const audit = (req: any, entry: Omit<AuditLogEntry, 'organizationId' | 'userId' | 'userEmail' | 'ip'>): void => {
  if (!req.organizationId) return;
  void auditLogService.log({
    organizationId: req.organizationId,
    userId: req.userId,
    userEmail: req.user?.email,
    ip: clientIp(req),
    ...entry,
  });
};

const fail = (res: Response, error: any, fallback: string) => {
  const status = error instanceof TaskError ? error.statusCode : (error?.statusCode || 500);
  if (status >= 500) console.error(`[Activities] ${fallback}:`, error);
  res.status(status).json({ error: status >= 500 ? fallback : error.message });
};

const ACTIVITY_FILTERS = [
  'type', 'contact_id', 'client_id', 'conversation_id', 'deal_id',
  'task_id', 'performed_by', 'from', 'to', 'page', 'limit',
] as const;

const pickFilters = (query: any) => {
  const filters: any = {};
  for (const key of ACTIVITY_FILTERS) {
    const value = query[key];
    if (value === undefined || value === null || value === '') continue;
    filters[key] = key === 'page' || key === 'limit' ? Number(value) : String(value);
  }
  return filters;
};

// GET /api/activities - Actividades históricas de la organización
router.get('/', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const result = await activitiesService.listActivities(orgId, pickFilters(req.query));
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudieron cargar las actividades');
  }
});

// GET /api/activities/:id
router.get('/:id', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const activity = await activitiesService.getActivity(orgId, req.params.id);
    res.json({ activity });
  } catch (error: any) {
    fail(res, error, 'No se pudo cargar la actividad');
  }
});

// POST /api/activities - Registrar actividad histórica
router.post('/', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const activity = await activitiesService.createActivity(orgId, req.body || {}, req.userId);
    audit(req, {
      action: 'CREATE',
      resourceType: 'activity',
      resourceId: activity.id,
      details: `Actividad registrada: ${activity.title}`,
    });
    res.status(201).json({ activity });
  } catch (error: any) {
    fail(res, error, 'No se pudo registrar la actividad');
  }
});

export default router;
