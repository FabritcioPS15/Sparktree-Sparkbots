// H6 — Tests del servicio CSAT: creación idempotente, vista pública, submit,
// validación de rating y degradación cuando la tabla no existe (pre-018).

// Cola de resultados por tabla: cada from('tabla') consume el siguiente
// resultado registrado para esa tabla.
const queues: Record<string, Array<{ data: any; error: any; count?: any }>> = {};
const enqueue = (table: string, result: any) => {
  queues[table] = queues[table] || [];
  queues[table].push({ count: null, ...result });
};

const makeChain = (table: string): any => {
  const next = () => (queues[table] && queues[table].length ? queues[table].shift()! : { data: null, error: { code: 'PGRST205', message: 'missing' }, count: null });
  const chain: any = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'single' || prop === 'maybeSingle') return () => Promise.resolve(next());
        if (prop === 'then') return (resolve: any, reject?: any) => Promise.resolve(next()).then(resolve, reject);
        if (prop === 'range') {
          // range(offset, end) — devolver data completa mockeada
          return () => Promise.resolve(next());
        }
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

import { csatService } from '../csat.service';

const ORG = '11111111-1111-1111-1111-111111111111';
const CONV = '44444444-4444-4444-4444-444444444444';
const TOKEN = '55555555-5555-5555-5555-555555555555';

const surveyRow = (over: any = {}) => ({
  id: 's-1',
  organization_id: ORG,
  conversation_id: CONV,
  contact_id: 'c-1',
  agent_id: 'a-1',
  token: TOKEN,
  status: 'pending',
  rating: null,
  comment: null,
  channel: 'whatsapp',
  sent_at: '2024-06-10T10:00:00Z',
  responded_at: null,
  expires_at: new Date(Date.now() + 86400000).toISOString(),
  created_at: '2024-06-10T10:00:00Z',
  updated_at: '2024-06-10T10:00:00Z',
  ...over,
});

beforeEach(() => {
  for (const k of Object.keys(queues)) delete queues[k];
});

describe('csatService.createSurveyForConversation', () => {
  it('crea encuesta cuando la conversación está cerrada y no existe una previa', async () => {
    enqueue('conversations', { data: { id: CONV, contact_id: 'c-1', assigned_to: 'a-1', platform_type: 'whatsapp', status: 'closed' } });
    enqueue('csat_surveys', { data: null }); // no existe
    enqueue('csat_surveys', { data: surveyRow() }); // insert .single()
    const row = await csatService.createSurveyForConversation(ORG, CONV);
    expect(row?.token).toBe(TOKEN);
  });

  it('es idempotente: devuelve null si ya existe encuesta', async () => {
    enqueue('conversations', { data: { id: CONV, status: 'closed', contact_id: null, assigned_to: null, platform_type: null } });
    enqueue('csat_surveys', { data: { id: 's-1', status: 'pending' } });
    const row = await csatService.createSurveyForConversation(ORG, CONV);
    expect(row).toBeNull();
  });

  it('devuelve null si la conversación no está cerrada', async () => {
    enqueue('conversations', { data: { id: CONV, status: 'open', contact_id: null, assigned_to: null, platform_type: null } });
    const row = await csatService.createSurveyForConversation(ORG, CONV);
    expect(row).toBeNull();
  });

  it('devuelve null si la tabla no existe (pre-018) — sin romper el cierre', async () => {
    enqueue('conversations', { data: { id: CONV, status: 'closed', contact_id: null, assigned_to: null, platform_type: null } });
    enqueue('csat_surveys', { data: null, error: { code: 'PGRST205', message: 'missing' } });
    const row = await csatService.createSurveyForConversation(ORG, CONV);
    expect(row).toBeNull();
  });
});

describe('csatService.getPublicSurvey', () => {
  it('rechaza tokens que no son UUID', async () => {
    const view = await csatService.getPublicSurvey('no-es-uuid');
    expect(view.status).toBe('invalid');
  });

  it('devuelve pending con nombre de organización', async () => {
    enqueue('csat_surveys', { data: surveyRow() });
    enqueue('organizations', { data: { name: 'Acme' } });
    const view = await csatService.getPublicSurvey(TOKEN);
    expect(view).toEqual({ status: 'pending', organizationName: 'Acme' });
  });

  it('devuelve responded con rating si ya fue evaluada', async () => {
    enqueue('csat_surveys', { data: surveyRow({ status: 'responded', rating: 5 }) });
    const view = await csatService.getPublicSurvey(TOKEN);
    expect(view).toEqual({ status: 'responded', rating: 5 });
  });

  it('devuelve expired si pasó expires_at', async () => {
    enqueue('csat_surveys', { data: surveyRow({ expires_at: '2020-01-01T00:00:00Z' }) });
    enqueue('organizations', { data: { name: 'Acme' } });
    const view = await csatService.getPublicSurvey(TOKEN);
    expect(view.status).toBe('expired');
  });
});

describe('csatService.submitSurvey', () => {
  it('valida rating fuera de rango', async () => {
    const r = await csatService.submitSurvey(TOKEN, { rating: 9 });
    expect(r.ok).toBe(false);
  });

  it('registra respuesta válida', async () => {
    enqueue('csat_surveys', { data: surveyRow() }); // select
    enqueue('csat_surveys', { data: null, error: null }); // update
    const r = await csatService.submitSurvey(TOKEN, { rating: 4, comment: '  bien  ' });
    expect(r.ok).toBe(true);
    expect((r as any).alreadyResponded).toBe(false);
  });

  it('es idempotente si ya fue respondida', async () => {
    enqueue('csat_surveys', { data: surveyRow({ status: 'responded', rating: 3 }) });
    const r = await csatService.submitSurvey(TOKEN, { rating: 1 });
    expect(r.ok).toBe(true);
    expect((r as any).alreadyResponded).toBe(true);
  });

  it('rechaza encuesta expirada', async () => {
    enqueue('csat_surveys', { data: surveyRow({ expires_at: '2020-01-01T00:00:00Z' }) });
    const r = await csatService.submitSurvey(TOKEN, { rating: 5 });
    expect(r.ok).toBe(false);
    expect((r as any).error).toBe('encuesta_cerrada');
  });
});

describe('csatService.getCsatStats', () => {
  it('agrega rating promedio, distribución y por agente', async () => {
    enqueue('csat_surveys', {
      data: [
        surveyRow({ id: '1', status: 'responded', rating: 5, agent_id: 'a-1' }),
        surveyRow({ id: '2', status: 'responded', rating: 3, agent_id: 'a-1' }),
        surveyRow({ id: '3', status: 'pending', rating: null }),
      ],
    });
    const stats = await csatService.getCsatStats(ORG, 30);
    expect(stats.unavailable).toBe(false);
    expect(stats.total).toBe(3);
    expect(stats.responded).toBe(2);
    expect(stats.avgRating).toBe(4);
    expect((stats.distribution as any)['5']).toBe(1);
    expect(stats.byAgent[0].avgRating).toBe(4);
  });

  it('devuelve unavailable si la tabla no existe', async () => {
    enqueue('csat_surveys', { data: null, error: { code: 'PGRST205', message: 'missing' } });
    const stats = await csatService.getCsatStats(ORG, 30);
    expect(stats.unavailable).toBe(true);
    expect(stats.total).toBe(0);
  });
});
