import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AssignmentRules } from '../AssignmentRules';

const mockAuth = vi.hoisted(() => ({
  user: { id: 'u1', email: 'u@test.com', role: 'staff', organization_id: 'org1' } as any,
  organizationId: 'org1' as string | null,
}));
const mockPerms = vi.hoisted(() => ({ list: [] as string[] }));
const mockNotify = vi.hoisted(() => vi.fn());

const apiMocks = vi.hoisted(() => ({
  getAssignmentAgents: vi.fn(),
  getAssignmentRules: vi.fn(),
  createAssignmentRule: vi.fn(),
  updateAssignmentRule: vi.fn(),
  deleteAssignmentRule: vi.fn(),
  duplicateAssignmentRule: vi.fn(),
  reorderAssignmentRules: vi.fn(),
  simulateAssignment: vi.fn(),
  rebalanceAssignments: vi.fn(),
  getAssignmentHistory: vi.fn(),
  setAgentAvailability: vi.fn(),
  setAgentOnlineStatus: vi.fn(),
  setAgentStatus: vi.fn(),
  getTeamUsers: vi.fn(),
  getDepartments: vi.fn(),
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

vi.mock('../../../../contexts/CustomizationContext', () => ({
  useCustomization: () => ({ statusColors: {} }),
  LOCKED_STATUS_VARIANTS: {},
}));

vi.mock('../../../../services/api', () => apiMocks);

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AssignmentRules />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const ALL_PERMS = ['conversations.read', 'conversations.respond', 'conversations.assign', 'conversations.transfer'];

describe('AssignmentRules — H2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPerms.list = [...ALL_PERMS];
    apiMocks.getAssignmentAgents.mockResolvedValue([]);
    apiMocks.getAssignmentRules.mockResolvedValue([]);
    apiMocks.getDepartments.mockResolvedValue([]);
    apiMocks.getTeamUsers.mockResolvedValue([]);
    apiMocks.getAssignmentHistory.mockResolvedValue({ transfers: [], total: 0 });
  });

  it('muestra estado vacío de reglas para usuario con permiso', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/Sin reglas/i)).toBeTruthy());
    expect(screen.getByText(/Nueva regla/i)).toBeTruthy();
  });

  it('lista reglas existentes con su estrategia', async () => {
    apiMocks.getAssignmentRules.mockResolvedValue([
      { id: 'r1', name: 'Soporte RR', rule_type: 'round_robin', priority: 10, is_active: true, conditions: {}, channel: null, department_id: null, agent_ids: null, fallback_strategy: null },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Soporte RR')).toBeTruthy());
    expect(screen.getByText('Round Robin')).toBeTruthy();
  });

  it('oculta gestión de reglas sin conversations.assign', async () => {
    mockPerms.list = ['conversations.read'];
    renderPage();
    await waitFor(() => expect(screen.getByText(/Sin permisos/i)).toBeTruthy());
    expect(screen.queryByText(/Nueva regla/i)).toBeNull();
  });

  it('pestaña Agentes muestra tabla de carga', async () => {
    apiMocks.getAssignmentAgents.mockResolvedValue([
      { user_id: 'u9', active_conversations: 3, is_online: true, is_available: true, last_assigned_at: null, users: { name: 'Ana', email: 'a@t.com' } },
    ]);
    apiMocks.getTeamUsers.mockResolvedValue([]);
    renderPage();
    await waitFor(() => screen.getByText('Agentes'));
    fireEvent.click(screen.getByText('Agentes'));
    await waitFor(() => expect(screen.getByText('Ana')).toBeTruthy());
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('pestaña Simulador renderiza formulario y ejecuta simulación', async () => {
    apiMocks.simulateAssignment.mockResolvedValue({
      matchedRule: { id: 'r1', name: 'Soporte RR', strategy: 'load_balance' },
      selectedAgentId: 'u9', eligibleAgents: [{ userId: 'u9' }], discardedAgents: [],
      ruleEvaluations: [], simulateOnly: true,
    });
    renderPage();
    await waitFor(() => screen.getByText('Simulador'));
    fireEvent.click(screen.getByText('Simulador'));
    await waitFor(() => expect(screen.getByText(/Simular asignación/i)).toBeTruthy());
    fireEvent.click(screen.getByText('Simular'));
    await waitFor(() => expect(apiMocks.simulateAssignment).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Soporte RR (Balanceo)')).toBeTruthy());
  });

  it('pestaña Historial muestra transfers', async () => {
    apiMocks.getAssignmentHistory.mockResolvedValue({
      transfers: [{ id: 't1', conversation_id: 'conv1234567890', from_user_id: 'u1', to_user_id: 'u9', reason: 'rebalance', trigger_type: 'rebalance', transferred_at: '2024-01-01T00:00:00Z' }],
      total: 1,
    });
    renderPage();
    await waitFor(() => screen.getByText('Historial'));
    fireEvent.click(screen.getByText('Historial'));
    await waitFor(() => expect(screen.getAllByText('rebalance').length).toBeGreaterThan(0));
  });
});
