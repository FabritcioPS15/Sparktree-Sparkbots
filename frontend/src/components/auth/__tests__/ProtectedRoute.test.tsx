import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../ProtectedRoute';

const mockAuth = vi.hoisted(() => ({
  user: null as any,
  loading: false,
  activeProfile: null as any,
  permissions: [] as string[],
}));

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuth.user,
    loading: mockAuth.loading,
    activeProfile: mockAuth.activeProfile,
    permissions: mockAuth.permissions,
  }),
}));

vi.mock('../../../modules/auth/pages/ProfileSelection', () => ({
  ProfileSelection: () => <div>PROFILE_SELECTION</div>,
}));

const userOf = (role: string) => ({
  id: 'u1',
  email: 'u@test.com',
  full_name: 'User',
  role,
  organization_id: 'org1',
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<div>ROOT_PAGE</div>} />
        <Route path="/login" element={<div>LOGIN_PAGE</div>} />
        <Route path="/conversations" element={<div>CONVERSATIONS_PAGE</div>} />
        <Route
          path="*"
          element={
            <ProtectedRoute>
              <div>CHILDREN</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  mockAuth.user = null;
  mockAuth.loading = false;
  mockAuth.activeProfile = null;
  mockAuth.permissions = [];
});

describe('ProtectedRoute', () => {
  it('muestra loader mientras la sesión carga', () => {
    mockAuth.loading = true;
    renderAt('/campaigns');
    expect(screen.queryByText('CHILDREN')).toBeNull();
  });

  it('redirige a /login sin usuario', () => {
    renderAt('/campaigns');
    expect(screen.getByText('LOGIN_PAGE')).toBeTruthy();
  });

  it('redirige a la vista base del rol cuando el prefijo no está permitido', () => {
    mockAuth.user = userOf('agent');
    mockAuth.permissions = ['conversations.read', 'campaigns.read'];
    renderAt('/campaigns');
    expect(screen.getByText('CONVERSATIONS_PAGE')).toBeTruthy();
  });

  it('muestra AccessDenied cuando falta el permiso de la ruta', () => {
    mockAuth.user = userOf('admin');
    mockAuth.permissions = ['conversations.read']; // sin campaigns.read
    renderAt('/campaigns');
    expect(screen.getByText(/Acceso no autorizado/i)).toBeTruthy();
    expect(screen.queryByText('CHILDREN')).toBeNull();
  });

  it('no deniega por permiso mientras permissions está vacío (carga de sesión)', () => {
    mockAuth.user = userOf('admin');
    mockAuth.permissions = [];
    renderAt('/campaigns');
    expect(screen.getByText('CHILDREN')).toBeTruthy();
  });

  it('renderiza children con el permiso correcto', () => {
    mockAuth.user = userOf('admin');
    mockAuth.permissions = ['campaigns.read', 'campaigns.manage'];
    renderAt('/campaigns');
    expect(screen.getByText('CHILDREN')).toBeTruthy();
  });

  it('super_admin accede a rutas de plataforma con platform.manage', () => {
    mockAuth.user = userOf('super_admin');
    mockAuth.permissions = ['platform.manage'];
    renderAt('/superadmin/companies');
    expect(screen.getByText('CHILDREN')).toBeTruthy();
  });

  it('admin de organización NO accede a /superadmin aunque el prefijo sea *', () => {
    mockAuth.user = userOf('admin');
    mockAuth.permissions = ['campaigns.read'];
    renderAt('/superadmin/companies');
    // hasRouteAccess redirige al fallback del rol ('/') antes de evaluar permisos
    expect(screen.getByText('ROOT_PAGE')).toBeTruthy();
    expect(screen.queryByText('CHILDREN')).toBeNull();
  });

  it('empresa sin perfil seleccionado ve la selección de perfil', async () => {
    mockAuth.user = userOf('empresa');
    mockAuth.permissions = ['contacts.read'];
    mockAuth.activeProfile = null;
    renderAt('/clients');
    expect(await screen.findByText('PROFILE_SELECTION')).toBeTruthy();
  });

  it('empresa con perfil y permiso ve la página', () => {
    mockAuth.user = userOf('empresa');
    mockAuth.permissions = ['contacts.read'];
    mockAuth.activeProfile = { id: 'p1', name: 'Vendedor' };
    renderAt('/clients');
    expect(screen.getByText('CHILDREN')).toBeTruthy();
  });
});
