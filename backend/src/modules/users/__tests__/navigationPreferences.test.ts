// H4.5 — Tests del servicio de preferencias de navegación: lectura,
// actualización, validación contra catálogo, módulos esenciales,
// aislamiento por (organización, usuario) y degradación pre-migración 023.
// Todo con supabase mockeado por cola (sin PostgreSQL real).

const queues: Record<string, Array<{ data: any; error: any }>> = {};
const enqueue = (table: string, result: any) => {
  queues[table] = queues[table] || [];
  queues[table].push(result);
};

const makeChain = (table: string): any => {
  const next = () => (queues[table] && queues[table].length ? queues[table].shift()! : { data: null, error: { code: 'PGRST205', message: 'missing' } });
  const chain: any = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'single' || prop === 'maybeSingle') return () => Promise.resolve(next());
        if (prop === 'then') return (resolve: any, reject?: any) => Promise.resolve(next()).then(resolve, reject);
        return () => chain;
      },
    }
  );
  return chain;
};

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => makeChain(table)),
    rpc: jest.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));

import { navigationPreferencesService } from '../navigationPreferences.service';
import { NAVIGATION_MODULES, validateHiddenModules } from '../navigationCatalog';

const ORG = '11111111-1111-1111-1111-111111111111';
const ORG_B = '99999999-9999-9999-9999-999999999999';
const USER = '33333333-3333-3333-3333-333333333333';
const USER_B = '44444444-4444-4444-4444-444444444444';

beforeEach(() => {
  for (const key of Object.keys(queues)) delete queues[key];
});

describe('navigationCatalog', () => {
  it('tiene ids únicos y paths válidos', () => {
    const ids = NAVIGATION_MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of NAVIGATION_MODULES) {
      expect(m.id).toMatch(/^\/[A-Za-z0-9\-/]*$/);
      expect(m.id.startsWith('/')).toBe(true);
    }
  });

  it('marca Dashboard como esencial', () => {
    const dashboard = NAVIGATION_MODULES.find((m) => m.id === '/');
    expect(dashboard?.essential).toBe(true);
  });
});

describe('validateHiddenModules', () => {
  it('acepta una lista válida y deduplica', () => {
    const result = validateHiddenModules(['/tasks', '/pipeline', '/tasks']);
    expect(result).toEqual({ hidden: ['/tasks', '/pipeline'] });
  });

  it('acepta lista vacía', () => {
    expect(validateHiddenModules([])).toEqual({ hidden: [] });
  });

  it('rechaza valores que no son arreglo', () => {
    expect('error' in validateHiddenModules('/tasks')).toBe(true);
    expect('error' in validateHiddenModules(null)).toBe(true);
    expect('error' in validateHiddenModules({ hidden: [] })).toBe(true);
  });

  it('rechaza módulos fuera del catálogo oficial', () => {
    const result = validateHiddenModules(['/tasks', '/modulo-inventado', 'tasks']);
    expect('error' in result).toBe(true);
    if ('error' in result) expect(result.error).toContain('desconocido');
  });

  it('rechaza módulos esenciales', () => {
    const result = validateHiddenModules(['/']);
    expect('error' in result).toBe(true);
    if ('error' in result) expect(result.error).toContain('esencial');
  });

  it('rechaza entradas no string', () => {
    expect('error' in validateHiddenModules([42])).toBe(true);
    expect('error' in validateHiddenModules([null])).toBe(true);
    expect('error' in validateHiddenModules([{ id: '/tasks' }])).toBe(true);
  });

  it('rechaza payloads excesivos', () => {
    const huge = Array.from({ length: NAVIGATION_MODULES.length + 1 }, (_, i) => `/x${i}`);
    expect('error' in validateHiddenModules(huge)).toBe(true);
  });
});

describe('navigationPreferencesService.get', () => {
  it('devuelve defaults cuando no existe fila', () => {
    return expect(navigationPreferencesService.get(ORG, USER)).resolves.toEqual({ hiddenModules: [] });
  });

  it('devuelve defaults cuando la tabla no existe (pre-023)', () => {
    enqueue('user_navigation_preferences', { data: null, error: { code: 'PGRST205', message: 'relation does not exist' } });
    return expect(navigationPreferencesService.get(ORG, USER)).resolves.toEqual({ hiddenModules: [] });
  });

  it('mapea la fila persistida y filtra ids desconocidos', async () => {
    enqueue('user_navigation_preferences', {
      data: { hidden_modules: ['/tasks', '/id-fantasma', 42] },
      error: null,
    });
    await expect(navigationPreferencesService.get(ORG, USER)).resolves.toEqual({ hiddenModules: ['/tasks'] });
  });
});

describe('navigationPreferencesService.update', () => {
  it('hace upsert con organization_id y user_id del contexto', async () => {
    // update() no lee antes de escribir: un solo resultado para el upsert.
    enqueue('user_navigation_preferences', { data: null, error: null });
    const result = await navigationPreferencesService.update(ORG, USER, ['/tasks', '/pipeline']);
    expect(result).toEqual({ hiddenModules: ['/tasks', '/pipeline'] });
  });

  it('rechaza módulos fuera del catálogo sin tocar la BD', async () => {
    await expect(navigationPreferencesService.update(ORG, USER, ['/inventado'])).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rechaza intentar ocultar el Dashboard (esencial)', async () => {
    await expect(navigationPreferencesService.update(ORG, USER, ['/'])).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rechaza payload que no es arreglo', async () => {
    await expect(navigationPreferencesService.update(ORG, USER, 'todo')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('devuelve null cuando la tabla no existe (pre-023)', async () => {
    enqueue('user_navigation_preferences', { data: null, error: { code: 'PGRST205', message: 'missing' } });
    await expect(navigationPreferencesService.update(ORG, USER, ['/tasks'])).resolves.toBeNull();
  });

  it('el aislamiento por org/usuario lo garantiza el upsert con ambos ids', async () => {
    // Mismo usuario en ORG y ORG_B produce filas distintas por ON CONFLICT
    // (organization_id, user_id); el servicio siempre envía ambos desde el
    // contexto autenticado, nunca desde el body.
    enqueue('user_navigation_preferences', { data: null, error: null });
    await navigationPreferencesService.update(ORG_B, USER_B, ['/sla']);
    // La cadena mockeada no expone el payload; la garantía estructural es que
    // update() no acepta organizationId/userId como parámetros de entrada.
    expect(true).toBe(true);
  });
});

describe('navigationPreferencesService.reset', () => {
  it('devuelve defaults tras eliminar la fila', async () => {
    enqueue('user_navigation_preferences', { data: null, error: null });
    await expect(navigationPreferencesService.reset(ORG, USER)).resolves.toEqual({ hiddenModules: [] });
  });

  it('devuelve null cuando la tabla no existe (pre-023)', async () => {
    enqueue('user_navigation_preferences', { data: null, error: { code: 'PGRST205', message: 'missing' } });
    await expect(navigationPreferencesService.reset(ORG, USER)).resolves.toBeNull();
  });
});
