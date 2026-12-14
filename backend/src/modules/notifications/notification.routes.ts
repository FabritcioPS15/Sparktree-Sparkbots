import { Router, Request, Response } from 'express';
import { PERMISSIONS, ROLE_PERMISSIONS } from '../../access/catalog';
import { requirePermission } from '../../access/access.middleware';
import { PLAN_ENTITLEMENTS } from '../../billing/plan.catalog';
import { notificationService } from './notification.service';
import { notificationPreferencesService } from './notificationPreferences.service';
import { NOTIFICATION_CATEGORIES } from './notification.categories';
import { NotificationInput } from './notification.types';

const router = Router();
router.use(requirePermission('notifications.read'));

const getContext = (req: Request) => ({
  organizationId: req.organizationId!,
  userId: req.userId!,
});

const stringArray = (value: unknown, max = 50): string[] | null | undefined => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== 'string')) return null;
  return [...new Set(value)];
};

router.get('/', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const limit = Number(req.query.limit);
    const offset = Number(req.query.offset);
    const notifications = await notificationService.list(organizationId, userId, {
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      scope: typeof req.query.scope === 'string' ? req.query.scope : undefined,
      read: typeof req.query.read === 'string' ? req.query.read : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
    res.json(notifications);
  } catch (error) {
    console.error('Error listing notifications:', error);
    res.status(500).json({ error: 'No se pudieron obtener las notificaciones' });
  }
});

// H5 — Preferencias de notificación del usuario autenticado.
// Cualquier usuario puede gestionar sus propias preferencias (notifications.read).
router.get('/preferences', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const preferences = await notificationPreferencesService.get(organizationId, userId);
    res.json({ preferences, categories: NOTIFICATION_CATEGORIES });
  } catch (error) {
    console.error('Error getting notification preferences:', error);
    res.status(500).json({ error: 'No se pudieron obtener las preferencias' });
  }
});

router.put('/preferences', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const body = req.body || {};
    const result = await notificationPreferencesService.update(organizationId, userId, {
      mutedCategories: body.mutedCategories,
      desktopEnabled: body.desktopEnabled,
      soundEnabled: body.soundEnabled,
      quietHours: body.quietHours,
    });
    if (result === null) {
      return res.status(501).json({ error: 'Las preferencias de notificación aún no están disponibles en esta base de datos' });
    }
    res.json({ preferences: result });
  } catch (error: any) {
    if (error?.statusCode === 400) return res.status(400).json({ error: error.message });
    console.error('Error updating notification preferences:', error);
    res.status(500).json({ error: 'No se pudieron guardar las preferencias' });
  }
});

router.post('/publish', requirePermission('notifications.manage'), async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const audience = body.audience || {};
    const roles = stringArray(audience.roles);
    const permissions = stringArray(audience.permissions, PERMISSIONS.length);
    const plans = stringArray(audience.plans, 4);
    const features = stringArray(audience.features, Object.keys(PLAN_ENTITLEMENTS.enterprise).length);
    const userIds = stringArray(audience.userIds, 200);
    if ([roles, permissions, plans, features, userIds].some((value) => value === null)) {
      return res.status(400).json({ error: 'Audiencia inválida' });
    }
    if (roles?.some((role) => !Object.hasOwn(ROLE_PERMISSIONS, role))) {
      return res.status(400).json({ error: 'Rol de audiencia inválido' });
    }
    if (permissions?.some((permission) => !PERMISSIONS.includes(permission as any))) {
      return res.status(400).json({ error: 'Permiso de audiencia inválido' });
    }
    if (plans?.some((plan) => !Object.hasOwn(PLAN_ENTITLEMENTS, plan))) {
      return res.status(400).json({ error: 'Plan de audiencia inválido' });
    }
    const validFeatures = new Set(Object.values(PLAN_ENTITLEMENTS).flat());
    if (features?.some((feature) => !validFeatures.has(feature as any))) {
      return res.status(400).json({ error: 'Beneficio de audiencia inválido' });
    }
    if (userIds?.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
      return res.status(400).json({ error: 'Destinatario inválido' });
    }

    const input: NotificationInput = {
      category: String(body.category || 'general').trim().slice(0, 100),
      severity: body.severity,
      title: String(body.title || '').trim().slice(0, 200),
      message: String(body.message || '').trim().slice(0, 4000),
      scope: body.scope || 'user',
      expiresAt: body.expiresAt,
      dedupeKey: body.dedupeKey ? String(body.dedupeKey).trim().slice(0, 120) : undefined,
      action: body.action,
      audience: { roles, permissions, plans, features, userIds } as NotificationInput['audience'],
    };
    if (!['info', 'success', 'warning', 'error'].includes(input.severity) || !input.title || !input.message) {
      return res.status(400).json({ error: 'Contenido de notificación inválido' });
    }
    if (!['user', 'organization'].includes(input.scope || '')) {
      return res.status(400).json({ error: 'Scope inválido' });
    }
    if (input.expiresAt && (Number.isNaN(new Date(input.expiresAt).getTime()) || new Date(input.expiresAt) <= new Date())) {
      return res.status(400).json({ error: 'Expiración inválida' });
    }
    if (input.action && (
      typeof input.action.label !== 'string'
      || typeof input.action.path !== 'string'
      || !input.action.path.startsWith('/')
      || input.action.path.startsWith('//')
    )) {
      return res.status(400).json({ error: 'Acción inválida' });
    }

    const { organizationId, userId } = getContext(req);
    const notifications = await notificationService.publish(organizationId, userId, input);
    res.status(201).json(notifications);
  } catch (error) {
    console.error('Error publishing notification:', error);
    res.status(500).json({ error: 'No se pudo publicar la notificación' });
  }
});

router.patch('/:id/read', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const notification = await notificationService.setRead(organizationId, userId, String(req.params.id), true);
    if (!notification) return res.status(404).json({ error: 'Notificación no encontrada' });
    res.json(notification);
  } catch (error) {
    console.error('Error marking notification read:', error);
    res.status(500).json({ error: 'No se pudo actualizar la notificación' });
  }
});

router.patch('/:id/unread', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const notification = await notificationService.setRead(organizationId, userId, String(req.params.id), false);
    if (!notification) return res.status(404).json({ error: 'Notificación no encontrada' });
    res.json(notification);
  } catch (error) {
    console.error('Error marking notification unread:', error);
    res.status(500).json({ error: 'No se pudo actualizar la notificación' });
  }
});

router.post('/read-all', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    res.json({ updated: await notificationService.markAllRead(organizationId, userId) });
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    res.status(500).json({ error: 'No se pudieron actualizar las notificaciones' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const removed = await notificationService.remove(organizationId, userId, String(req.params.id));
    if (!removed) return res.status(404).json({ error: 'Notificación no encontrada' });
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting notification:', error);
    res.status(500).json({ error: 'No se pudo eliminar la notificación' });
  }
});

router.delete('/', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    await notificationService.clear(organizationId, userId);
    res.json({ success: true });
  } catch (error) {
    console.error('Error clearing notifications:', error);
    res.status(500).json({ error: 'No se pudo limpiar el historial' });
  }
});

export default router;
