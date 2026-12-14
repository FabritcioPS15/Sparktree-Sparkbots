// I6 — Tests de integración del middleware de autenticación y resolución
// de tenant. Cubre: sesiones inválidas, manipulación de X-Organization-ID,
// membresías revocadas/suspendidas (vía filtro status='active' en la query),
// y acceso cross-store de super_admin con auditoría.

const mockTableQueues: Record<string, Array<{ data: any; error: any }>> = {};

function enqueue(table: string, result: { data: any; error: any }): void {
  (mockTableQueues[table] ||= []).push(result);
}

jest.mock('../../config/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => {
      const next = () =>
        mockTableQueues[table]?.length
          ? mockTableQueues[table].shift()!
          : { data: null, error: { message: `sin mock para ${table}` } };
      const chain: any = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === 'single' || prop === 'maybeSingle') {
              return () => Promise.resolve(next());
            }
            if (prop === 'then') {
              return (resolve: any) => Promise.resolve(next()).then(resolve);
            }
            return () => chain;
          },
        }
      );
      return chain;
    }),
  },
}));

jest.mock('../../../modules/onboarding/organization.service', () => ({
  organizationService: {
    getPublicBranding: jest.fn(async () => null),
  },
}));

jest.mock('../../../modules/audit/auditLogService', () => ({
  auditLogService: {
    log: jest.fn(async () => undefined),
  },
}));

import { authenticateToken } from '../auth';
import { createSessionToken } from '../../../modules/auth/session';
import { organizationService } from '../../../modules/onboarding/organization.service';
import { auditLogService } from '../../../modules/audit/auditLogService';

const ORG_A = 'org-a';
const ORG_B = 'org-b';

function mockRes() {
  const res: any = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

function mockReq(overrides: any = {}): any {
  return {
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  };
}

function memberUser(userId: string, role = 'agent', organizationId = ORG_A) {
  return {
    id: userId,
    organization_id: organizationId,
    email: `${userId}@test.dev`,
    full_name: 'Test User',
    name: 'Test User',
    role,
  };
}

function membershipRow(orgId: string, role: string, status = 'active') {
  return {
    organization_id: orgId,
    role,
    status,
    organizations: { id: orgId, name: `Org ${orgId}`, plan: 'free' },
  };
}

describe('authenticateToken — autenticación y resolución de tenant', () => {
  const previousSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret-with-at-least-32-characters';
    for (const key of Object.keys(mockTableQueues)) delete mockTableQueues[key];
    jest.clearAllMocks();
  });

  afterAll(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  it('rechaza requests sin token con 401', async () => {
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(mockReq(), res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rechaza tokens manipulados o de otro emisor con 401', async () => {
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(
      mockReq({ headers: { authorization: 'Bearer token.invalido.aqui' } }),
      res,
      next
    );
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rechaza un JWT válido cuyo usuario ya no existe', async () => {
    const userId = 'ghost-user';
    enqueue('users', { data: null, error: { message: 'not found' } });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(
      mockReq({ headers: { authorization: `Bearer ${createSessionToken(userId)}` } }),
      res,
      next
    );
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('usuario de org A no puede suplantar org B vía X-Organization-ID (403)', async () => {
    const userId = 'user-org-a';
    enqueue('users', { data: memberUser(userId), error: null });
    // La query de membresías solo devuelve filas activas del propio usuario.
    enqueue('organization_members', {
      data: [membershipRow(ORG_A, 'agent')],
      error: null,
    });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(
      mockReq({
        headers: {
          authorization: `Bearer ${createSessionToken(userId)}`,
          'x-organization-id': ORG_B,
        },
      }),
      res,
      next
    );
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'No tienes acceso a esta organización' })
    );
  });

  it('sin header de organización usa la primera membresía activa y fija el rol de membresía', async () => {
    const userId = 'user-multi';
    enqueue('users', { data: memberUser(userId, 'admin', 'legacy-org'), error: null });
    enqueue('organization_members', {
      data: [membershipRow(ORG_A, 'agent'), membershipRow(ORG_B, 'staff')],
      error: null,
    });
    (organizationService.getPublicBranding as jest.Mock).mockResolvedValueOnce(null);
    const req = mockReq({
      headers: { authorization: `Bearer ${createSessionToken(userId)}` },
    });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.organizationId).toBe(ORG_A);
    expect(req.user.role).toBe('agent'); // rol de membresía, no el de users
    expect(req.user.organization_id).toBe(ORG_A);
  });

  it('con header válido selecciona esa membresía y su rol', async () => {
    const userId = 'user-multi-2';
    enqueue('users', { data: memberUser(userId, 'admin', 'legacy-org'), error: null });
    enqueue('organization_members', {
      data: [membershipRow(ORG_A, 'agent'), membershipRow(ORG_B, 'staff')],
      error: null,
    });
    const req = mockReq({
      headers: {
        authorization: `Bearer ${createSessionToken(userId)}`,
        'x-organization-id': ORG_B,
      },
    });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.organizationId).toBe(ORG_B);
    expect(req.user.role).toBe('staff');
  });

  it('usuario sin membresías activas recibe 403', async () => {
    const userId = 'user-no-membership';
    enqueue('users', { data: memberUser(userId), error: null });
    enqueue('organization_members', { data: [], error: null });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(
      mockReq({ headers: { authorization: `Bearer ${createSessionToken(userId)}` } }),
      res,
      next
    );
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('super_admin puede entrar a otra organización y queda auditado', async () => {
    const userId = 'super-1';
    enqueue('users', {
      data: memberUser(userId, 'super_admin', ORG_A),
      error: null,
    });
    enqueue('organization_members', { data: [], error: null });
    enqueue('organizations', { data: { id: ORG_B }, error: null });
    const req = mockReq({
      headers: {
        authorization: `Bearer ${createSessionToken(userId)}`,
        'x-organization-id': ORG_B,
      },
    });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.organizationId).toBe(ORG_B);
    expect(req.user.role).toBe('super_admin');
    expect(auditLogService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: ORG_B,
        userId,
        metadata: { accessMode: 'super_admin_cross_store' },
      })
    );
  });

  it('super_admin con organización inexistente recibe 404', async () => {
    const userId = 'super-2';
    enqueue('users', {
      data: memberUser(userId, 'super_admin', ORG_A),
      error: null,
    });
    enqueue('organization_members', { data: [], error: null });
    enqueue('organizations', { data: null, error: { message: 'not found' } });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(
      mockReq({
        headers: {
          authorization: `Bearer ${createSessionToken(userId)}`,
          'x-organization-id': 'org-inexistente',
        },
      }),
      res,
      next
    );
    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });

  it('la cookie sparkbot_auth también autentica', async () => {
    const userId = 'user-cookie';
    enqueue('users', { data: memberUser(userId), error: null });
    enqueue('organization_members', {
      data: [membershipRow(ORG_A, 'staff')],
      error: null,
    });
    const token = createSessionToken(userId);
    const req = mockReq({
      headers: { cookie: `otra=1; sparkbot_auth=${encodeURIComponent(token)}` },
    });
    const res = mockRes();
    const next = jest.fn();
    await authenticateToken(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.user.role).toBe('staff');
  });
});
