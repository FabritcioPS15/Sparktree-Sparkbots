import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnnouncementPopup } from '../AnnouncementPopup';

const mockAuth = vi.hoisted(() => ({ organizationId: 'org1' as string | null }));
const mockNavigate = vi.hoisted(() => vi.fn());

const apiMocks = vi.hoisted(() => ({
  getCurrentAnnouncement: vi.fn(),
  markAnnouncementViewed: vi.fn(),
}));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock('../../services/domains/announcements', () => apiMocks);

const announcement = {
  id: 'ann-1',
  organizationId: 'org1',
  title: 'Mantenimiento',
  message: 'El sistema estará en mantenimiento el domingo',
  imageUrl: 'https://x/img.png',
  ctaLabel: 'Ver detalles',
  ctaUrl: 'https://x/info',
  showPopup: true,
  createdBy: 'admin-1',
  createdAt: '2025-01-01T00:00:00Z',
};

const renderPopup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AnnouncementPopup />
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.organizationId = 'org1';
  apiMocks.markAnnouncementViewed.mockResolvedValue({ success: true });
});

describe('AnnouncementPopup', () => {
  it('muestra el anuncio no visto con imagen y mensaje', async () => {
    apiMocks.getCurrentAnnouncement.mockResolvedValue({ announcement, viewed: false });
    renderPopup();
    await waitFor(() => expect(screen.getByText('Mantenimiento')).toBeTruthy());
    expect(screen.getByText(/mantenimiento el domingo/)).toBeTruthy();
    expect(screen.getByText('Ver detalles')).toBeTruthy();
  });

  it('no muestra nada si el anuncio ya fue visto', async () => {
    apiMocks.getCurrentAnnouncement.mockResolvedValue({ announcement, viewed: true });
    renderPopup();
    await waitFor(() => expect(apiMocks.getCurrentAnnouncement).toHaveBeenCalled());
    expect(screen.queryByText('Mantenimiento')).toBeNull();
  });

  it('al cerrar marca el anuncio como visto', async () => {
    apiMocks.getCurrentAnnouncement.mockResolvedValue({ announcement, viewed: false });
    renderPopup();
    await waitFor(() => expect(screen.getByText('Entendido')).toBeTruthy());
    fireEvent.click(screen.getByText('Entendido'));
    await waitFor(() => expect(apiMocks.markAnnouncementViewed).toHaveBeenCalledWith('ann-1'));
  });

  it('el CTA externo abre en nueva pestaña y cierra', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    apiMocks.getCurrentAnnouncement.mockResolvedValue({ announcement, viewed: false });
    renderPopup();
    await waitFor(() => expect(screen.getByText('Ver detalles')).toBeTruthy());
    fireEvent.click(screen.getByText('Ver detalles'));
    expect(openSpy).toHaveBeenCalledWith('https://x/info', '_blank', 'noopener,noreferrer');
    await waitFor(() => expect(apiMocks.markAnnouncementViewed).toHaveBeenCalledWith('ann-1'));
    openSpy.mockRestore();
  });
});
