// H2 — Tests del servicio de reglas de asignación: validación,
// duplicados, aislamiento por organización y reordenamiento.

const results: Array<{ data: any; error: any; count?: number }> = [];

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
    rpc: jest.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'missing' } })),
  },
}));

jest.mock('../../integrations/multiWhatsAppService', () => ({ multiWhatsAppService: {} }));
jest.mock('../../integrations/platform/whatsappCloudService', () => ({ whatsappCloudService: {} }));

import { assignmentRulesService, RuleError, normalizeStrategy } from '../assignmentRules.service';

const ORG_A = '11111111-1111-1111-1111-111111111111';
const ORG_B = '22222222-2222-2222-2222-222222222222';
const USER_A = '33333333-3333-3333-3333-333333333333';
const RULE_ID = '66666666-6666-6666-6666-666666666666';

describe('assignmentRulesService — creación y validación', () => {
  beforeEach(() => results.splice(0));

  it('crea una regla válida', async () => {
    results.push({ data: [], error: null }); // assertNoDuplicate
    results.push({ data: { id: RULE_ID, name: 'Soporte RR' }, error: null }); // insert
    const rule = await assignmentRulesService.createRule(ORG_A, {
      name: 'Soporte RR', rule_type: 'round_robin', priority: 10,
    }, USER_A);
    expect(rule.id).toBe(RULE_ID);
  });

  it('rechaza estrategia inválida', async () => {
    await expect(assignmentRulesService.createRule(ORG_A, {
      name: 'x', rule_type: 'hack',
    }, USER_A)).rejects.toThrow('Estrategia inválida');
  });

  it('rechaza fallback inválido y prioridad fuera de rango', async () => {
    await expect(assignmentRulesService.createRule(ORG_A, {
      name: 'x', fallback_strategy: 'telepathy',
    }, USER_A)).rejects.toThrow('fallback inválida');
    await expect(assignmentRulesService.createRule(ORG_A, {
      name: 'x', priority: 5000,
    }, USER_A)).rejects.toThrow('prioridad');
  });

  it('rechaza regla duplicada activa con mismo alcance (409)', async () => {
    results.push({
      data: [{ id: 'other', rule_type: 'round_robin', channel: null, department_id: null, conditions: {} }],
      error: null,
    });
    await expect(assignmentRulesService.createRule(ORG_A, {
      name: 'Dup', rule_type: 'round_robin', conditions: {},
    }, USER_A)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('rechaza departamento de otra organización', async () => {
    results.push({ data: null, error: null }); // departments maybeSingle → not found
    await expect(assignmentRulesService.createRule(ORG_A, {
      name: 'x', department_id: '77777777-7777-7777-7777-777777777777',
    }, USER_A)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('assignmentRulesService — aislamiento y ciclo de vida', () => {
  beforeEach(() => results.splice(0));

  it('getRule devuelve 404 para regla de otra org', async () => {
    results.push({ data: null, error: null });
    await expect(assignmentRulesService.getRule(ORG_A, RULE_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('updateRule no toca reglas de otra organización', async () => {
    results.push({ data: null, error: null }); // getRule → not found
    await expect(assignmentRulesService.updateRule(ORG_B, RULE_ID, { name: 'hack' }))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(results.length).toBe(0);
  });

  it('deleteRule verifica pertenencia antes de borrar', async () => {
    results.push({ data: null, error: null });
    await expect(assignmentRulesService.deleteRule(ORG_A, 'foreign'))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(results.length).toBe(0);
  });

  it('reorderRules rechaza listas que no coinciden', async () => {
    results.push({ data: [{ id: RULE_ID }], error: null }); // listRules
    await expect(assignmentRulesService.reorderRules(ORG_A, ['otra-id']))
      .rejects.toThrow('no coincide');
  });
});

describe('normalizeStrategy', () => {
  it('mapea estrategias legadas', () => {
    expect(normalizeStrategy('priority')).toBe('priority_based');
    expect(normalizeStrategy('skill_based')).toBe('least_active');
    expect(normalizeStrategy('round_robin')).toBe('round_robin');
  });
});
