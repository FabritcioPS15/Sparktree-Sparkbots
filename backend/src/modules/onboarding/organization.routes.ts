import { Router, Request, Response } from 'express';
import { requirePermission } from '../../access/access.middleware';
import { organizationService, normalizeHost } from './organization.service';
import { sendQuotaError } from '../../billing/quota';
import { auditLogService } from '../audit/auditLogService';

const router = Router();

const clientIp = (req: Request): string =>
  (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
  || req.socket?.remoteAddress
  || 'localhost';

const fail = (res: Response, error: any, fallback: string) => {
  if (sendQuotaError(res, error)) return;
  if (error?.statusCode) {
    return res.status(error.statusCode).json({ error: error.message || fallback });
  }
  if (error?.code === 'PGRST202') {
    return res.status(503).json({ error: 'La migración de onboarding aún no está aplicada' });
  }
  if (error?.code === '23505') {
    return res.status(409).json({ error: 'Ya existe un registro con estos datos' });
  }
  console.error(fallback, error);
  return res.status(500).json({ error: fallback });
};

router.get('/current', async (req: Request, res: Response) => {
  try {
    res.json(await organizationService.getCurrent(req.organizationId!));
  } catch (error) {
    fail(res, error, 'No se pudo cargar la organización');
  }
});

router.patch('/branding', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  try {
    const { name, logoUrl, primaryColor, secondaryColor, customDomain } = req.body || {};
    if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.length > 120)) {
      return res.status(400).json({ error: 'Nombre inválido' });
    }
    for (const color of [primaryColor, secondaryColor]) {
      if (color !== undefined && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) {
        return res.status(400).json({ error: 'Color inválido' });
      }
    }
    if (logoUrl !== undefined && logoUrl !== '') {
      try {
        const url = new URL(logoUrl);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid');
      } catch {
        return res.status(400).json({ error: 'URL de logo inválida' });
      }
    }
    if (customDomain !== undefined && customDomain !== '' && !normalizeHost(customDomain)) {
      return res.status(400).json({ error: 'Dominio inválido' });
    }
    res.json(await organizationService.updateBranding(req.organizationId!, { name, logoUrl, primaryColor, secondaryColor, customDomain }));
  } catch (error) {
    fail(res, error, 'No se pudo actualizar la marca blanca');
  }
});

router.get('/members', requirePermission('team.read'), async (req: Request, res: Response) => {
  try {
    res.json(await organizationService.listMembers(req.organizationId!));
  } catch (error) {
    fail(res, error, 'No se pudo cargar el equipo');
  }
});

router.patch('/members/:userId', requirePermission('team.manage'), async (req: Request, res: Response) => {
  try {
    const { role } = req.body || {};
    const userId = String(req.params.userId);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
      return res.status(400).json({ error: 'Usuario inválido' });
    }
    if (!['admin', 'staff', 'agent'].includes(role)) {
      return res.status(400).json({ error: 'Rol inválido' });
    }
    const member = await organizationService.updateMemberRole(req.organizationId!, userId, role, req.user?.role);
    if (!member) return res.status(404).json({ error: 'Miembro no encontrado' });
    void auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: req.user?.email,
      action: 'UPDATE',
      resourceType: 'organization_member',
      resourceId: userId,
      details: `Rol de miembro actualizado a ${role}`,
      ip: clientIp(req),
      metadata: { newRole: role },
    });
    res.json(member);
  } catch (error) {
    fail(res, error, 'No se pudo actualizar el rol del miembro');
  }
});

router.get('/invitations', requirePermission('team.read'), async (req: Request, res: Response) => {
  try {
    res.json(await organizationService.listInvitations(req.organizationId!));
  } catch (error) {
    fail(res, error, 'No se pudieron cargar las invitaciones');
  }
});

router.post('/invitations', requirePermission('team.manage'), async (req: Request, res: Response) => {
  try {
    const { email, role } = req.body || {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Email inválido' });
    }
    if (!['admin', 'staff', 'agent'].includes(role)) {
      return res.status(400).json({ error: 'Rol inválido' });
    }
    const invitation = await organizationService.createInvitation(req.organizationId!, req.userId!, email, role);
    void auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: req.user?.email,
      action: 'CREATE',
      resourceType: 'organization_invitation',
      resourceId: invitation?.id,
      details: `Invitación creada para ${email} con rol ${role}`,
      ip: clientIp(req),
    });
    res.status(201).json(invitation);
  } catch (error) {
    fail(res, error, 'No se pudo crear la invitación');
  }
});

router.delete('/invitations/:id', requirePermission('team.manage'), async (req: Request, res: Response) => {
  try {
    const revoked = await organizationService.revokeInvitation(req.organizationId!, String(req.params.id));
    if (!revoked) return res.status(404).json({ error: 'Invitación no encontrada' });
    void auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: req.user?.email,
      action: 'DELETE',
      resourceType: 'organization_invitation',
      resourceId: String(req.params.id),
      details: 'Invitación revocada',
      ip: clientIp(req),
    });
    res.json({ success: true });
  } catch (error) {
    fail(res, error, 'No se pudo revocar la invitación');
  }
});

export default router;
