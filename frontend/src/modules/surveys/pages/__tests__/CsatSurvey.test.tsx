import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CsatSurvey } from '../CsatSurvey';

const apiMocks = vi.hoisted(() => ({
  getPublicSurvey: vi.fn(),
  submitPublicSurvey: vi.fn(),
}));

vi.mock('../../../../services/api', () => apiMocks);

const renderPage = (token = 'tok-1') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/survey/${token}`]}>
        <Routes>
          <Route path="/survey/:token" element={<CsatSurvey />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CsatSurvey — página pública H6', () => {
  it('muestra formulario de calificación cuando la encuesta está pendiente', async () => {
    apiMocks.getPublicSurvey.mockResolvedValue({ status: 'pending', organizationName: 'Acme' });
    renderPage();
    await waitFor(() => expect(screen.getByText(/Acme/)).toBeTruthy());
    expect(screen.getByText('Enviar calificación')).toBeTruthy();
  });

  it('muestra estado responded si ya fue evaluada', async () => {
    apiMocks.getPublicSurvey.mockResolvedValue({ status: 'responded', rating: 5 });
    renderPage();
    await waitFor(() => expect(screen.getByText(/Gracias por tu calificación/)).toBeTruthy());
  });

  it('muestra estado expired si la encuesta venció', async () => {
    apiMocks.getPublicSurvey.mockResolvedValue({ status: 'expired' });
    renderPage();
    await waitFor(() => expect(screen.getByText(/ha expirado/)).toBeTruthy());
  });

  it('muestra error amigable si el token es inválido', async () => {
    apiMocks.getPublicSurvey.mockResolvedValue({ status: 'invalid' });
    renderPage();
    await waitFor(() => expect(screen.getByText(/no es válido/)).toBeTruthy());
  });

  it('muestra error de carga cuando la query falla', async () => {
    apiMocks.getPublicSurvey.mockRejectedValue(new Error('network'));
    renderPage();
    await waitFor(() => expect(screen.getByText(/No pudimos cargar la encuesta/)).toBeTruthy());
  });
});
