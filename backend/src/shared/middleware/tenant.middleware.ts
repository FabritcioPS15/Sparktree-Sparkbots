import { Request, Response, NextFunction } from 'express';

export class TenantNotFoundException extends Error {
  constructor(tenantId: string) {
    super(`Tenant not found: ${tenantId}`);
    this.name = 'TenantNotFoundException';
  }
}

export class TenantMiddleware {
  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!req.user || !req.organizationId) {
      res.status(401).json({
        error: 'Tenant ID required',
        message: 'Authenticate and select an organization',
      });
      return;
    }

    req.tenantId = req.organizationId;
    req.companyId = req.organizationId;
    req.userId = req.user.id;
    next();
  }
}

export const createTenantMiddleware = () => {
  const middleware = new TenantMiddleware();
  return middleware.use.bind(middleware);
};

export const tenantMiddleware = new TenantMiddleware();
