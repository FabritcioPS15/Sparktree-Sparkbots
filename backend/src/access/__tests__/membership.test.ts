jest.mock('../../core/config/supabase', () => ({ supabase: {} }));

import { OrganizationMembership, selectMembership } from '../membership';

describe('membership selection', () => {
  const memberships: OrganizationMembership[] = [
    { organizationId: 'store-a', role: 'admin', status: 'active' },
    { organizationId: 'store-b', role: 'agent', status: 'active' },
  ];

  it('selects the requested membership', () => {
    expect(selectMembership(memberships, 'store-b')?.role).toBe('agent');
  });

  it('rejects an organization where the user has no membership', () => {
    expect(selectMembership(memberships, 'store-c')).toBeNull();
  });

  it('uses the first active membership when none is requested', () => {
    expect(selectMembership(memberships)?.organizationId).toBe('store-a');
  });
});
