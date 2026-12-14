// Tests del fan-out de "Enviar notificación" del superadmin (H-admin).
// Verifica que updateOrganizationNotification publique in-app a los usuarios
// de la organización y no rompa si la entrega falla.

const orgUpdateResult = { data: { id: 'org-1', name: 'Empresa X' }, error: null };

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const chain: any = {};
      chain.update = () => chain;
      chain.insert = () => chain;
      chain.eq = () => chain;
      chain.select = () => chain;
      chain.single = () => Promise.resolve(orgUpdateResult);
      chain.maybeSingle = () => Promise.resolve(orgUpdateResult);
      return chain;
    }),
  },
}));

const mockPublish = jest.fn().mockResolvedValue([]);
jest.mock('../../notifications/notification.service', () => ({
  notificationService: { publish: (...args: any[]) => mockPublish(...args) },
}));

jest.mock('bcryptjs', () => ({ hash: jest.fn().mockResolvedValue('hashed') }));

import { adminService } from '../adminService';

beforeEach(() => mockPublish.mockClear());

describe('adminService.updateOrganizationNotification', () => {
  it('publica la notificación a toda la organización cuando hay mensaje', async () => {
    await adminService.updateOrganizationNotification('org-1', 'Su plan vence pronto', true, 'admin-1');
    expect(mockPublish).toHaveBeenCalledWith('org-1', 'admin-1', expect.objectContaining({
      category: 'system',
      message: 'Su plan vence pronto',
      scope: 'organization',
    }));
  });

  it('no publica cuando el mensaje está vacío (solo limpia el aviso)', async () => {
    await adminService.updateOrganizationNotification('org-1', '   ', false, 'admin-1');
    expect(mockPublish).not.toHaveBeenCalled();
  });

  it('no lanza si la entrega de la notificación falla', async () => {
    mockPublish.mockRejectedValueOnce(new Error('notifications down'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(adminService.updateOrganizationNotification('org-1', 'hola', false, 'admin-1')).resolves.toBeTruthy();
    spy.mockRestore();
  });

  it('usa el título del anuncio enriquecido en la notificación in-app', async () => {
    await adminService.updateOrganizationNotification('org-1', 'Mensaje rico', true, 'admin-1', {
      title: 'Mantenimiento', imageUrl: 'https://x/img.png', ctaLabel: 'Ver', ctaUrl: 'https://x',
    });
    expect(mockPublish).toHaveBeenCalledWith('org-1', 'admin-1', expect.objectContaining({
      title: 'Mantenimiento',
      message: 'Mensaje rico',
    }));
  });
});
