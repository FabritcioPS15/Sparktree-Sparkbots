// H2 — Tests del motor de asignación: matching de reglas, elegibilidad,
// estrategias, idempotencia y aislamiento. Todo con mocks de Supabase;
// la atomicidad real (RPCs) requiere PostgreSQL y se documenta aparte.

const results: Array<{ data: any; error: any; count?: number }> = [];
const rpcCalls: Array<{ fn: string; args: any }> = [];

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
    rpc: jest.fn((fn: string, args: any) => {
      rpcCalls.push({ fn, args });
      return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'function missing' } });
    }),
  },
}));

jest.mock('../../integrations/multiWhatsAppService', () => ({ multiWhatsAppService: {} }));
jest.mock('../../integrations/platform/whatsappCloudService', () => ({ whatsappCloudService: {} }));
jest.mock('../../notifications/notification.service', () => ({
  notificationService: { publish: jest.fn(() => Promise.resolve([])) },
}));

import { assignmentEngine } from '../assignmentEngine.service';
import { normalizeStrategy } from '../assignmentRules.service';

const ORG_A = '11111111-1111-1111-1111-111111111111';
const USER_1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const USER_3 = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const CONV_1 = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

const rule = (over: any = {}) => ({
  id: 'rule-1', organization_id: ORG_A, name: 'R', is_active: true,
  priority: 10, rule_type: 'load_balance', department_id: null,
  channel: null, conditions: {}, fallback_strategy: null,
  agent_ids: null, created_by: null, created_at: '', updated_at: '',
  ...over,
});

describe('AssignmentEngine — matchesRule', () => {
  it('canal y prioridad deben coincidir', () => {
    const conv = { platform_type: 'whatsapp', priority: 'high', department: null };
    expect(assignmentEngine.matchesRule(rule({ channel: 'whatsapp' }), conv)).toBe(true);
    expect(assignmentEngine.matchesRule(rule({ channel: 'telegram' }), conv)).toBe(false);
    expect(assignmentEngine.matchesRule(rule({ conditions: { priority: 'high' } }), conv)).toBe(true);
    expect(assignmentEngine.matchesRule(rule({ conditions: { priority: ['low', 'normal'] } }), conv)).toBe(false);
    expect(assignmentEngine.matchesRule(rule({ conditions: { department: 'Ventas' } }), { ...conv, department: 'Ventas' })).toBe(true);
    expect(assignmentEngine.matchesRule(rule({ conditions: { department: 'Ventas' } }), conv)).toBe(false);
  });

  it('reglas manuales nunca autoseleccionan', () => {
    expect(assignmentEngine.matchesRule(rule({ rule_type: 'manual' }), { platform_type: 'whatsapp' })).toBe(false);
  });

  it('estrategias legadas se normalizan', () => {
    expect(normalizeStrategy('priority')).toBe('priority_based');
    expect(normalizeStrategy('skill_based')).toBe('least_active');
  });
});

describe('AssignmentEngine — elegibilidad', () => {
  beforeEach(() => { results.splice(0); rpcCalls.splice(0); });

  it('excluye offline, busy, sin capacidad y fuera de scope', async () => {
    // getOrgMembers → organization_members
    results.push({
      data: [
        { user_id: USER_1, role: 'agent' },
        { user_id: USER_2, role: 'agent' },
        { user_id: USER_3, role: 'agent' },
      ],
      error: null,
    });
    // getWorkloads
    results.push({
      data: [
        { user_id: USER_1, active_conversations: 2, availability_status: 'online', is_online: true, is_available: true, max_capacity: null, last_assigned_at: null },
        { user_id: USER_2, active_conversations: 5, availability_status: 'offline', is_online: false, is_available: false, max_capacity: null, last_assigned_at: null },
        { user_id: USER_3, active_conversations: 20, availability_status: 'online', is_online: true, is_available: true, max_capacity: 20, last_assigned_at: null },
      ],
      error: null,
    });

    const { eligible, discarded } = await assignmentEngine.evaluateEligibility(ORG_A, {});
    expect(eligible.map(a => a.userId)).toEqual([USER_1]);
    const reasons = Object.fromEntries(discarded.map(d => [d.userId, d.reason]));
    expect(reasons[USER_2]).toContain('offline');
    expect(reasons[USER_3]).toBe('at_capacity');
  });

  it('scope agent_ids restringe candidatos', async () => {
    results.push({ data: [{ user_id: USER_1, role: 'agent' }, { user_id: USER_2, role: 'agent' }], error: null });
    results.push({ data: [], error: null }); // workloads vacío → defaults elegibles
    const { eligible, discarded } = await assignmentEngine.evaluateEligibility(ORG_A, { agentIds: [USER_2] });
    expect(eligible.map(a => a.userId)).toEqual([USER_2]);
    expect(discarded[0].reason).toBe('outside_rule_scope');
  });
});

describe('AssignmentEngine — simulateAssignment (solo lectura)', () => {
  beforeEach(() => { results.splice(0); rpcCalls.splice(0); });

  it('devuelve regla, elegibles y selección sin escribir', async () => {
    // getActiveRules
    results.push({ data: [rule()], error: null });
    // evaluations loop → evaluateEligibility (members + workloads)
    results.push({ data: [{ user_id: USER_1, role: 'agent' }, { user_id: USER_2, role: 'agent' }], error: null });
    results.push({ data: [
      { user_id: USER_1, active_conversations: 5, availability_status: 'online', is_online: true, is_available: true, max_capacity: null, last_assigned_at: null },
      { user_id: USER_2, active_conversations: 1, availability_status: 'online', is_online: true, is_available: true, max_capacity: null, last_assigned_at: null },
    ], error: null });
    // matched → evaluateEligibility scoped (members + workloads)
    results.push({ data: [{ user_id: USER_1, role: 'agent' }, { user_id: USER_2, role: 'agent' }], error: null });
    results.push({ data: [
      { user_id: USER_1, active_conversations: 5, availability_status: 'online', is_online: true, is_available: true, max_capacity: null, last_assigned_at: null },
      { user_id: USER_2, active_conversations: 1, availability_status: 'online', is_online: true, is_available: true, max_capacity: null, last_assigned_at: null },
    ], error: null });

    const out = await assignmentEngine.simulateAssignment(ORG_A, { channel: 'whatsapp', priority: 'normal' });
    expect(out.simulateOnly).toBe(true);
    expect(out.matchedRule?.id).toBe('rule-1');
    // load_balance → USER_2 tiene menos carga
    expect(out.selectedAgentId).toBe(USER_2);
    // No se llamó a ningún RPC ni se insertó nada
    expect(rpcCalls.length).toBe(0);
    expect(results.length).toBe(0);
  });
});

describe('AssignmentEngine — autoAssignConversation', () => {
  beforeEach(() => { results.splice(0); rpcCalls.splice(0); });

  it('es idempotente: conversación ya asignada no se toca', async () => {
    results.push({
      data: { id: CONV_1, organization_id: ORG_A, assigned_to: USER_1, status: 'open', platform_type: 'whatsapp', priority: 'normal', department: null },
      error: null,
    });
    const out = await assignmentEngine.autoAssignConversation(ORG_A, CONV_1);
    expect(out.assigned).toBe(false);
    expect(out.reason).toBe('already_assigned');
    expect(rpcCalls.length).toBe(0);
  });

  it('sin regla que coincida devuelve no_matching_rule', async () => {
    results.push({
      data: { id: CONV_1, organization_id: ORG_A, assigned_to: null, status: 'open', platform_type: 'telegram', priority: 'normal', department: null },
      error: null,
    });
    results.push({ data: [rule({ channel: 'whatsapp' })], error: null }); // rules: ninguna coincide (channel telegram)
    // attempt() sin regla → evaluateEligibility global (members + workloads vacíos)
    results.push({ data: [], error: null });
    results.push({ data: [], error: null });
    const out = await assignmentEngine.autoAssignConversation(ORG_A, CONV_1);
    expect(out.assigned).toBe(false);
    expect(out.reason).toBe('no_matching_rule');
  });

  it('conversación de otra org → 404', async () => {
    results.push({ data: null, error: null }); // getConversation maybeSingle
    await expect(assignmentEngine.autoAssignConversation('org-x', CONV_1))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});
