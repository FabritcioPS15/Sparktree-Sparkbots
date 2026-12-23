import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Tasks } from '../Tasks';

const mockAuth = vi.hoisted(() => ({
  user: { id: 'u1', email: 'u@test.com', role: 'staff', organization_id: 'org1' } as any,
  organizationId: 'org1' as string | null,
}));
const mockPerms = vi.hoisted(() => ({ list: [] as string[] }));
const mockNotify = vi.hoisted(() => vi.fn());

const apiMocks = vi.hoisted(() => ({
  getTasks: vi.fn(),
  getMyTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  assignTask: vi.fn(),
  completeTask: vi.fn(),
  reopenTask: vi.fn(),
  cancelTask: vi.fn(),
  deleteTask: vi.fn(),
  getActivities: vi.fn(),
  createActivity: vi.fn(),
  getTeamUsers: vi.fn(),
  getCrmClients: vi.fn(),
  getCrmDeals: vi.fn(),
  getContacts: vi.fn(),
  getConversations: vi.fn(),
}));

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('../../../../hooks/usePermissions', () => ({
  usePermissions: () => ({
    can: (p: string) => mockPerms.list.includes(p),
    canAny: (ps: string[]) => ps.some(p => mockPerms.list.includes(p)),
    canAll: (ps: string[]) => ps.every(p => mockPerms.list.includes(p)),
  }),
}));

vi.mock('../../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ addNotification: mockNotify }),
}));

vi.mock('../../../../services/domains/tasks', () => apiMocks);
vi.mock('../../../../services/domains/users', () => ({ getTeamUsers: apiMocks.getTeamUsers }));
vi.mock('../../../../services/domains/crm', () => ({
  getCrmClients: apiMocks.getCrmClients,
  getCrmDeals: apiMocks.getCrmDeals,
}));
vi.mock('../../../../services/domains/conversations', () => ({
  getContacts: apiMocks.getContacts,
  getConversations: apiMocks.getConversations,
}));
vi.mock('../../components/EntityActivityTimeline', () => ({
  EntityActivityTimeline: () => <div>ACTIVITY_TIMELINE</div>,
}));

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Tasks />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const sampleTask = {
  id: 't1',
  title: 'Llamar al cliente',
  type: 'call',
  priority: 'high',
  status: 'pending',
  assigned_to: 'u1',
  due_at: '2030-01-01T10:00:00Z',
  contact_id: null, client_id: null, conversation_id: null, deal_id: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockPerms.list = ['tasks.read', 'tasks.manage', 'tasks.assign'];
  mockAuth.organizationId = 'org1';
  apiMocks.getTasks.mockResolvedValue({ tasks: [sampleTask], total: 1, page: 1, limit: 20 });
  apiMocks.getMyTasks.mockResolvedValue({ tasks: [], total: 0, page: 1, limit: 20 });
  apiMocks.getTeamUsers.mockResolvedValue([{ id: 'u1', name: 'User Uno', email: 'u@test.com' }]);
  apiMocks.getCrmClients.mockResolvedValue([]);
  apiMocks.getCrmDeals.mockResolvedValue([]);
  apiMocks.getContacts.mockResolvedValue([]);
  apiMocks.getConversations.mockResolvedValue({ conversations: [] });
});

describe('Tasks page', () => {
  it('renderiza la lista de tareas', async () => {
    renderPage();
    expect(await screen.findByText('Llamar al cliente')).toBeTruthy();
    expect(apiMocks.getTasks).toHaveBeenCalled();
  });

  it('muestra estado vacío sin tareas', async () => {
    apiMocks.getTasks.mockResolvedValue({ tasks: [], total: 0, page: 1, limit: 20 });
    renderPage();
    expect(await screen.findByText('No hay tareas')).toBeTruthy();
  });

  it('muestra error state cuando falla la consulta', async () => {
    apiMocks.getTasks.mockRejectedValue(new Error('network'));
    renderPage();
    expect(await screen.findByText(/No se pudieron cargar las tareas/)).toBeTruthy();
  });

  it('la vista Kanban muestra las 4 columnas de estado', async () => {
    renderPage();
    await screen.findByText('Llamar al cliente');
    fireEvent.click(screen.getByText('Kanban'));
    expect(screen.getByText('Pendiente')).toBeTruthy();
    expect(screen.getByText('En progreso')).toBeTruthy();
    expect(screen.getByText('Completada')).toBeTruthy();
    expect(screen.getByText('Cancelada')).toBeTruthy();
  });

  it('el alcance "Vencidas" envía overdue=true al backend', async () => {
    renderPage();
    await screen.findByText('Llamar al cliente');
    fireEvent.click(screen.getByText('Vencidas'));
    await waitFor(() =>
      expect(apiMocks.getTasks).toHaveBeenCalledWith(expect.objectContaining({ overdue: true }))
    );
  });

  it('valida el formulario: título vacío no llama a createTask', async () => {
    renderPage();
    await screen.findByText('Llamar al cliente');
    fireEvent.click(screen.getByText('Nueva tarea'));
    // jsdom no asocia botones submit vía atributo `form` fuera del <form>:
    // se envía el submit directamente sobre el formulario del editor.
    fireEvent.submit(document.getElementById('task-editor')!);
    await waitFor(() =>
      expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
    );
    expect(apiMocks.createTask).not.toHaveBeenCalled();
  });

  it('oculta "Nueva tarea" sin permiso tasks.manage', async () => {
    mockPerms.list = ['tasks.read'];
    renderPage();
    await screen.findByText('Llamar al cliente');
    expect(screen.queryByText('Nueva tarea')).toBeNull();
  });
});
