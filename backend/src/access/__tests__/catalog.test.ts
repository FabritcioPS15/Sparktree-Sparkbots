import { getRolePermissions, hasPermission, normalizeRole } from '../catalog';

describe('access catalog', () => {
  it('normalizes legacy roles without granting extra privileges', () => {
    expect(normalizeRole('empresa')).toBe('admin');
    expect(normalizeRole('agente')).toBe('agent');
    expect(normalizeRole('owner')).toBe('admin');
    expect(normalizeRole('unknown')).toBe('agent');
  });

  it('keeps billing and team administration away from staff', () => {
    expect(hasPermission('staff', 'billing.read')).toBe(false);
    expect(hasPermission('staff', 'team.manage')).toBe(false);
    expect(hasPermission('staff', 'conversations.respond')).toBe(true);
  });

  it('restricts agents to assigned-support capabilities', () => {
    expect(hasPermission('agent', 'leads.read')).toBe(false);
    expect(hasPermission('agent', 'conversations.respond')).toBe(true);
    expect(getRolePermissions('admin')).toContain('platform.manage');
  });
});
