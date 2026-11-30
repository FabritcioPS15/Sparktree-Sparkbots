import { Request, Response, NextFunction } from 'express';

export interface TenantRequest extends Request {
  organizationId?: string;
  user?: any;
}

export const tenantMiddleware = (req: TenantRequest, res: Response, next: NextFunction) => {
  if (req.organizationId) return next();

  if (req.user?.organization_id) {
    req.organizationId = req.user.organization_id;
    return next();
  }

  return res.status(401).json({
    error: 'Organization ID requerido',
    message: 'Autentícate y selecciona una organización',
  });
};
