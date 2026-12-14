import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationPreferencesPanel } from '../NotificationPreferencesPanel';

const mockAuth = vi.hoisted(() => ({ organizationId: 'org1' as string | null }));
const mockRefreshPrefs = vi.hoisted(() => vi.fn());

const apiMocks = vi.hoisted(() => ({
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}));

vi.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('../../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ refreshNotificationPreferences: mockRefreshPrefs }),
}));
vi.mock('../../../../services/api', () => apiMocks);

const renderPanel = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NotificationPreferencesPanel />
    </QueryClientProvider>
  );
};

const prefsResponse = {
  preferences: { mutedCategories: [], desktopEnabled: true, soundEnabled: true, quietHours: null },
  categories: [
    { id: 'general', label: 'General' },
    { id: 'sla', label: 'SLA' },
    { id: 'tasks', label: 'Tareas' },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.getNotificationPreferences.mockResolvedValue(prefsResponse);
  apiMocks.updateNotificationPreferences.mockResolvedValue({ preferences: prefsResponse.preferences });
});

describe('NotificationPreferencesPanel — H5', () => {
  it('renderiza canales, horario silencioso y categorías', async () => {
    renderPanel();
    await waitFor(() => expect(screen.getByText('Notificaciones de escritorio')).toBeTruthy());
    expect(screen.getByText('Horario silencioso')).toBeTruthy();
    expect(screen.getByText('SLA')).toBeTruthy();
    expect(screen.getByText('Tareas')).toBeTruthy();
  });

  it('silencia una categoría y llama al endpoint de preferencias', async () => {
    renderPanel();
    await waitFor(() => expect(screen.getByText('SLA')).toBeTruthy());
    fireEvent.click(screen.getByText('SLA'));
    await waitFor(() => expect(apiMocks.updateNotificationPreferences).toHaveBeenCalledWith(
      expect.objectContaining({ mutedCategories: ['sla'] })
    ));
  });

  it('muestra estado vacío si no hay categorías', async () => {
    apiMocks.getNotificationPreferences.mockResolvedValue({ preferences: prefsResponse.preferences, categories: [] });
    renderPanel();
    await waitFor(() => expect(screen.getByText('Sin categorías')).toBeTruthy());
  });
});
