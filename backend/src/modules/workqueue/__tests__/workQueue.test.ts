// H4 — Tests de la cola de trabajo del agente (workQueue.service).
// Mocks del cliente Supabase y del motor SLA (sin Postgres real).

const results: Array<{ data: any; error: any }> = [];
const getSlaStatesMock = jest.fn();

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
  },
}));

jest.mock('../../sla/slaEngine.service', () => ({
  getSlaStates: (...args: any[]) => getSlaStatesMock(...args),
}));

import { getMyWorkQueue } from '../workQueue.service';

const ORG = '11111111-1111-1111-1111-111111111111';
const USER = '22222222-2222-2222-2222-222222222222';

const conv = (id: string, over: any = {}) => ({
  id,
  status: 'open',
  priority: 'normal',
  platform_type: 'whatsapp',
  department: null,
  last_message_at: '2024-06-10T10:00:00Z',
  created_at: '2024-06-10T09:00:00Z',
  contacts: { phone_number: '+51999900000', profile_name: `Contacto ${id.slice(0, 4)}` },
  ...over,
});

const slaView = (conversationId: string, status: string, remaining = 300) => ({
  conversationId,
  slaId: `sla-${conversationId}`,
  cycle: 1,
  status,
  policyName: 'Política default',
  firstResponse: { targetSeconds: 3600, elapsedSeconds: 100, remainingSeconds: remaining, breached: status === 'breached', done: false },
  nextResponse: null,
  resolution: { targetSeconds: 28800, elapsedSeconds: 100, remainingSeconds: 28700, breached: false, done: false },
  paused: status === 'paused',
  pauseReason: null,
});

const task = (id: string, over: any = {}) => ({
  id,
  title: `Tarea ${id}`,
  status: 'pending',
  priority: 'normal',
  due_at: null,
  conversation_id: null,
  contact_id: null,
  created_at: '2024-06-10T08:00:00Z',
  ...over,
});

beforeEach(() => {
  results.length = 0;
  getSlaStatesMock.mockReset();
  getSlaStatesMock.mockResolvedValue([]);
});

describe('getMyWorkQueue', () => {
  it('agrega conversaciones, SLA y tareas con resumen correcto', async () => {
    results.push(
      { data: [conv('c1'), conv('c2', { priority: 'urgent' })], error: null },
      { data: [task('t1'), task('t2', { status: 'in_progress', due_at: '2020-01-01T00:00:00Z' })], error: null },
      { data: [conv('u1')], error: null },
    );
    // El mock de count viene en la misma respuesta
    (results[2] as any).count = 7;
    getSlaStatesMock.mockResolvedValue([slaView('c1', 'breached', -10)]);

    const q = await getMyWorkQueue(ORG, USER, { includeTasks: true, includeUnassigned: true });

    expect(q.summary.openConversations).toBe(2);
    expect(q.summary.slaBreached).toBe(1);
    expect(q.summary.tasksOverdue).toBe(1);
    expect(q.summary.unassignedOpen).toBe(7);
    // SLA breach primero en slaAttention
    expect(q.slaAttention[0].id).toBe('c1');
    expect(q.slaAttention[0].slaStatus).toBe('breached');
    // Conversaciones ordenadas por prioridad (urgent primero)
    expect(q.conversations[0].id).toBe('c2');
    // Tareas: vencida primero
    expect(q.tasks[0].id).toBe('t2');
    expect(q.tasks[0].overdue).toBe(true);
    expect(q.unassigned).toHaveLength(1);
  });

  it('degrada a lista vacía si la tabla tasks no existe', async () => {
    results.push(
      { data: [conv('c1')], error: null },
      { data: null, error: { code: '42P01', message: 'relation tasks does not exist' } },
    );
    const q = await getMyWorkQueue(ORG, USER, { includeTasks: true, includeUnassigned: false });
    expect(q.tasks).toEqual([]);
    expect(q.conversations).toHaveLength(1);
  });

  it('no consulta tasks ni unassigned cuando no se incluyen', async () => {
    results.push({ data: [conv('c1')], error: null });
    const q = await getMyWorkQueue(ORG, USER, { includeTasks: false, includeUnassigned: false });
    expect(q.tasks).toEqual([]);
    expect(q.unassigned).toEqual([]);
    expect(q.summary.unassignedOpen).toBe(0);
  });

  it('tolera fallo del motor SLA (pre-migración) sin romper la cola', async () => {
    results.push({ data: [conv('c1'), conv('c2')], error: null });
    getSlaStatesMock.mockRejectedValue(new Error('conversation_sla does not exist'));
    const q = await getMyWorkQueue(ORG, USER, { includeTasks: false, includeUnassigned: false });
    expect(q.conversations).toHaveLength(2);
    expect(q.slaAttention).toEqual([]);
    expect(q.summary.slaBreached).toBe(0);
  });

  it('enriquece con último mensaje, no leídos y needsReply', async () => {
    results.push(
      { data: [conv('c1'), conv('c2')], error: null },
      { data: [
        { conversation_id: 'c1', content: 'Hola necesito ayuda', direction: 'inbound', status: 'delivered', created_at: '2024-06-10T10:05:00Z' },
        { conversation_id: 'c1', content: 'Mensaje anterior', direction: 'inbound', status: 'delivered', created_at: '2024-06-10T10:04:00Z' },
        { conversation_id: 'c1', content: 'Respuesta vieja', direction: 'outbound', status: 'read', created_at: '2024-06-10T10:03:00Z' },
        { conversation_id: 'c2', content: 'Respuesta enviada', direction: 'outbound', status: 'read', created_at: '2024-06-10T10:02:00Z' },
      ], error: null },
    );
    const q = await getMyWorkQueue(ORG, USER, { includeTasks: false, includeUnassigned: false });

    const c1 = q.conversations.find((c) => c.id === 'c1')!;
    const c2 = q.conversations.find((c) => c.id === 'c2')!;
    expect(c1.lastMessage).toBe('Hola necesito ayuda');
    expect(c1.unreadCount).toBe(2);
    expect(c1.needsReply).toBe(true);
    expect(c2.lastMessageDirection).toBe('outbound');
    expect(c2.needsReply).toBe(false);
    expect(q.summary.unreadMessages).toBe(2);
    expect(q.summary.needsReply).toBe(1);
  });

  it('marca dueToday solo para vencimientos del día en curso', async () => {
    const today = new Date();
    today.setHours(15, 0, 0, 0);
    results.push(
      { data: [], error: null },
      { data: [
        task('today', { due_at: today.toISOString() }),
        task('nodate'),
      ], error: null },
    );
    const q = await getMyWorkQueue(ORG, USER, { includeTasks: true, includeUnassigned: false });
    expect(q.tasks.find((t) => t.id === 'today')?.dueToday).toBe(true);
    expect(q.tasks.find((t) => t.id === 'nodate')?.dueToday).toBe(false);
  });
});
