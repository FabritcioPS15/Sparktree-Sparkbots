import { Router, Request, Response } from 'express';
import { tasksService, TaskError } from './tasks.service';
import { auditLogService, AuditLogEntry } from '../audit/auditLogService';
import { notificationService } from '../notifications/notification.service';
import { requirePermission } from '../../access/access.middleware';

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
  if (status >= 500) console.error(`[Tasks] ${fallback}:`, error);
  res.status(status).json({ error: status >= 500 ? fallback : error.message });
};

const TASK_FILTERS = [
  'status', 'priority', 'assigned_to', 'unassigned', 'overdue',
  'contact_id', 'client_id', 'conversation_id', 'deal_id',
  'due_from', 'due_to', 'search', 'page', 'limit', 'sort',
] as const;

const pickFilters = (query: any) => {
  const filters: any = {};
  for (const key of TASK_FILTERS) {
    const value = query[key];
    if (value === undefined || value === null || value === '') continue;
    if (key === 'unassigned' || key === 'overdue') {
      filters[key] = value === 'true' || value === true;
    } else if (key === 'page' || key === 'limit') {
      filters[key] = Number(value);
    } else {
      filters[key] = String(value);
    }
  }
  return filters;
};

// GET /api/tasks/mine - Tareas del usuario actual (assigned o creadas por él)
router.get('/mine', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const result = await tasksService.listMyTasks(orgId, req.userId, pickFilters(req.query));
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudieron cargar las tareas');
  }
});

// GET /api/tasks - Listado paginado con filtros
router.get('/', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const result = await tasksService.listTasks(orgId, pickFilters(req.query));
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudieron cargar las tareas');
  }
});

// GET /api/tasks/:id
router.get('/:id', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const task = await tasksService.getTask(orgId, req.params.id);
    res.json({ task });
  } catch (error: any) {
    fail(res, error, 'No se pudo cargar la tarea');
  }
});

// POST /api/tasks
router.post('/', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const task = await tasksService.createTask(orgId, req.body || {}, req.userId);
    audit(req, {
      action: 'CREATE',
      resourceType: 'task',
      resourceId: task.id,
      details: `Tarea creada: ${task.title}`,
    });
    if (task.assigned_to && task.assigned_to !== req.userId) {
      void notificationService.publish(orgId, req.userId, {
        category: 'tasks',
        severity: 'info',
        title: 'Nueva tarea asignada',
        message: `Se te asignó la tarea "${task.title}"`,
        action: { label: 'Ver tareas', path: '/tasks' },
        audience: { userIds: [task.assigned_to] },
        scope: 'user',
        dedupeKey: `task-assign-${task.id}-${task.assigned_to}`,
      }).catch(() => undefined);
    }
    res.status(201).json({ task });
  } catch (error: any) {
    fail(res, error, 'No se pudo crear la tarea');
  }
});

// PATCH /api/tasks/:id
router.patch('/:id', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const task = await tasksService.updateTask(orgId, req.params.id, req.body || {}, req.userId);
    audit(req, {
      action: 'UPDATE',
      resourceType: 'task',
      resourceId: task.id,
      details: `Tarea actualizada: ${task.title}`,
      metadata: { status: task.status, assignedTo: task.assigned_to },
    });
    res.json({ task });
  } catch (error: any) {
    fail(res, error, 'No se pudo actualizar la tarea');
  }
});

// PATCH /api/tasks/:id/assign - requiere tasks.assign
router.patch('/:id/assign', requirePermission('tasks.assign'), async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const { assigned_to } = req.body || {};
    if (assigned_to !== null && assigned_to !== undefined && typeof assigned_to !== 'string') {
      return res.status(400).json({ error: 'assigned_to inválido' });
    }
    const task = await tasksService.assignTask(orgId, req.params.id, assigned_to ?? null, req.userId);
    audit(req, {
      action: 'ASSIGN',
      resourceType: 'task',
      resourceId: task.id,
      details: `Tarea reasignada: ${task.title}`,
      metadata: { assignedTo: task.assigned_to },
    });
    if (task.assigned_to && task.assigned_to !== req.userId) {
      void notificationService.publish(orgId, req.userId, {
        category: 'tasks',
        severity: 'info',
        title: 'Tarea asignada',
        message: `Se te asignó la tarea "${task.title}"`,
        action: { label: 'Ver tareas', path: '/tasks' },
        audience: { userIds: [task.assigned_to] },
        scope: 'user',
        dedupeKey: `task-assign-${task.id}-${task.assigned_to}`,
      }).catch(() => undefined);
    }
    res.json({ task });
  } catch (error: any) {
    fail(res, error, 'No se pudo asignar la tarea');
  }
});

const statusRoute = (status: 'completed' | 'pending' | 'in_progress' | 'cancelled', label: string) =>
  async (req: any, res: Response) => {
    try {
      const orgId = req.organizationId;
      if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
      const task = await tasksService.setStatus(orgId, req.params.id, status, req.userId);
      audit(req, {
        action: 'UPDATE',
        resourceType: 'task',
        resourceId: task.id,
        details: `Tarea ${label}: ${task.title}`,
        metadata: { status: task.status },
      });
      res.json({ task });
    } catch (error: any) {
      fail(res, error, `No se pudo ${label.toLowerCase()} la tarea`);
    }
  };

router.patch('/:id/complete', statusRoute('completed', 'completada'));
router.patch('/:id/reopen', statusRoute('pending', 'reabierta'));
router.patch('/:id/cancel', statusRoute('cancelled', 'cancelada'));

// DELETE /api/tasks/:id - soft delete
router.delete('/:id', async (req: any, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    const task = await tasksService.getTask(orgId, req.params.id);
    await tasksService.deleteTask(orgId, req.params.id);
    audit(req, {
      action: 'DELETE',
      resourceType: 'task',
      resourceId: req.params.id,
      details: `Tarea eliminada: ${task.title}`,
    });
    res.json({ success: true });
  } catch (error: any) {
    fail(res, error, 'No se pudo eliminar la tarea');
  }
});

export default router;
