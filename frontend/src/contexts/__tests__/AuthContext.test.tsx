import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';
import { queryClient } from '../../services/queryClient';

const apiMocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  selectOrganization: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../services/api', () => ({
  getCurrentSession: apiMocks.getCurrentSession,
  selectOrganization: apiMocks.selectOrganization,
  logout: apiMocks.logout,
}));

const sessionFor = (orgId: string, permissions: string[]) => ({
  user: { id: 'u1', email: 'u@t.com', full_name: 'U', role: 'staff', organization_id: orgId },
  organizationId: orgId,
  primaryOrganizationId: orgId,
  access: { role: 'staff', permissions },
});

let ctx: ReturnType<typeof useAuth> | null = null;
const Probe = () => {
  ctx = useAuth();
  return null;
};

const renderProvider = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );

beforeEach(() => {
  localStorage.clear();
  ctx = null;
  vi.clearAllMocks();
});

describe('AuthContext.switchOrganization', () => {
  it('actualiza organización y permisos al cambiar de tenant', async () => {
    apiMocks.getCurrentSession.mockResolvedValue(sessionFor('org-a', ['conversations.read']));
    apiMocks.selectOrganization.mockResolvedValue(sessionFor('org-b', ['campaigns.read', 'campaigns.manage']));

    renderProvider();
    await waitFor(() => expect(ctx?.organizationId).toBe('org-a'));
    expect(ctx?.permissions).toEqual(['conversations.read']);

    const clearSpy = vi.spyOn(queryClient, 'clear');
    await act(async () => {
      await ctx!.switchOrganization('org-b');
    });

    expect(ctx?.organizationId).toBe('org-b');
    expect(ctx?.permissions).toEqual(['campaigns.read', 'campaigns.manage']);
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });

  it('no cambia permisos si el switch falla', async () => {
    apiMocks.getCurrentSession.mockResolvedValue(sessionFor('org-a', ['conversations.read']));
    apiMocks.selectOrganization.mockRejectedValue(new Error('sin membresía'));

    renderProvider();
    await waitFor(() => expect(ctx?.organizationId).toBe('org-a'));

    await expect(
      act(async () => {
        await ctx!.switchOrganization('org-b');
      })
    ).rejects.toThrow('sin membresía');

    expect(ctx?.organizationId).toBe('org-a');
    expect(ctx?.permissions).toEqual(['conversations.read']);
  });

  it('restaura permisos desde la sesión al montar', async () => {
    apiMocks.getCurrentSession.mockResolvedValue(sessionFor('org-a', ['leads.read', 'leads.update']));
    renderProvider();
    await waitFor(() => expect(ctx?.loading).toBe(false));
    expect(ctx?.permissions).toEqual(['leads.read', 'leads.update']);
  });
});
