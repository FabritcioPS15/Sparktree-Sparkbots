import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { MyDay } from '../MyDay';

const mockAuth = vi.hoisted(() => ({
  user: { id: 'u1', email: 'u@test.com', role: 'agent', full_name: 'Ana Prueba', organization_id: 'org1' } as any,
  organizationId: 'org1' as string | null,
}));
const mockPerms = vi.hoisted(() => ({ list: [] as string[] }));

const apiMocks = vi.hoisted(() => ({
  getMyWorkQueue: vi.fn(),
  completeTask: vi.fn(),
}));

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('../../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ addNotification: vi.fn() }),
}));

vi.mock('../../../../hooks/usePermissions', () => ({
  usePermissions: () => ({
    can: (p: string) => mockPerms.list.includes(p),
    canAny: (ps: string[]) => ps.some(p => mockPerms.list.includes(p)),
    canAll: (ps: string[]) => ps.every(p => mockPerms.list.includes(p)),
  }),
}));

vi.mock('../../../../services/api', () => apiMocks);

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MyDay />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const emptyQueue = {
  generatedAt: new Date().toISOString(),
  summary: {
    openConversations: 0, slaActive: 0, slaWarning: 0, slaBreached: 0, slaPaused: 0,
    tasksPending: 0, tasksInProgress: 0, tasksOverdue: 0, tasksDueToday: 0, unassignedOpen: 0,
  },
  slaAttention: [],
  conversations: [],
  tasks: [],
  unassigned: [],
  sections: { tasks: true, unassigned: true },
};

beforeEach(() => {
  vi.clearAllMocks();
  mockPerms.list = ['conversations.read', 'tasks.read'];
});

describe('MyDay — H4 cola de trabajo', () => {
  it('muestra saludo, KPIs y estados vacíos', async () => {
    apiMocks.getMyWorkQueue.mockResolvedValue(emptyQueue);
    renderPage();
    await waitFor(() => expect(screen.getByText(/Hola, Ana/)).toBeTruthy());
    expect(screen.getByText('Conversaciones')).toBeTruthy();
    expect(screen.getByText('SLA incumplidos')).toBeTruthy();
    expect(screen.getByText('Mis tareas')).toBeTruthy();
    expect(screen.getByText('Todo bajo control')).toBeTruthy();
    expect(screen.getByText('Sin conversaciones')).toBeTruthy();
  });

  it('renderiza conversaciones, SLA y tareas con sus datos', async () => {
    apiMocks.getMyWorkQueue.mockResolvedValue({
      ...emptyQueue,
      summary: { ...emptyQueue.summary, openConversations: 2, slaBreached: 1, tasksOverdue: 1 },
      slaAttention: [{
        id: 'c1', contactName: 'Cliente SLA', phone: '+51', platform: 'whatsapp',
        priority: 'urgent', department: null, lastMessageAt: '2024-06-10T10:00:00Z',
        slaStatus: 'breached', slaRemainingSeconds: -30, slaPaused: false,
        policyName: 'Default',
        firstResponse: { targetSeconds: 300, elapsedSeconds: 400, remainingSeconds: -30, breached: true, done: false },
        resolution: null, pauseReason: null,
      }],
      conversations: [{
        id: 'c2', contactName: 'Cliente Normal', phone: '+51', platform: 'instagram',
        priority: 'normal', department: null, lastMessageAt: '2024-06-10T11:00:00Z',
        slaStatus: null, slaRemainingSeconds: null, slaPaused: false,
      }],
      tasks: [{
        id: 't1', title: 'Llamar al cliente', status: 'pending', priority: 'high',
        dueAt: '2020-01-01T00:00:00Z', overdue: true, dueToday: false,
        conversationId: 'c2', contactId: null,
      }],
    });
    renderPage();
    await waitFor(() => expect(screen.getByText('Cliente SLA')).toBeTruthy());
    expect(screen.getByText('Cliente Normal')).toBeTruthy();
    expect(screen.getByText('Llamar al cliente')).toBeTruthy();
    expect(screen.getByText('Vencida')).toBeTruthy();
    expect(screen.getByText('Incumplido')).toBeTruthy();
  });

  it('muestra preview del último mensaje, badge de no leídos y "Por responder"', async () => {
    apiMocks.getMyWorkQueue.mockResolvedValue({
      ...emptyQueue,
      summary: { ...emptyQueue.summary, needsReply: 1, unreadMessages: 3 },
      conversations: [{
        id: 'c9', contactName: 'Cliente Chat', phone: '+51', platform: 'whatsapp',
        priority: 'normal', department: null, lastMessageAt: '2024-06-10T11:00:00Z',
        slaStatus: null, slaRemainingSeconds: null, slaPaused: false,
        lastMessage: '¿Tienen stock?', lastMessageDirection: 'inbound',
        unreadCount: 3, needsReply: true,
      }],
    });
    renderPage();
    await waitFor(() => expect(screen.getByText('Cliente Chat')).toBeTruthy());
    expect(screen.getByText('¿Tienen stock?')).toBeTruthy();
    expect(screen.getByText('Responder')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('Por responder')).toBeTruthy();
  });

  it('permite completar una tarea desde la cola', async () => {
    mockPerms.list = ['conversations.read', 'tasks.read', 'tasks.manage'];
    apiMocks.getMyWorkQueue.mockResolvedValue({
      ...emptyQueue,
      tasks: [{
        id: 't9', title: 'Enviar cotización', status: 'pending', priority: 'normal',
        dueAt: null, overdue: false, dueToday: false,
        conversationId: null, contactId: null,
      }],
    });
    apiMocks.completeTask.mockResolvedValue({ id: 't9', status: 'completed' });
    renderPage();
    await waitFor(() => expect(screen.getByText('Enviar cotización')).toBeTruthy());
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click(screen.getByTitle('Marcar como completada'));
    await waitFor(() => expect(apiMocks.completeTask).toHaveBeenCalledWith('t9'));
  });

  it('oculta la sección de tareas sin permiso tasks.read', async () => {
    mockPerms.list = ['conversations.read'];
    apiMocks.getMyWorkQueue.mockResolvedValue({ ...emptyQueue, sections: { tasks: false, unassigned: false } });
    renderPage();
    await waitFor(() => expect(screen.getByText('Mis conversaciones')).toBeTruthy());
    expect(screen.queryByText('Mis tareas')).not.toBeTruthy();
  });

  it('muestra error state cuando falla la consulta', async () => {
    apiMocks.getMyWorkQueue.mockRejectedValue({ response: { data: { error: 'fallo backend' } } });
    renderPage();
    await waitFor(() => expect(screen.getByText('fallo backend')).toBeTruthy(), { timeout: 4000 });
    expect(screen.getByText('Reintentar')).toBeTruthy();
  });
});
