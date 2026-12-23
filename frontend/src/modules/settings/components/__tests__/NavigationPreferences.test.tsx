import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationPreferences } from '../NavigationPreferences';

const mockAuth = vi.hoisted(() => ({
  organizationId: 'org1' as string | null,
  user: { role: 'staff', full_name: 'Agente' } as any,
}));
const mockAddNotification = vi.hoisted(() => vi.fn());

// staff ve la mayoría de rutas pero no plataforma; permisos limitados a unos pocos.
const STAFF_PERMS = [
  'dashboard.read', 'conversations.read', 'contacts.read', 'tasks.read',
  'calendar.read', 'settings.read',
] as any[];

vi.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('../../../../hooks/usePermissions', () => ({
  usePermissions: () => ({ can: (p: string) => STAFF_PERMS.includes(p) }),
}));
vi.mock('../../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ addNotification: mockAddNotification }),
}));
const GROUPS = vi.hoisted(() => ([
  {
    id: 'principal',
    name: 'Principal',
    icon: () => null,
    items: [
      { icon: () => null, label: 'Dashboard', path: '/', permission: 'dashboard.read' },
      { icon: () => null, label: 'Conversaciones', path: '/conversations', permission: 'conversations.read' },
      { icon: () => null, label: 'Analíticas', path: '/analytics', permission: 'reports.read' },
    ],
  },
  {
    id: 'crm',
    name: 'CRM',
    icon: () => null,
    items: [
      { icon: () => null, label: 'Clientes', path: '/clients', permission: 'contacts.read' },
      { icon: () => null, label: 'Campañas', path: '/campaigns', permission: 'campaigns.read' },
    ],
  },
]));

vi.mock('../../../../components/layout/Sidebar', () => ({ sidebarGroups: GROUPS }));

const apiMocks = vi.hoisted(() => ({
  getNavigationPreferences: vi.fn(),
  updateNavigationPreferences: vi.fn(),
  resetNavigationPreferences: vi.fn(),
}));
vi.mock('../../../../services/api', () => apiMocks);

const renderSection = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NavigationPreferences />
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.getNavigationPreferences.mockResolvedValue({
    preferences: { hiddenModules: [] },
    modules: [],
  });
  apiMocks.updateNavigationPreferences.mockImplementation(async (hidden: string[]) => ({
    preferences: { hiddenModules: hidden },
  }));
  apiMocks.resetNavigationPreferences.mockResolvedValue({ preferences: { hiddenModules: [] } });
});

describe('NavigationPreferences — H4.5', () => {
  it('renderiza módulos agrupados por categoría', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByText('Conversaciones')).toBeTruthy());
    expect(screen.getByText('Clientes')).toBeTruthy();
    expect(screen.getByText('General')).toBeTruthy();
    expect(screen.getByText('Analítica')).toBeTruthy(); // override de /analytics
  });

  it('muestra badge "Sin acceso" y deshabilita módulos no autorizados', async () => {
    renderSection();
    await waitFor(() => expect(screen.getAllByText('Sin acceso').length).toBeGreaterThan(0));
    // Campañas: staff no tiene campaigns.read ni ruta /campaigns? staff sí tiene
    // /campaigns en prefijos, pero no el permiso → no autorizado.
    const campaignToggle = screen.getByLabelText('Campañas') as HTMLInputElement;
    expect(campaignToggle.disabled).toBe(true);
    // Dashboard es esencial: no se puede ocultar.
    const dashboardToggle = screen.getByLabelText('Dashboard') as HTMLInputElement;
    expect(dashboardToggle.disabled).toBe(true);
    expect(dashboardToggle.checked).toBe(true);
  });

  it('ocultar un módulo envía PUT con la lista completa de hiddenModules', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByLabelText('Conversaciones')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Conversaciones'));
    await waitFor(() =>
      expect(apiMocks.updateNavigationPreferences).toHaveBeenCalledWith(['/conversations'])
    );
  });

  it('"Mostrar todos los permitidos" envía lista vacía', async () => {
    apiMocks.getNavigationPreferences.mockResolvedValue({
      preferences: { hiddenModules: ['/tasks', '/pipeline'] },
      modules: [],
    });
    renderSection();
    await waitFor(() => expect(screen.getByText('Mostrar todos los permitidos')).toBeTruthy());
    fireEvent.click(screen.getByText('Mostrar todos los permitidos'));
    await waitFor(() => expect(apiMocks.updateNavigationPreferences).toHaveBeenCalledWith([]));
  });

  it('"Restaurar predeterminada" llama al endpoint de reset', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByText('Restaurar predeterminada')).toBeTruthy());
    fireEvent.click(screen.getByText('Restaurar predeterminada'));
    await waitFor(() => expect(apiMocks.resetNavigationPreferences).toHaveBeenCalled());
  });
});
