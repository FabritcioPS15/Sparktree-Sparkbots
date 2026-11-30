import type { Permission } from './catalog';

export interface AuthUser {
  id: string;
  organization_id: string | null;
  email: string;
  full_name: string;
  name?: string | null;
  role: string;
}

export interface AccessContext {
  userId: string;
  organizationId: string;
  role: string;
  permissions: Permission[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      userId?: string;
      organizationId?: string;
      tenantId?: string;
      companyId?: string;
      access?: AccessContext;
    }
  }
}

export {};
