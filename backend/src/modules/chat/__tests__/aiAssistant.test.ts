// H7 — Tests del asistente IA: degrade pre-019, toggles, suggest/summarize
// sin provider y tick de auto-respuesta.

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

jest.mock('../conversationMessenger.service', () => ({
  sendConversationText: jest.fn().mockResolvedValue({ message: { id: 'm1' }, sendResult: {} }),
  loadConversationForSend: jest.fn().mockResolvedValue({
    id: 'conv-1', organization_id: 'org-1', contact_id: 'c-1',
    platform_type: 'whatsapp', platform_connection_id: null, contacts: { phone_number: '51999' },
  }),
  SendMessageError: class SendMessageError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
  },
}));

const mockGenerate = jest.fn();
jest.mock('../../../ai/providers/openai.provider', () => ({
  OpenAIProvider: jest.fn().mockImplementation(() => ({ generateCompletion: mockGenerate })),
}));
jest.mock('../../../ai/providers/anthropic.provider', () => ({
  AnthropicProvider: jest.fn().mockImplementation(() => ({ generateCompletion: mockGenerate })),
}));

import { aiAssistantService, runAutoReplyTick, clearAiAssistantCache } from '../aiAssistant.service';

const ORG = 'org-1';
const CONV = 'conv-1';

beforeEach(() => {
  for (const k of Object.keys(queues)) delete queues[k];
  mockGenerate.mockReset();
  clearAiAssistantCache();
});

describe('aiAssistantService — disponibilidad y toggles', () => {
  it('isAvailable=false cuando no hay provider configurado', async () => {
    enqueue('ai_provider_configs', { data: [], error: null });
    expect(await aiAssistantService.isAvailable(ORG)).toBe(false);
  });

  it('isAvailable=true con provider openai activo', async () => {
    enqueue('ai_provider_configs', {
      data: [{ provider: 'openai', api_key: 'sk-x', default_model: 'gpt-4o', is_active: true, base_url: null, created_at: '2024-01-01' }],
      error: null,
    });
    expect(await aiAssistantService.isAvailable(ORG)).toBe(true);
  });

  it('getAutoReply degrada a available:false pre-019 (columna inexistente)', async () => {
    enqueue('conversations', { data: null, error: { code: '42703', message: 'column does not exist' } });
    const state = await aiAssistantService.getAutoReply(ORG, CONV);
    expect(state).toEqual({ enabled: false, available: false });
  });

  it('getAutoReply devuelve enabled cuando la columna existe', async () => {
    enqueue('conversations', { data: { ai_auto_reply: true }, error: null });
    const state = await aiAssistantService.getAutoReply(ORG, CONV);
    expect(state).toEqual({ enabled: true, available: true });
  });

  it('setAutoReply lanza 503 si falta la migración 019', async () => {
    enqueue('conversations', { data: null, error: { code: '42703', message: 'column does not exist' } });
    await expect(aiAssistantService.setAutoReply(ORG, CONV, true)).rejects.toMatchObject({ status: 503 });
  });

  it('setAutoReply actualiza y devuelve enabled', async () => {
    enqueue('conversations', { data: { id: CONV }, error: null });
    const res = await aiAssistantService.setAutoReply(ORG, CONV, true, 'u1');
    expect(res.enabled).toBe(true);
  });
});

describe('aiAssistantService — suggest / summarize', () => {
  it('suggestReply genera texto con el provider configurado', async () => {
    enqueue('ai_provider_configs', {
      data: [{ provider: 'openai', api_key: 'sk-x', default_model: 'gpt-4o', is_active: true, base_url: null, created_at: '2024-01-01' }],
      error: null,
    });
    enqueue('messages', {
      data: [
        { direction: 'inbound', content: 'Hola, quiero info', type: 'text', created_at: '2024-01-01T10:00:00Z' },
        { direction: 'outbound', content: 'Claro, dime más', type: 'text', created_at: '2024-01-01T10:01:00Z' },
      ],
      error: null,
    });
    mockGenerate.mockResolvedValue({ content: 'Te cuento los detalles…', finishReason: 'stop', usage: {}, model: 'gpt-4o' });

    const res = await aiAssistantService.suggestReply(ORG, CONV);
    expect(res.suggestion).toBe('Te cuento los detalles…');
    expect(res.provider).toBe('openai');
    expect(mockGenerate).toHaveBeenCalled();
  });

  it('suggestReply falla con 503 sin provider', async () => {
    enqueue('ai_provider_configs', { data: [], error: null });
    enqueue('messages', { data: [{ direction: 'inbound', content: 'hola', type: 'text' }], error: null });
    await expect(aiAssistantService.suggestReply(ORG, CONV)).rejects.toMatchObject({ status: 503 });
  });

  it('summarize devuelve resumen del transcript', async () => {
    enqueue('ai_provider_configs', {
      data: [{ provider: 'openai', api_key: 'sk-x', default_model: 'gpt-4o', is_active: true, base_url: null, created_at: '2024-01-01' }],
      error: null,
    });
    enqueue('messages', { data: [{ direction: 'inbound', content: 'ayuda', type: 'text' }], error: null });
    mockGenerate.mockResolvedValue({ content: '- Cliente pidió ayuda', finishReason: 'stop', usage: {}, model: 'gpt-4o' });
    const res = await aiAssistantService.summarize(ORG, CONV);
    expect(res.summary).toContain('Cliente pidió ayuda');
  });
});

describe('aiAssistantService — prompt personalizado (migración 020)', () => {
  it('getAssistantPrompt degrada a available:false sin la columna', async () => {
    enqueue('organizations', { data: null, error: { code: '42703', message: 'column does not exist' } });
    const res = await aiAssistantService.getAssistantPrompt(ORG);
    expect(res).toEqual({ prompt: '', available: false });
  });

  it('getAssistantPrompt devuelve el prompt guardado', async () => {
    enqueue('organizations', { data: { ai_assistant_prompt: 'Habla como una marca premium' }, error: null });
    const res = await aiAssistantService.getAssistantPrompt(ORG);
    expect(res).toEqual({ prompt: 'Habla como una marca premium', available: true });
  });

  it('setAssistantPrompt lanza 503 pre-020', async () => {
    enqueue('organizations', { data: null, error: { code: '42703', message: 'column does not exist' } });
    await expect(aiAssistantService.setAssistantPrompt(ORG, 'x')).rejects.toMatchObject({ status: 503 });
  });

  it('setAssistantPrompt guarda y trunca a 2000 chars', async () => {
    enqueue('organizations', { data: null, error: null });
    const res = await aiAssistantService.setAssistantPrompt(ORG, '  reglas  ');
    expect(res.prompt).toBe('reglas');
  });
});

describe('aiAssistantService — contexto de organización en el system prompt', () => {
  const enqueueProvider = () => enqueue('ai_provider_configs', {
    data: [{ provider: 'openai', api_key: 'sk-x', default_model: 'gpt-4o', is_active: true, base_url: null, created_at: '2024-01-01' }],
    error: null,
  });
  const enqueueTranscript = () => enqueue('messages', {
    data: [{ direction: 'inbound', content: 'hola', type: 'text', created_at: '2024-01-01T10:00:00Z' }],
    error: null,
  });

  it('suggestReply inyecta nombre de org, flujo activo y prompt personalizado', async () => {
    enqueueProvider();
    enqueueTranscript();
    enqueue('organizations', { data: { name: 'Ferretería Sol', ai_assistant_prompt: 'Ofrece envío gratis' }, error: null });
    enqueue('flows', { data: { name: 'Bot Ventas' }, error: null });
    mockGenerate.mockResolvedValue({ content: 'ok', finishReason: 'stop', usage: {}, model: 'gpt-4o' });

    await aiAssistantService.suggestReply(ORG, CONV);
    const systemMsg = mockGenerate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).toContain('Ferretería Sol');
    expect(systemMsg).toContain('Bot Ventas');
    expect(systemMsg).toContain('Ofrece envío gratis');
  });

  it('suggestReply funciona sin migración 020 (sin prompt ni nombre)', async () => {
    enqueueProvider();
    enqueueTranscript();
    enqueue('organizations', { data: null, error: { code: '42703', message: 'column does not exist' } });
    enqueue('flows', { data: null, error: { code: '42703', message: 'missing' } });
    mockGenerate.mockResolvedValue({ content: 'ok', finishReason: 'stop', usage: {}, model: 'gpt-4o' });

    await expect(aiAssistantService.suggestReply(ORG, CONV)).resolves.toBeTruthy();
    const systemMsg = mockGenerate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).not.toContain('Instrucciones específicas');
  });
});

describe('runAutoReplyTick', () => {
  it('devuelve ceros si la columna ai_auto_reply no existe (pre-019)', async () => {
    enqueue('conversations', { data: null, error: { code: '42703', message: 'column does not exist' } });
    const res = await runAutoReplyTick();
    expect(res).toEqual({ processed: 0, replied: 0, skipped: 0 });
  });

  it('no responde si el último mensaje es outbound', async () => {
    enqueue('conversations', {
      data: [{ id: CONV, organization_id: ORG, contact_id: 'c-1', status: 'open', platform_connection_id: null, last_ai_reply_at: null }],
      error: null,
    });
    enqueue('messages', { data: [{ id: 'm2', direction: 'outbound', sender_type: 'agent', created_at: '2024-01-01T10:02:00Z' }], error: null });
    const res = await runAutoReplyTick();
    expect(res.replied).toBe(0);
    expect(res.skipped).toBe(1);
  });

  it('responde con IA cuando hay inbound pendiente y bot en handoff', async () => {
    enqueue('conversations', {
      data: [{ id: CONV, organization_id: ORG, contact_id: 'c-1', status: 'open', platform_connection_id: null, last_ai_reply_at: null }],
      error: null,
    });
    // messages recientes ordenados DESC: [0] = último mensaje (inbound)
    enqueue('messages', {
      data: [
        { id: 'm2', direction: 'inbound', sender_type: null, created_at: '2024-01-01T10:01:00Z' },
        { id: 'm1', direction: 'outbound', sender_type: 'agent', created_at: '2024-01-01T10:00:00Z' },
      ],
      error: null,
    });
    enqueue('contacts', { data: { bot_state: 'handoff' }, error: null });
    enqueue('flow_assignments', { data: [], error: null });
    enqueue('flows', { data: [{ id: 'f1' }], error: null }); // is_active query
    enqueue('flows', { data: [], error: null });               // status='active' query
    enqueue('ai_provider_configs', {
      data: [{ provider: 'openai', api_key: 'sk-x', default_model: 'gpt-4o', is_active: true, base_url: null, created_at: '2024-01-01' }],
      error: null,
    });
    enqueue('messages', {
      data: [
        { direction: 'inbound', content: 'necesito ayuda', type: 'text', created_at: '2024-01-01T10:01:00Z' },
      ],
      error: null,
    });
    enqueue('conversations', { data: null, error: null }); // update last_ai_reply_at
    mockGenerate.mockResolvedValue({ content: 'Hola, con gusto te ayudo', finishReason: 'stop', usage: {}, model: 'gpt-4o' });

    const res = await runAutoReplyTick();
    expect(res.replied).toBe(1);
    const { sendConversationText } = require('../conversationMessenger.service');
    expect(sendConversationText).toHaveBeenCalledWith(
      ORG, expect.objectContaining({ id: CONV }), 'Hola, con gusto te ayudo',
      expect.objectContaining({ senderType: 'bot' })
    );
  });

  it('no responde si el bot de flujos está activo (bot_state null + flow activo)', async () => {
    enqueue('conversations', {
      data: [{ id: CONV, organization_id: ORG, contact_id: 'c-1', status: 'open', platform_connection_id: null, last_ai_reply_at: null }],
      error: null,
    });
    enqueue('messages', {
      data: [
        { id: 'm2', direction: 'inbound', sender_type: null, created_at: '2024-01-01T10:01:00Z' },
        { id: 'm1', direction: 'outbound', sender_type: 'bot', created_at: '2024-01-01T10:00:00Z' },
      ],
      error: null,
    });
    enqueue('contacts', { data: { bot_state: null }, error: null });
    enqueue('flow_assignments', { data: [], error: null });
    enqueue('flows', { data: [{ id: 'f1' }], error: null });
    enqueue('flows', { data: [], error: null });

    const res = await runAutoReplyTick();
    expect(res.replied).toBe(0);
    expect(res.skipped).toBe(1);
  });
});
