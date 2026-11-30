import { Request, Response, NextFunction } from 'express';
import { getRolePermissions, hasPermission, normalizeRole, Permission } from './catalog';
import './access.types';

export function requirePermission(...permissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const allowed = permissions.every((permission) => hasPermission(req.user?.role, permission));
    if (!allowed) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'No tienes permisos para realizar esta acción',
      });
    }
    return next();
  };
}

export function requireAnyPermission(...permissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const allowed = permissions.some((permission) => hasPermission(req.user?.role, permission));
    if (!allowed) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'No tienes permisos para realizar esta acción',
      });
    }
    return next();
  };
}

export function attachAccessContext(req: Request, _res: Response, next: NextFunction) {
  if (!req.user || !req.organizationId) return next();
  req.access = {
    userId: req.user.id,
    organizationId: req.organizationId,
    role: normalizeRole(req.user.role),
    permissions: getRolePermissions(req.user.role),
  };
  return next();
}
