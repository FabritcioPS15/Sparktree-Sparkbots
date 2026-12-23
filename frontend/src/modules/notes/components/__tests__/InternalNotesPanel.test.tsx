import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InternalNotesPanel } from '../InternalNotesPanel';
import type { InternalNote } from '../../../../services/domains/internalNotes';

const mockAuth = vi.hoisted(() => ({
  user: { id: 'u1', email: 'yo@x.com', role: 'agent', organization_id: 'org1', name: 'Yo' } as any,
  organizationId: 'org1' as string | null,
}));
const mockNotify = vi.hoisted(() => vi.fn());

const apiMocks = vi.hoisted(() => ({
  getEntityNotes: vi.fn(),
  createEntityNote: vi.fn(),
  updateEntityNote: vi.fn(),
  deleteEntityNote: vi.fn(),
  getMentionableMembers: vi.fn(),
}));

vi.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('../../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ addNotification: mockNotify }),
}));
vi.mock('../../../../services/domains/internalNotes', () => apiMocks);

const note = (over: Partial<InternalNote> = {}): InternalNote => ({
  id: 'n1',
  organization_id: 'org1',
  conversation_id: null,
  parent_id: null,
  entity_type: 'task',
  entity_id: 'task1',
  user_id: 'u2',
  note: 'Nota de ejemplo',
  is_visible_to_all: true,
  created_at: '2026-01-01T10:00:00Z',
  updated_at: '2026-01-01T10:00:00Z',
  deleted_at: null,
  author: { id: 'u2', name: 'Compañero' },
  mentions: [],
  viewers: [],
  replies: [],
  ...over,
});

const renderPanel = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <InternalNotesPanel entityType="task" entityId="task1" />
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.getMentionableMembers.mockResolvedValue([
    { id: 'u1', name: 'Yo', email: 'yo@x.com' },
    { id: 'u2', name: 'Compañero', email: 'c@x.com' },
  ]);
});

describe('InternalNotesPanel', () => {
  it('muestra estado vacío cuando no hay notas', async () => {
    apiMocks.getEntityNotes.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => expect(screen.getByText(/Aún no hay notas internas/i)).toBeTruthy());
  });

  it('lista notas con autor y visibilidad', async () => {
    apiMocks.getEntityNotes.mockResolvedValue([note()]);
    renderPanel();
    await waitFor(() => expect(screen.getByText('Nota de ejemplo')).toBeTruthy());
    expect(screen.getByText('Compañero')).toBeTruthy();
    expect(screen.getByText(/Todo el equipo/i)).toBeTruthy();
  });

  it('crea una nota y envía entityType/entityId', async () => {
    apiMocks.getEntityNotes.mockResolvedValue([]);
    apiMocks.createEntityNote.mockResolvedValue(note({ user_id: 'u1' }));
    renderPanel();
    await waitFor(() => expect(screen.getByPlaceholderText(/Usa @ para mencionar/i)).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText(/Usa @ para mencionar/i), { target: { value: 'Nueva nota' } });
    fireEvent.click(screen.getByRole('button', { name: /Publicar nota/i }));
    await waitFor(() =>
      expect(apiMocks.createEntityNote).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: 'task', entityId: 'task1', note: 'Nueva nota' })
      )
    );
  });

  it('muestra respuestas anidadas', async () => {
    apiMocks.getEntityNotes.mockResolvedValue([
      note({ replies: [note({ id: 'r1', parent_id: 'n1', note: 'Respuesta uno', user_id: 'u1', author: { id: 'u1', name: 'Yo' } })] }),
    ]);
    renderPanel();
    await waitFor(() => expect(screen.getByText('Respuesta uno')).toBeTruthy());
    expect(screen.getByText(/Responder \(1\)/i)).toBeTruthy();
  });
});
