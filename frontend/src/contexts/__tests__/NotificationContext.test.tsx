import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { NotificationProvider, useNotifications } from '../NotificationContext';

const mockNotify = vi.hoisted(() => vi.fn());

vi.mock('../AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', organization_id: 'org1', full_name: 'Test' },
    organizationId: 'org1',
  }),
}));
vi.mock('reapop', () => ({
  useNotifications: () => ({ notify: mockNotify }),
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));
vi.mock('../../services/api', () => ({
  clearNotifications: vi.fn().mockResolvedValue({}),
  deleteNotification: vi.fn().mockResolvedValue({}),
  getConversations: vi.fn().mockResolvedValue([]),
  getLeads: vi.fn().mockResolvedValue([]),
  getNotificationPreferences: vi.fn().mockResolvedValue({
    preferences: { mutedCategories: [], desktopEnabled: false, soundEnabled: false, quietHours: null },
    categories: [],
  }),
  getNotifications: vi.fn().mockResolvedValue([]),
  markAllNotificationsRead: vi.fn().mockResolvedValue({}),
  setNotificationRead: vi.fn().mockResolvedValue({}),
}));

let addNotificationFn: any = null;
const Harness = () => {
  const { addNotification } = useNotifications();
  addNotificationFn = addNotification;
  return <div>provider</div>;
};

const renderProvider = () =>
  render(
    <NotificationProvider>
      <Harness />
    </NotificationProvider>
  );

describe('NotificationContext — dedupe de toasts (H4.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addNotificationFn = null;
  });

  it('dos notificaciones idénticas en ventana corta generan un solo toast', () => {
    renderProvider();
    const payload = { type: 'success' as const, title: 'Guardado', message: 'Listo' };
    act(() => {
      addNotificationFn(payload);
      addNotificationFn(payload);
      addNotificationFn(payload);
    });
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  it('firmas distintas sí generan toasts separados', () => {
    renderProvider();
    act(() => {
      addNotificationFn({ type: 'success', title: 'A', message: 'uno' });
      addNotificationFn({ type: 'error', title: 'A', message: 'uno' });
      addNotificationFn({ type: 'success', title: 'A', message: 'dos' });
    });
    expect(mockNotify).toHaveBeenCalledTimes(3);
  });

  it('dedupeKey evita duplicar la notificación de campana completa', () => {
    renderProvider();
    act(() => {
      addNotificationFn({ type: 'info', title: 'Mención', message: 'Te mencionaron', dedupeKey: 'k1' });
      addNotificationFn({ type: 'info', title: 'Mención', message: 'Te mencionaron', dedupeKey: 'k1' });
    });
    // Segunda llamada retorna antes de notify(): ni campana ni toast.
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  it('pasada la ventana de dedupe, el mismo mensaje vuelve a notificar', () => {
    vi.useFakeTimers();
    try {
      renderProvider();
      const payload = { type: 'info' as const, title: 'Info', message: 'Ping' };
      act(() => { addNotificationFn(payload); });
      act(() => { vi.advanceTimersByTime(4100); });
      act(() => { addNotificationFn(payload); });
      expect(mockNotify).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
