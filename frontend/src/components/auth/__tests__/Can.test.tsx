import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Can } from '../Can';

const mockAuth = vi.hoisted(() => ({
  user: { id: 'u1', role: 'staff', email: 's@t.com', full_name: 'S', organization_id: 'o1' } as any,
  permissions: [] as string[],
}));

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockAuth.user, permissions: mockAuth.permissions }),
}));

beforeEach(() => {
  mockAuth.permissions = [];
});

describe('<Can>', () => {
  it('no renderiza nada sin el permiso', () => {
    const { container } = render(
      <Can permission="campaigns.manage">
        <button>Gestionar</button>
      </Can>
    );
    expect(container.innerHTML).toBe('');
  });

  it('renderiza children con el permiso', () => {
    mockAuth.permissions = ['campaigns.manage'];
    render(
      <Can permission="campaigns.manage">
        <button>Gestionar</button>
      </Can>
    );
    expect(screen.getByText('Gestionar')).toBeTruthy();
  });

  it('read no implica manage', () => {
    mockAuth.permissions = ['campaigns.read'];
    const { container } = render(
      <Can permission="campaigns.manage">
        <button>Gestionar</button>
      </Can>
    );
    expect(container.innerHTML).toBe('');
  });

  it('soporta anyOf y fallback', () => {
    mockAuth.permissions = ['orders.read'];
    render(
      <Can anyOf={['campaigns.read', 'orders.read']} fallback={<span>Sin acceso</span>}>
        <span>Contenido</span>
      </Can>
    );
    expect(screen.getByText('Contenido')).toBeTruthy();
  });

  it('muestra fallback cuando no hay permiso', () => {
    render(
      <Can permission="platform.manage" fallback={<span>Solo super admin</span>}>
        <span>Secreto</span>
      </Can>
    );
    expect(screen.getByText('Solo super admin')).toBeTruthy();
    expect(screen.queryByText('Secreto')).toBeNull();
  });
});
