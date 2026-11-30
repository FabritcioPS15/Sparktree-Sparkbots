import { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase';
import { getSessionToken, verifySessionToken } from '../../modules/auth/session';
import { normalizeRole } from '../../access/catalog';
import { AuthUser } from '../../access/access.types';
import { getUserMemberships, organizationExists, selectMembership } from '../../access/membership';
import { organizationService } from '../../modules/onboarding/organization.service';
import { auditLogService } from '../../modules/audit/auditLogService';

const MEMO_TTL_MS = 60 * 1000;
const userMemo = new Map<string, { user: AuthUser; expiresAt: number }>();
const auditedCrossStoreAccess = new Map<string, number>();

export function getCachedUser(userId: string): AuthUser | undefined {
  const entry = userMemo.get(userId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    userMemo.delete(userId);
    return undefined;
  }
  return entry.user;
}

export async function fetchUser(userId: string): Promise<AuthUser | null> {
  const cached = getCachedUser(userId);
  if (cached) return cached;

  const { data: user, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();

  if (error || !user) return null;

  const authUser: AuthUser = {
    id: user.id,
    organization_id: user.organization_id,
    email: user.email,
    full_name: user.full_name || user.name || '',
    name: user.name,
    role: user.role,
  };
  userMemo.set(userId, { user: authUser, expiresAt: Date.now() + MEMO_TTL_MS });
  return authUser;
}

async function auditCrossStoreAccess(req: Request, user: AuthUser, organizationId: string): Promise<void> {
  if (normalizeRole(user.role) !== 'super_admin' || user.organization_id === organizationId) return;
  const key = `${user.id}:${organizationId}`;
  const now = Date.now();
  const lastAudit = auditedCrossStoreAccess.get(key);
  if (lastAudit && now - lastAudit < 60 * 60 * 1000) return;
  if (auditedCrossStoreAccess.size > 1000) {
    for (const [entryKey, timestamp] of auditedCrossStoreAccess) {
      if (now - timestamp >= 60 * 60 * 1000) auditedCrossStoreAccess.delete(entryKey);
    }
  }
  auditedCrossStoreAccess.set(key, now);
  await auditLogService.log({
    organizationId,
    userId: user.id,
    userEmail: user.email,
    action: 'OTHER',
    resourceType: 'organization',
    resourceId: organizationId,
    details: 'Acceso administrativo a otra tienda',
    ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'localhost',
    metadata: { accessMode: 'super_admin_cross_store' },
  });
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export const authenticateToken = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = getSessionToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Sesión requerida' });
    }

    let userId: string;
    try {
      userId = verifySessionToken(token).sub;
    } catch {
      return res.status(401).json({ error: 'Unauthorized', message: 'Sesión inválida o expirada' });
    }

    const user = await fetchUser(userId);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Usuario no encontrado' });
    }

    const requestedOrgId = typeof req.headers['x-organization-id'] === 'string'
      ? req.headers['x-organization-id']
      : undefined;
    let hostOrganizationId: string | undefined;
    if (!requestedOrgId) {
      try {
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        const branding = await organizationService.getPublicBranding(Array.isArray(host) ? host[0] : host);
        hostOrganizationId = branding?.id;
      } catch (error: any) {
        if (!/schema cache|column .* does not exist|does not exist/i.test(error?.message || '')) throw error;
      }
    }
    const selectedOrganizationId = requestedOrgId || hostOrganizationId;
    const memberships = await getUserMemberships(user);
    const isSuperAdmin = normalizeRole(user.role) === 'super_admin';
    let organizationId: string | null = null;
    let activeRole = user.role;

    if (isSuperAdmin) {
      organizationId = selectedOrganizationId || memberships[0]?.organizationId || user.organization_id;
      if (organizationId && !(await organizationExists(organizationId))) {
        return res.status(404).json({ error: 'Organización no encontrada' });
      }
      activeRole = 'super_admin';
    } else {
      const membership = selectMembership(memberships, selectedOrganizationId);
      if (!membership) {
        return res.status(403).json({
          error: 'Forbidden',
          message: selectedOrganizationId
            ? 'No tienes acceso a esta organización'
            : 'No tienes una organización activa',
        });
      }
      organizationId = membership.organizationId;
      activeRole = membership.role;
    }

    if (!organizationId) {
      return res.status(403).json({ error: 'Forbidden', message: 'Selecciona una organización' });
    }

    await auditCrossStoreAccess(req, user, organizationId);
    req.user = { ...user, organization_id: organizationId, role: activeRole };
    req.userId = user.id;
    req.organizationId = organizationId;
    req.tenantId = organizationId;
    req.companyId = organizationId;
    return next();
  } catch (error) {
    console.error('[Auth Middleware] Error:', error);
    return next(error);
  }
};
