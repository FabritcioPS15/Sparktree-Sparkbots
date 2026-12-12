import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePermissions } from '../usePermissions';

const mockAuth = vi.hoisted(() => ({
  user: null as any,
  permissions: [] as string[],
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockAuth.user, permissions: mockAuth.permissions }),
}));

beforeEach(() => {
  mockAuth.user = { id: 'u1', role: 'staff', email: 's@t.com', full_name: 'S', organization_id: 'o1' };
  mockAuth.permissions = [];
});

describe('usePermissions', () => {
  it('can() devuelve false sin permisos (default-deny durante carga)', () => {
    const { result } = renderHook(() => usePermissions());
    expect(result.current.can('campaigns.read')).toBe(false);
    expect(result.current.can('platform.manage')).toBe(false);
  });

  it('can() respeta los permisos efectivos de la sesión', () => {
    mockAuth.permissions = ['campaigns.read', 'conversations.read'];
    const { result } = renderHook(() => usePermissions());
    expect(result.current.can('campaigns.read')).toBe(true);
    expect(result.current.can('campaigns.manage')).toBe(false);
    expect(result.current.can('conversations.read')).toBe(true);
  });

  it('canAny/canAll evalúan listas', () => {
    mockAuth.permissions = ['campaigns.read'];
    const { result } = renderHook(() => usePermissions());
    expect(result.current.canAny(['campaigns.read', 'orders.read'])).toBe(true);
    expect(result.current.canAny(['orders.read', 'quotes.read'])).toBe(false);
    expect(result.current.canAll(['campaigns.read'])).toBe(true);
    expect(result.current.canAll(['campaigns.read', 'orders.read'])).toBe(false);
  });

  it('expone role y flags de admin', () => {
    mockAuth.user = { ...mockAuth.user, role: 'super_admin' };
    const { result } = renderHook(() => usePermissions());
    expect(result.current.role).toBe('super_admin');
    expect(result.current.isSuperAdmin).toBe(true);
    expect(result.current.isAdmin).toBe(true);
  });

  it('agent no es admin', () => {
    mockAuth.user = { ...mockAuth.user, role: 'agent' };
    const { result } = renderHook(() => usePermissions());
    expect(result.current.isSuperAdmin).toBe(false);
    expect(result.current.isAdmin).toBe(false);
  });
});
