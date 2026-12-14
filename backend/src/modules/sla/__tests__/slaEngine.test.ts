// H3 — Tests del motor SLA: creación de ciclo, idempotencia y pausas.
// Cobertura con mocks del cliente Supabase (sin Postgres real).

const results: Array<{ data: any; error: any }> = [];

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const next = () =>
        results.length ? results.shift()! : { data: null, error: { message: 'sin mock' } };
      const chain: any = new Proxy(
        {},
        {
          get: (_t, prop) => {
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

jest.mock('../../notifications/notification.service', () => ({
  notificationService: { publish: jest.fn().mockResolvedValue([]) },
}));

import {
  ensureCycle, refreshConversationSla, pauseConversation, resumeConversation,
} from '../slaEngine.service';

const ORG = '11111111-1111-1111-1111-111111111111';
const CONV = '44444444-4444-4444-4444-444444444444';

const conv = (over: any = {}) => ({
  id: CONV,
  organization_id: ORG,
  status: 'open',
  priority: 'normal',
  platform_type: 'whatsapp',
  department_id: null,
  assigned_to: null,
  created_at: '2024-06-10T10:00:00Z',
  ...over,
});

const slaRow = (over: any = {}) => ({
  id: 'sla-1',
  organization_id: ORG,
  conversation_id: CONV,
  policy_id: 'pol-1',
  cycle: 1,
  status: 'active',
  cycle_started_at: '2024-06-10T10:00:00Z',
  first_response_at: null,
  paused_seconds: 0,
  ...over,
});

describe('slaEngine — ensureCycle', () => {
  beforeEach(() => results.splice(0));

  it('devuelve el ciclo existente sin crear otro (idempotente)', async () => {
    results.push({ data: slaRow(), error: null });
    const row = await ensureCycle(ORG, conv());
    expect(row?.id).toBe('sla-1');
    expect(results.length).toBe(0); // no consultó nada más
  });

  it('no crea ciclo para conversación ya cerrada', async () => {
    results.push({ data: null, error: null }); // sin SLA vigente
    const row = await ensureCycle(ORG, conv({ status: 'closed' }));
    expect(row).toBeNull();
  });

  it('no crea ciclo si ninguna política coincide', async () => {
    results.push({ data: null, error: null });            // conversation_sla maybeSingle
    results.push({ data: [], error: null });              // sla_policies list → vacía
    const row = await ensureCycle(ORG, conv());
    expect(row).toBeNull();
  });

  it('crea ciclo con política coincidente y calcula vencimientos', async () => {
    const policy = {
      id: 'pol-1', organization_id: ORG, name: 'Estándar', is_active: true,
      priority: 100, channel: null, department_id: null, conversation_priority: null,
      first_response_target_seconds: 3600,
      next_response_target_seconds: 1800,
      resolution_target_seconds: 28800,
      business_hours_mode: 'calendar', warning_threshold_percent: 80,
      escalation_config: {}, is_default: false,
      created_at: '2024-01-01T00:00:00Z',
    };
    results.push({ data: null, error: null });            // conversation_sla maybeSingle
    results.push({ data: [policy], error: null });        // sla_policies list
    // getOrgSchedule: organizations, intervals, exceptions, legacy
    results.push({ data: { timezone: 'UTC' }, error: null });
    results.push({ data: [], error: null });
    results.push({ data: [], error: null });
    results.push({ data: [], error: null });
    results.push({ data: policy, error: null });          // loadCtx policy by id
    results.push({ data: slaRow(), error: null });        // insert
    const row = await ensureCycle(ORG, conv());
    expect(row?.id).toBe('sla-1');
  });
});

describe('slaEngine — refreshConversationSla', () => {
  beforeEach(() => results.splice(0));

  it('ciclo completado es terminal: no se recalcula', async () => {
    results.push({ data: slaRow({ status: 'completed' }), error: null });
    const row = await refreshConversationSla(ORG, CONV);
    expect(row?.status).toBe('completed');
    expect(results.length).toBe(0);
  });

  it('devuelve null si no hay ciclo SLA', async () => {
    results.push({ data: null, error: null });
    const row = await refreshConversationSla(ORG, CONV);
    expect(row).toBeNull();
  });
});

describe('slaEngine — pausas manuales', () => {
  beforeEach(() => results.splice(0));

  it('pause es idempotente si ya hay pausa abierta', async () => {
    results.push({ data: slaRow(), error: null });        // conversation_sla
    results.push({ data: { id: 'pause-1', reason: 'manual' }, error: null }); // openPause
    const r = await pauseConversation(ORG, CONV, 'esperando cliente', 'user-1');
    expect(r.ok).toBe(true);
  });

  it('resume es idempotente si no hay pausa abierta', async () => {
    results.push({ data: { id: 'sla-1' }, error: null }); // conversation_sla
    results.push({ data: null, error: null });            // openPause → none
    const r = await resumeConversation(ORG, CONV);
    expect(r.ok).toBe(true);
  });

  it('pause falla si la conversación no tiene SLA', async () => {
    results.push({ data: null, error: null });
    const r = await pauseConversation(ORG, CONV, 'x', 'u');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/SLA/);
  });
});
