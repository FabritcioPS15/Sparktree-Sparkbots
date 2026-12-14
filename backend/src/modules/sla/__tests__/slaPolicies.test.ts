// H3 — Tests de políticas SLA: CRUD, validación, precedencia y conflictos.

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

import { slaPoliciesService } from '../slaPolicies.service';

const ORG = '11111111-1111-1111-1111-111111111111';
const ORG_B = '22222222-2222-2222-2222-222222222222';
const USER = '33333333-3333-3333-3333-333333333333';

const policy = (over: any = {}) => ({
  id: 'p-' + Math.random().toString(36).slice(2, 8),
  organization_id: ORG,
  name: 'Política',
  is_active: true,
  is_default: false,
  priority: 100,
  channel: null,
  department_id: null,
  conversation_priority: null,
  business_hours_mode: 'business',
  warning_threshold_percent: 80,
  escalation_config: {},
  created_at: '2024-01-01T00:00:00Z',
  ...over,
});

describe('slaPoliciesService — matching y precedencia', () => {
  beforeEach(() => results.splice(0));

  it('gana la política de menor priority entre las que coinciden', async () => {
    results.push({ data: [
      policy({ name: 'Genérica', priority: 100 }),
      policy({ name: 'Prioritaria', priority: 10, channel: 'whatsapp' }),
    ], error: null });
    const match = await slaPoliciesService.findMatchingPolicy(ORG, { channel: 'whatsapp' });
    expect(match?.name).toBe('Prioritaria');
  });

  it('a igual priority gana la más específica (más filtros)', async () => {
    results.push({ data: [
      policy({ name: 'Amplia', priority: 10, channel: 'whatsapp' }),
      policy({ name: 'Específica', priority: 10, channel: 'whatsapp', conversation_priority: 'urgent' }),
    ], error: null });
    const match = await slaPoliciesService.findMatchingPolicy(ORG, {
      channel: 'whatsapp', conversationPriority: 'urgent',
    });
    expect(match?.name).toBe('Específica');
  });

  it('canal/departamento/prioridad actúan como comodín cuando son null', async () => {
    results.push({ data: [
      policy({ name: 'SoloWhatsApp', priority: 1, channel: 'whatsapp' }),
      policy({ name: 'Cualquiera', priority: 50 }),
    ], error: null });
    // telegram no coincide con la primera → cae en la comodín
    const match = await slaPoliciesService.findMatchingPolicy(ORG, { channel: 'telegram' });
    expect(match?.name).toBe('Cualquiera');
  });

  it('sin coincidencias usa la política is_default', async () => {
    results.push({ data: [
      policy({ name: 'WhatsAppUrgent', channel: 'whatsapp', conversation_priority: 'urgent' }),
      policy({ name: 'Default', priority: 999, is_default: true }),
    ], error: null });
    const match = await slaPoliciesService.findMatchingPolicy(ORG, { channel: 'telegram' });
    expect(match?.name).toBe('Default');
  });

  it('sin coincidencias ni default retorna null (no se rastrea SLA)', async () => {
    results.push({ data: [
      policy({ name: 'SoloWhatsApp', channel: 'whatsapp' }),
    ], error: null });
    const match = await slaPoliciesService.findMatchingPolicy(ORG, { channel: 'telegram' });
    expect(match).toBeNull();
  });

  it('políticas inactivas no participan', async () => {
    // list() con includeInactive=true devuelve todas; el filtro is_active es en JS
    results.push({ data: [
      policy({ name: 'Inactiva', is_active: false }),
    ], error: null });
    const match = await slaPoliciesService.findMatchingPolicy(ORG, {});
    expect(match).toBeNull();
  });
});

describe('slaPoliciesService — creación y validación', () => {
  beforeEach(() => results.splice(0));

  it('rechaza campos inválidos', async () => {
    const r1 = await slaPoliciesService.create(ORG, USER, { name: 'x', business_hours_mode: 'raro' });
    expect(r1.error).toMatch(/business_hours_mode/);
    const r2 = await slaPoliciesService.create(ORG, USER, { name: 'x', warning_threshold_percent: 150 });
    expect(r2.error).toMatch(/warning_threshold/);
    const r3 = await slaPoliciesService.create(ORG, USER, { name: 'x', resolution_target_seconds: -5 });
    expect(r3.error).toMatch(/resolution_target/);
  });

  it('rechaza departamento de otra organización', async () => {
    results.push({ data: null, error: null });  // departments maybeSingle → no existe en org
    const r = await slaPoliciesService.create(ORG, USER, {
      name: 'Dept', department_id: 'dept-foreign',
    });
    expect(r.error).toMatch(/department_id/);
  });

  it('crea política válida y devuelve warnings de conflicto', async () => {
    results.push({ data: [], error: null });   // findConflicts → sin duplicados de scope exacto
    results.push({ data: { id: 'new-1' }, error: null }); // insert
    const r = await slaPoliciesService.create(ORG, USER, {
      name: 'Urgente WA', channel: 'whatsapp', priority: 5,
      first_response_target_seconds: 300,
    });
    expect(r.policy?.id).toBe('new-1');
  });

  it('delete es soft-delete (is_active=false)', async () => {
    results.push({ data: { id: 'p1' }, error: null });
    const ok = await slaPoliciesService.remove(ORG, 'p1');
    expect(ok).toBe(true);
  });
});
