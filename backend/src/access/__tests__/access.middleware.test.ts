import { Request, Response, NextFunction } from 'express';
import { requireModuleAccess, requirePermission } from '../access.middleware';

const makeReq = (role?: string, method = 'GET'): Request =>
  ({ method, user: role ? { id: 'u1', role } : undefined } as unknown as Request);

const makeRes = () => {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res as Response & { status: jest.Mock; json: jest.Mock };
};

describe('requirePermission', () => {
  it('denies agents billing.manage', () => {
    const res = makeRes();
    const next = jest.fn() as NextFunction;
    requirePermission('billing.manage')(makeReq('agent'), res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows admin billing.manage', () => {
    const next = jest.fn() as NextFunction;
    requirePermission('billing.manage')(makeReq('admin'), makeRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it('denies admin platform.manage (reserved to super_admin)', () => {
    const res = makeRes();
    const next = jest.fn() as NextFunction;
    requirePermission('platform.manage')(makeReq('admin'), res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows super_admin platform.manage', () => {
    const next = jest.fn() as NextFunction;
    requirePermission('platform.manage')(makeReq('super_admin'), makeRes(), next);
    expect(next).toHaveBeenCalled();
  });
});

describe('requireModuleAccess', () => {
  const gate = requireModuleAccess('catalogs.read', 'catalogs.manage');

  it('allows GET with read permission', () => {
    const next = jest.fn() as NextFunction;
    gate(makeReq('agent', 'GET'), makeRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it('denies POST with only read permission', () => {
    const res = makeRes();
    const next = jest.fn() as NextFunction;
    gate(makeReq('agent', 'POST'), res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('denies staff automations writes (staff has read+execute only)', () => {
    const flowGate = requireModuleAccess('automations.read', 'automations.update');
    const res = makeRes();
    const next = jest.fn() as NextFunction;
    flowGate(makeReq('staff', 'DELETE'), res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows admin manage operations', () => {
    const next = jest.fn() as NextFunction;
    gate(makeReq('admin', 'PUT'), makeRes(), next);
    expect(next).toHaveBeenCalled();
  });
});
