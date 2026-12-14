// Tests del servicio de anuncios enriquecidos (migración 021).

const announcementRow = {
  id: 'ann-1',
  organization_id: 'org-1',
  title: 'Mantenimiento',
  message: 'El sistema estará en mantenimiento',
  image_url: 'https://x/img.png',
  cta_label: 'Ver detalles',
  cta_url: 'https://x',
  show_popup: true,
  created_by: 'admin-1',
  created_at: '2025-01-01T00:00:00Z',
};

const fromMock = jest.fn();
jest.mock('../../../core/config/supabase', () => ({
  supabase: { from: (...args: any[]) => fromMock(...args) },
}));

import { announcementsService } from '../announcements.service';

function chain(result: any) {
  const c: any = {};
  c.select = () => c;
  c.eq = () => c;
  c.order = () => c;
  c.limit = () => c;
  c.maybeSingle = () => Promise.resolve(result);
  c.upsert = () => Promise.resolve(result);
  return c;
}

beforeEach(() => fromMock.mockReset());

describe('announcementsService.getCurrent', () => {
  it('devuelve null si la tabla no existe (pre-021)', async () => {
    fromMock.mockReturnValue(chain({ data: null, error: { code: '42P01' } }));
    await expect(announcementsService.getCurrent('org-1', 'user-1')).resolves.toBeNull();
  });

  it('devuelve el anuncio con viewed=false si el usuario no lo vio', async () => {
    fromMock
      .mockReturnValueOnce(chain({ data: announcementRow, error: null }))
      .mockReturnValueOnce(chain({ data: null, error: null }));
    const res = await announcementsService.getCurrent('org-1', 'user-1');
    expect(res?.announcement.id).toBe('ann-1');
    expect(res?.announcement.imageUrl).toBe('https://x/img.png');
    expect(res?.viewed).toBe(false);
  });

  it('marca viewed=true si ya existe el registro de vista', async () => {
    fromMock
      .mockReturnValueOnce(chain({ data: announcementRow, error: null }))
      .mockReturnValueOnce(chain({ data: { announcement_id: 'ann-1' }, error: null }));
    const res = await announcementsService.getCurrent('org-1', 'user-1');
    expect(res?.viewed).toBe(true);
  });
});

describe('announcementsService.markViewed', () => {
  it('devuelve false si el anuncio no pertenece a la org', async () => {
    fromMock.mockReturnValue(chain({ data: null, error: null }));
    await expect(announcementsService.markViewed('org-1', 'ann-x', 'user-1')).resolves.toBe(false);
  });

  it('registra la vista de forma idempotente', async () => {
    fromMock
      .mockReturnValueOnce(chain({ data: { id: 'ann-1' }, error: null }))
      .mockReturnValueOnce(chain({ data: null, error: null }));
    await expect(announcementsService.markViewed('org-1', 'ann-1', 'user-1')).resolves.toBe(true);
    expect(fromMock).toHaveBeenNthCalledWith(2, 'org_announcement_views');
  });
});
