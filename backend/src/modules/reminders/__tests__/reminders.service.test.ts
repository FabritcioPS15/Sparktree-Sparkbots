// Regresión IDOR: pauseSending/resumeSending/cancelReminder deben verificar
// que el recordatorio pertenece a la organización activa antes de tocar
// estado en memoria (activeSends) o BD.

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

import { remindersService } from '../reminders.service';

describe('remindersService — aislamiento por organización', () => {
  beforeEach(() => {
    maybeSingleResults.length = 0;
  });

  it('pauseSending rechaza un recordatorio de otra organización', async () => {
    maybeSingleResults.push({ data: null, error: null }); // assert → not found

    await expect(remindersService.pauseSending('reminder-foreign', 'org-a'))
      .rejects.toThrow('Recordatorio no encontrado');
    expect(maybeSingleResults.length).toBe(0); // no llegó al update
  });

  it('pauseSending pausa un recordatorio propio', async () => {
    maybeSingleResults.push({ data: { id: 'r1' }, error: null }); // assert
    maybeSingleResults.push({ data: { id: 'r1' }, error: null }); // update

    await expect(remindersService.pauseSending('r1', 'org-a'))
      .resolves.toEqual({ success: true, status: 'paused' });
  });

  it('cancelReminder rechaza un recordatorio de otra organización', async () => {
    maybeSingleResults.push({ data: null, error: null }); // assert → not found

    await expect(remindersService.cancelReminder('reminder-foreign', 'org-a'))
      .rejects.toThrow('Recordatorio no encontrado');
  });
});
