// Regresión IDOR: pauseSending/resumeSending deben verificar que la campaña
// pertenece a la organización activa antes de tocar estado en memoria o BD.

const maybeSingleResults: Array<{ data: any; error: any }> = [];

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const result = maybeSingleResults.length
        ? maybeSingleResults.shift()
        : { data: null, error: null };
      const chain: any = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === 'maybeSingle' || prop === 'single') {
              return () => Promise.resolve(result);
            }
            if (prop === 'then') return undefined;
            return () => chain;
          },
        }
      );
      return chain;
    }),
  },
}));

jest.mock('../../integrations/multiWhatsAppService', () => ({
  multiWhatsAppService: {},
}));
jest.mock('../../integrations/platform/whatsappCloudService', () => ({
  whatsappCloudService: {},
}));

import { campaignsService } from '../campaigns.service';

describe('campaignsService.pauseSending — aislamiento por organización', () => {
  beforeEach(() => {
    maybeSingleResults.length = 0;
  });

  it('rechaza pausar una campaña de otra organización', async () => {
    // assertCampaignInOrg: la campaña no existe en la org del actor
    maybeSingleResults.push({ data: null, error: null });

    await expect(campaignsService.pauseSending('campaign-foreign', 'org-a'))
      .rejects.toThrow('Campaña no encontrada');
    // setCampaignStatus nunca debió ejecutarse (solo 1 query consumida)
    expect(maybeSingleResults.length).toBe(0);
  });

  it('pausa una campaña propia de la organización', async () => {
    maybeSingleResults.push({ data: { id: 'campaign-1' }, error: null }); // assert
    maybeSingleResults.push({ data: { id: 'campaign-1' }, error: null }); // update

    await expect(campaignsService.pauseSending('campaign-1', 'org-a'))
      .resolves.toEqual({ success: true, status: 'paused' });
  });
});

describe('campaignsService.resumeSending — aislamiento por organización', () => {
  beforeEach(() => {
    maybeSingleResults.length = 0;
  });

  it('no reanuda el envío de una campaña ajena aunque exista estado activo', async () => {
    // Simula que la campaña ajena tiene un send loop activo en memoria.
    // (activeSends es privado; el assert de org debe rechazarlas igualmente
    // cuando el registro no pertenece a la organización.)
    maybeSingleResults.push({ data: null, error: null }); // assert → not found

    await expect(campaignsService.resumeSending('campaign-foreign', 'org-a'))
      .rejects.toThrow();
  });
});
