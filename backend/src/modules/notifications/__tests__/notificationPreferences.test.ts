// H5 — Tests de preferencias de notificación y filtrado por mute en publish().
// Mocks del cliente Supabase (sin Postgres real).

const results: Array<{ data: any; error: any }> = [];
const insertPayloads: any[] = [];

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const next = () =>
        results.length ? results.shift()! : { data: null, error: { message: 'sin mock' } };
      const chain: any = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === 'insert') {
              return (payload: any) => {
                insertPayloads.push(payload);
                return chain;
              };
            }
            if (prop === 'single' || prop === 'maybeSingle') {
              return () => Promise.resolve(next());
            }
            if (prop === 'then') {
              return (resolve: any) => Promise.resolve(next()).then(resolve);
            }
            return () => chain;
          },
        }
      );
      return chain;
    }),
    rpc: jest.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));

jest.mock('../../billing/billing.service', () => ({
  billingService: { getOrganizationEntitlement: jest.fn() },
}));

import { notificationPreferencesService, validatePreferencesInput, DEFAULT_NOTIFICATION_PREFERENCES } from '../notificationPreferences.service';
import { notificationService } from '../notification.service';

const ORG = '11111111-1111-1111-1111-111111111111';
const U1 = '22222222-2222-2222-2222-222222222222';
const U2 = '33333333-3333-3333-3333-333333333333';

beforeEach(() => {
  results.length = 0;
  insertPayloads.length = 0;
});

describe('validatePreferencesInput', () => {
  it('acepta entrada válida y defaults', () => {
    expect(validatePreferencesInput({})).toBeNull();
    expect(validatePreferencesInput({
      mutedCategories: ['sla', 'tasks'],
      desktopEnabled: false,
      quietHours: { start: '22:00', end: '07:00' },
    })).toBeNull();
    expect(validatePreferencesInput({ quietHours: null })).toBeNull();
  });

  it('rechaza mutedCategories y quietHours mal formados', () => {
    expect(validatePreferencesInput({ mutedCategories: 'sla' as any })).toMatch(/mutedCategories/);
    expect(validatePreferencesInput({ mutedCategories: Array(51).fill('x') })).toMatch(/mutedCategories/);
    expect(validatePreferencesInput({ quietHours: { start: '25:00', end: '07:00' } })).toMatch(/quietHours/);
    expect(validatePreferencesInput({ quietHours: { start: '22:00' } as any })).toMatch(/quietHours/);
    expect(validatePreferencesInput({ desktopEnabled: 'yes' as any })).toMatch(/desktopEnabled/);
  });
});

describe('notificationPreferencesService.get', () => {
  it('devuelve defaults si la tabla no existe (pre-017)', async () => {
    results.push({ data: null, error: { code: 'PGRST205', message: 'Could not find the table' } });
    const prefs = await notificationPreferencesService.get(ORG, U1);
    expect(prefs).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it('mapea la fila persistida', async () => {
    results.push({
      data: {
        muted_categories: ['sla'],
        desktop_enabled: false,
        sound_enabled: true,
        quiet_hours: { start: '22:30', end: '06:15' },
      },
      error: null,
    });
    const prefs = await notificationPreferencesService.get(ORG, U1);
    expect(prefs.mutedCategories).toEqual(['sla']);
    expect(prefs.desktopEnabled).toBe(false);
    expect(prefs.quietHours).toEqual({ start: '22:30', end: '06:15' });
  });
});

describe('notificationPreferencesService.update', () => {
  it('hace merge parcial y devuelve null si la tabla no existe', async () => {
    // get() → defaults (tabla ausente); upsert → PGRST205
    results.push(
      { data: null, error: { code: 'PGRST205', message: 'missing' } },
      { data: null, error: { code: 'PGRST205', message: 'missing' } },
    );
    const res = await notificationPreferencesService.update(ORG, U1, { mutedCategories: ['sla'] });
    expect(res).toBeNull();
  });

  it('rechaza entrada inválida con statusCode 400', async () => {
    await expect(
      notificationPreferencesService.update(ORG, U1, { mutedCategories: 'x' as any })
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('notificationService.publish — filtro de mute (H5)', () => {
  const membersAndUsers = () => {
    results.push(
      { data: [{ user_id: U1, role: 'agent' }, { user_id: U2, role: 'agent' }], error: null },
      { data: [
        { id: U1, email: 'u1@t.com', role: 'agent' },
        { id: U2, email: 'u2@t.com', role: 'agent' },
      ], error: null },
    );
  };

  it('excluye al destinatario que silenció la categoría', async () => {
    membersAndUsers();
    results.push(
      { data: [{ user_id: U1, muted_categories: ['sla'] }], error: null }, // prefs
      { data: [{
        id: 'n1', organization_id: ORG, user_id: U2, type: 'sla',
        subject: 'SLA próximo a vencer', content: 'Quedan 5 minutos',
        metadata: { severity: 'warning', scope: 'user' }, created_at: '2024-06-10T10:00:00Z',
      }], error: null }, // insert select
    );

    const published = await notificationService.publish(ORG, U1, {
      category: 'sla',
      severity: 'warning',
      title: 'SLA próximo a vencer',
      message: 'Quedan 5 minutos',
    });

    expect(insertPayloads).toHaveLength(1);
    expect(insertPayloads[0]).toHaveLength(1);
    expect(insertPayloads[0][0].user_id).toBe(U2);
    expect(published).toHaveLength(1);
    expect(published[0].userId).toBe(U2);
  });

  it('entrega a todos si nadie silenció la categoría', async () => {
    membersAndUsers();
    results.push(
      { data: [{ user_id: U1, muted_categories: ['tasks'] }], error: null },
      { data: [], error: null },
    );

    await notificationService.publish(ORG, U1, {
      category: 'sla', severity: 'info', title: 't', message: 'm',
    });
    expect(insertPayloads[0]).toHaveLength(2);
  });

  it('no filtra si la tabla de preferencias no existe', async () => {
    membersAndUsers();
    results.push(
      { data: null, error: { code: 'PGRST205', message: 'missing' } },
      { data: [], error: null },
    );

    await notificationService.publish(ORG, U1, {
      category: 'sla', severity: 'info', title: 't', message: 'm',
    });
    expect(insertPayloads[0]).toHaveLength(2);
  });

  it('respeta dedupeKey antes de aplicar mute', async () => {
    membersAndUsers();
    results.push(
      { data: [{ user_id: U2 }], error: null }, // ya entregado a U2 por dedupeKey
      { data: [{ user_id: U1, muted_categories: ['assignment'] }], error: null },
      { data: [], error: null },
    );

    await notificationService.publish(ORG, U1, {
      category: 'assignment', severity: 'info', title: 't', message: 'm',
      dedupeKey: 'assignment:conv1:u2',
    });
    // U2 deduplicado, U1 muteado → nadie recibe
    expect(insertPayloads).toHaveLength(0);
  });
});
