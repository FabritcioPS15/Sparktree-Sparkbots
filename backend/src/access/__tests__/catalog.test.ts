import { hasPermission, normalizeRole } from '../catalog';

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
    expect(hasPermission('agent', 'integrations.manage')).toBe(false);
    expect(hasPermission('agent', 'catalogs.read')).toBe(true);
  });

  it('reserves platform.manage for super_admin only', () => {
    expect(hasPermission('super_admin', 'platform.manage')).toBe(true);
    expect(hasPermission('admin', 'platform.manage')).toBe(false);
    expect(hasPermission('empresa', 'platform.manage')).toBe(false);
    expect(hasPermission('owner', 'platform.manage')).toBe(false);
    expect(hasPermission('staff', 'platform.manage')).toBe(false);
    expect(hasPermission('agent', 'platform.manage')).toBe(false);
    // admin conserva la administración de su organización
    expect(hasPermission('admin', 'billing.manage')).toBe(true);
    expect(hasPermission('admin', 'team.manage')).toBe(true);
    expect(hasPermission('admin', 'campaigns.manage')).toBe(true);
  });

  it('scopes task permissions by role (H1)', () => {
    expect(hasPermission('agent', 'tasks.read')).toBe(true);
    expect(hasPermission('agent', 'tasks.manage')).toBe(true);
    expect(hasPermission('agent', 'tasks.assign')).toBe(false);
    expect(hasPermission('staff', 'tasks.read')).toBe(true);
    expect(hasPermission('staff', 'tasks.manage')).toBe(true);
    expect(hasPermission('staff', 'tasks.assign')).toBe(true);
    expect(hasPermission('admin', 'tasks.assign')).toBe(true);
    expect(hasPermission('super_admin', 'tasks.assign')).toBe(true);
  });
});
