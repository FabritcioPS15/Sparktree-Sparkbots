import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';
import { LLMProviderInterface } from '../../ai/providers/base-provider.interface';
import { OpenAIProvider } from '../../ai/providers/openai.provider';
import { AnthropicProvider } from '../../ai/providers/anthropic.provider';
import { LLMMessage, LLMProvider } from '../../ai/types/ai.types';
import { sendConversationText, loadConversationForSend, SendMessageError } from './conversationMessenger.service';
import { aiAccessService, AiProviderAccessError, AiUsageLimitError, type AiProviderSource } from '../ai/aiAccess.service';

/**
 * H7 — Asistente de IA para conversaciones del Inbox.
 *
 * Funciones:
 *  - suggestReply: propone una respuesta según el contexto (no envía).
 *  - summarize: resume la conversación (no envía).
 *  - setAutoReply / getAutoReply: toggle por conversación (columna
 *    conversations.ai_auto_reply, migración 019).
 *  - runAutoReplyTick: worker periódico que responde con IA cuando la
 *    conversación tiene auto-reply activo y el bot de flujos está en pausa
 *    (bot_state='handoff') o no existe flujo activo para la organización.
 *
 * Los providers se leen de `platform_ai_provider_configs` (configuración
 * global administrada por super_admin). El contexto RAG sigue aislado por org.
 */

const MAX_TRANSCRIPT_MESSAGES = 40;
const MAX_TRANSCRIPT_CHARS = 12000;
const AUTO_REPLY_BATCH = 10;
const AUTO_REPLY_MIN_INTERVAL_MS = 20_000;

interface ProviderBundle {
  provider: LLMProviderInterface;
  providerName: string;
  model: string;
  source: AiProviderSource;
}

const orgContextCache = new Map<string, { ctx: OrgAssistantContext; at: number }>();
const ORG_CTX_TTL_MS = 60 * 1000;

/** Solo para tests: limpia los caches por org (providers y contexto). */
export function clearAiAssistantCache() {
  clearGlobalAiProviderCache();
  orgContextCache.clear();
}

export function clearGlobalAiProviderCache() {
  // Kept as a compatibility hook for provider administration routes.
}

async function getProviderForOrg(orgId: string, requestedProvider?: string): Promise<ProviderBundle | null> {
  // Resolve fresh configuration for every call. Provider/source changes and
  // superadmin quota switches must take effect immediately across instances.
  let bundle: ProviderBundle | null = null;
  const resolved = await aiAccessService.resolveProvider(orgId, requestedProvider);
  if (resolved) {
    const { providerName, config: llmConfig, source } = resolved;
    try {
      const provider = providerName === 'anthropic' ? new AnthropicProvider(llmConfig) : new OpenAIProvider(llmConfig);
      bundle = { provider, providerName, model: llmConfig.defaultModel, source };
    } catch (e) {
      console.error('[AIAssistant] No se pudo instanciar provider:', e);
      bundle = null;
    }
  }
  return bundle;
}

/** Transcript reciente → mensajes LLM (inbound=customer, outbound=assistant). */
async function buildTranscript(orgId: string, conversationId: string): Promise<LLMMessage[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('direction, content, type, sender_type, created_at')
    .eq('conversation_id', conversationId)
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false })
    .limit(MAX_TRANSCRIPT_MESSAGES);
  if (error) throw error;

  const rows = (data || []).slice().reverse();
  const messages: LLMMessage[] = [];
  let chars = 0;
  for (const m of rows as any[]) {
    const text = typeof m.content === 'string' ? m.content : '';
    // Los payloads JSON de media/ubicación se omiten: aportan ruido al LLM.
    if (!text || (text.startsWith('{') && m.type !== 'text')) continue;
    if (chars + text.length > MAX_TRANSCRIPT_CHARS) break;
    chars += text.length;
    if (m.direction === 'inbound') {
      messages.push({ role: 'user', content: text });
    } else if (m.direction === 'outbound') {
      // Respuestas del bot de flujos también son contexto válido de "assistant".
      messages.push({ role: 'assistant', content: text });
    }
  }
  return messages;
}

const SUGGEST_SYSTEM = [
  'Eres un agente de atención al cliente de una empresa. Responde en español,',
  'de forma clara, breve y profesional, como lo haría un agente humano por chat.',
  'No uses markdown ni emojis excesivos. Si falta información, haz una pregunta',
  'corta de aclaración. Responde SOLO con el texto del mensaje, sin comillas ni',
  'prefacios como "Respuesta:".',
].join(' ');

const SUMMARY_SYSTEM = [
  'Resume la siguiente conversación de atención al cliente en español.',
  'Incluye: motivo del contacto, puntos clave tratados, acuerdos o pendientes,',
  'y el estado actual. Máximo 120 palabras, en viñetas simples.',
].join(' ');

// ── Contexto de la organización (bot/flujo/persona) ──────────────────────────

interface OrgAssistantContext {
  orgName: string | null;
  customPrompt: string | null;
  activeFlowName: string | null;
}

/**
 * Contexto que alinea las respuestas de la IA con el negocio:
 * nombre de la organización, prompt personalizado (organizations.
 * ai_assistant_prompt, migración 020) y flujo de bots activo (tono del chatbot).
 */
async function getOrgAssistantContext(orgId: string): Promise<OrgAssistantContext> {
  const cached = orgContextCache.get(orgId);
  if (cached && Date.now() - cached.at < ORG_CTX_TTL_MS) return cached.ctx;

  const [orgRes, flowRes] = await Promise.all([
    supabase.from('organizations').select('*').eq('id', orgId).maybeSingle(),
    supabase
      .from('flows')
      .select('name')
      .eq('organization_id', orgId)
      .or('is_active.eq.true,status.eq.active')
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const org: any = orgRes.data || {};
  const ctx: OrgAssistantContext = {
    orgName: org.name || org.company_name || null,
    // Columna de la migración 020; undefined si aún no existe.
    customPrompt: typeof org.ai_assistant_prompt === 'string' && org.ai_assistant_prompt.trim()
      ? org.ai_assistant_prompt.trim().slice(0, 2000)
      : null,
    activeFlowName: (flowRes.data as any)?.name || null,
  };
  orgContextCache.set(orgId, { ctx, at: Date.now() });
  return ctx;
}

/**
 * Sistema completo para el LLM: instrucciones base + contexto del negocio.
 * Si hay flujo de bots activo se indica que la IA debe ser coherente con el
 * asistente virtual del negocio; el prompt personalizado manda sobre el resto.
 */
async function buildAssistantSystem(baseSystem: string, orgId: string): Promise<string> {
  const ctx = await getOrgAssistantContext(orgId);
  const parts = [baseSystem];
  if (ctx.orgName) parts.push(`La empresa se llama "${ctx.orgName}".`);
  if (ctx.activeFlowName) {
    parts.push(
      `La organización usa un chatbot de flujos llamado "${ctx.activeFlowName}". ` +
      'Mantén un tono y estilo consistentes con ese asistente virtual: si el flujo ' +
      'es formal usa registro formal; si es cercano y comercial, responde de forma ' +
      'cercana y orientada a la venta.'
    );
  }
  if (ctx.customPrompt) {
    parts.push(`Instrucciones específicas del negocio para ti: ${ctx.customPrompt}`);
  }
  return parts.join(' ');
}

async function complete(orgId: string, system: string, messages: LLMMessage[], maxTokens: number): Promise<{ text: string; provider: string; model: string }> {
  const bundle = await getProviderForOrg(orgId);
  if (!bundle) throw new SendMessageError(503, 'No hay un proveedor de IA disponible para esta organización');
  const requestMessages = [{ role: 'system' as const, content: system }, ...messages];
  const reserveEstimate = Math.ceil(requestMessages.reduce((sum, item) => sum + item.content.length, 0) / 3) + maxTokens;
  let reserved = 0;
  try {
    if (bundle.source === 'platform') {
      try { reserved = await aiAccessService.reservePlatformTokens(orgId, reserveEstimate); }
      catch (error) {
        if (error instanceof AiUsageLimitError) throw new SendMessageError(402, error.message);
        if (error instanceof AiProviderAccessError) throw new SendMessageError(403, error.message);
        throw error;
      }
    }
    const response = await bundle.provider.generateCompletion({
      provider: bundle.providerName as LLMProvider,
      model: bundle.model,
      messages: requestMessages,
      temperature: 0.6,
      maxTokens,
    });
    if (reserved) {
      const actual = response.usage?.totalTokens || Math.ceil((requestMessages.reduce((sum, item) => sum + item.content.length, 0) + response.content.length) / 3);
      await aiAccessService.settlePlatformTokens(orgId, reserved, actual);
    }
    return { text: response.content.trim(), provider: bundle.providerName, model: bundle.model };
  } catch (error) {
    if (reserved) {
      try { await aiAccessService.settlePlatformTokens(orgId, reserved, 0); }
      catch (settlementError) { console.error('[AIAssistant] No se pudo liberar la reserva de tokens:', settlementError); }
    }
    throw error;
  }
}

/**
 * Generación de texto genérico para la org (insights, resúmenes, etc.).
 * Reutiliza la resolución de provider de platform_ai_provider_configs. Devuelve null
 * si la org no tiene provider configurado o la llamada falla.
 */
export async function generateOrgText(
  orgId: string,
  system: string,
  user: string,
  maxTokens = 600,
  temperature = 0.5,
  options?: { provider?: string; model?: string }
): Promise<{ text: string; provider: string; model: string } | null> {
  try {
    const bundle = await getProviderForOrg(orgId, options?.provider);
    if (!bundle) return null;
    const selectedModel = options?.model || bundle.model;
    const messages: LLMMessage[] = [{ role: 'user', content: user }];
    const requestMessages = [{ role: 'system' as const, content: system }, ...messages];
    const reserveEstimate = Math.ceil(requestMessages.reduce((sum, item) => sum + item.content.length, 0) / 3) + maxTokens;
    let reserved = 0;
    try {
      if (bundle.source === 'platform') {
        try { reserved = await aiAccessService.reservePlatformTokens(orgId, reserveEstimate); }
        catch (error) {
          if (error instanceof AiUsageLimitError) throw new SendMessageError(402, error.message);
          if (error instanceof AiProviderAccessError) throw new SendMessageError(403, error.message);
          throw error;
        }
      }
      const response = await bundle.provider.generateCompletion({ provider: bundle.providerName as LLMProvider, model: selectedModel, messages: requestMessages, temperature, maxTokens });
      if (reserved) {
        const actual = response.usage?.totalTokens || Math.ceil((requestMessages.reduce((sum, item) => sum + item.content.length, 0) + response.content.length) / 3);
        await aiAccessService.settlePlatformTokens(orgId, reserved, actual);
      }
      const text = response.content.trim();
      return text ? { text, provider: bundle.providerName, model: selectedModel } : null;
    } catch (error) {
      if (reserved) {
        try { await aiAccessService.settlePlatformTokens(orgId, reserved, 0); }
        catch (settlementError) { console.error('[AIAssistant] No se pudo liberar la reserva de tokens:', settlementError); }
      }
      if (error instanceof SendMessageError) throw error;
      throw error;
    }
  } catch (e: any) {
    if (e instanceof SendMessageError && e.status === 402) throw e;
    console.warn('[AIAssistant] generateOrgText falló:', e?.message);
    return null;
  }
}

export const aiAssistantService = {
  async isAvailable(orgId: string): Promise<boolean> {
    return (await getProviderForOrg(orgId)) !== null;
  },

  async suggestReply(orgId: string, conversationId: string) {
    const conversation = await loadConversationForSend(orgId, conversationId);
    if (!conversation) throw new SendMessageError(404, 'Conversación no encontrada');
    const transcript = await buildTranscript(orgId, conversationId);
    if (transcript.length === 0) throw new SendMessageError(400, 'La conversación no tiene mensajes');
    const system = await buildAssistantSystem(SUGGEST_SYSTEM, orgId);
    const result = await complete(orgId, system, transcript, 350);
    return { suggestion: result.text, provider: result.provider, model: result.model };
  },

  async summarize(orgId: string, conversationId: string) {
    const conversation = await loadConversationForSend(orgId, conversationId);
    if (!conversation) throw new SendMessageError(404, 'Conversación no encontrada');
    const transcript = await buildTranscript(orgId, conversationId);
    if (transcript.length === 0) throw new SendMessageError(400, 'La conversación no tiene mensajes');
    const system = await buildAssistantSystem(SUMMARY_SYSTEM, orgId);
    const result = await complete(orgId, system, transcript, 400);
    return { summary: result.text, provider: result.provider, model: result.model };
  },

  /** Prompt personalizado del asistente (organizations.ai_assistant_prompt, migración 020). */
  async getAssistantPrompt(orgId: string) {
    const { data, error } = await supabase
      .from('organizations')
      .select('ai_assistant_prompt')
      .eq('id', orgId)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error) || error.code === '42703' || error.code === 'PGRST204') {
        return { prompt: '', available: false };
      }
      throw error;
    }
    return { prompt: (data as any)?.ai_assistant_prompt || '', available: true };
  },

  async setAssistantPrompt(orgId: string, prompt: string) {
    const clean = typeof prompt === 'string' ? prompt.trim().slice(0, 2000) : '';
    const { error } = await supabase
      .from('organizations')
      .update({ ai_assistant_prompt: clean || null })
      .eq('id', orgId);
    if (error) {
      if (isMissingRelation(error) || error.code === '42703' || error.code === 'PGRST204') {
        throw new SendMessageError(503, 'Las instrucciones personalizadas requieren la migración 020');
      }
      throw error;
    }
    orgContextCache.delete(orgId);
    return { prompt: clean };
  },

  /** Estado del toggle de auto-respuesta IA (columna migración 019). */
  async getAutoReply(orgId: string, conversationId: string) {
    const { data, error } = await supabase
      .from('conversations')
      .select('ai_auto_reply')
      .eq('id', conversationId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error) || error.code === '42703' || error.code === 'PGRST204') {
        return { enabled: false, available: false };
      }
      throw error;
    }
    if (!data) throw new SendMessageError(404, 'Conversación no encontrada');
    return { enabled: !!(data as any).ai_auto_reply, available: true };
  },

  async setAutoReply(orgId: string, conversationId: string, enabled: boolean, userId?: string | null) {
    const { data, error } = await supabase
      .from('conversations')
      .update({ ai_auto_reply: !!enabled, ai_auto_reply_updated_by: userId || null, ai_auto_reply_updated_at: new Date().toISOString() })
      .eq('id', conversationId)
      .eq('organization_id', orgId)
      .select('id')
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error) || error.code === '42703' || error.code === 'PGRST204') {
        throw new SendMessageError(503, 'La función de auto-respuesta IA requiere la migración 019');
      }
      throw error;
    }
    if (!data) throw new SendMessageError(404, 'Conversación no encontrada');
    return { enabled: !!enabled };
  },
};

// ── Auto-respuesta IA (worker) ────────────────────────────────────────────────

/** ¿La org tiene algún flujo de bot activo (org-level o asignado a la conexión)? */
async function orgHasActiveFlow(orgId: string, connectionId?: string | null): Promise<boolean> {
  if (connectionId) {
    const { data: assignments } = await supabase
      .from('flow_assignments')
      .select('id')
      .eq('whatsapp_connection_id', connectionId)
      .eq('is_active', true)
      .limit(1);
    if (assignments && assignments.length > 0) return true;
  }
  const [a, b] = await Promise.all([
    supabase.from('flows').select('id').eq('organization_id', orgId).eq('is_active', true).limit(1),
    supabase.from('flows').select('id').eq('organization_id', orgId).eq('status', 'active').limit(1),
  ]);
  return ((a.data?.length || 0) + (b.data?.length || 0)) > 0;
}

interface AutoReplyCandidate {
  id: string;
  organization_id: string;
  contact_id: string | null;
  status: string;
  platform_connection_id: string | null;
  whatsapp_connection_id?: string | null;
  last_ai_reply_at?: string | null;
}

/**
 * Un tick del scheduler de auto-respuesta. Idempotente: solo responde si el
 * último mensaje de la conversación es inbound y no se respondió aún.
 */
export async function runAutoReplyTick(): Promise<{ processed: number; replied: number; skipped: number }> {
  const { data: candidates, error } = await supabase
    .from('conversations')
    .select('id, organization_id, contact_id, status, platform_connection_id, whatsapp_connection_id, last_ai_reply_at')
    .eq('ai_auto_reply', true)
    .eq('status', 'open')
    .order('last_message_at', { ascending: true })
    .limit(AUTO_REPLY_BATCH * 3);

  if (error) {
    if (isMissingRelation(error) || error.code === '42703' || error.code === 'PGRST204') {
      return { processed: 0, replied: 0, skipped: 0 }; // pre-019: nada que hacer
    }
    throw error;
  }
  if (!candidates || candidates.length === 0) return { processed: 0, replied: 0, skipped: 0 };

  let replied = 0;
  let skipped = 0;
  let processed = 0;

  for (const conv of (candidates as AutoReplyCandidate[])) {
    if (replied >= AUTO_REPLY_BATCH) break;
    processed++;
    try {
      // Últimos 2 mensajes: si el más reciente NO es inbound, ya hay respuesta.
      const { data: recent } = await supabase
        .from('messages')
        .select('id, direction, sender_type, created_at')
        .eq('conversation_id', conv.id)
        .eq('organization_id', conv.organization_id)
        .order('created_at', { ascending: false })
        .limit(2);
      const last = recent?.[0];
      if (!last || last.direction !== 'inbound') { skipped++; continue; }

      // Anti-spam: no responder dos veces al mismo mensaje ni antes del intervalo.
      const second = recent?.[1];
      if (second && second.direction === 'outbound' && second.sender_type === 'bot'
        && second.created_at && last.created_at
        && new Date(second.created_at).getTime() >= new Date(last.created_at).getTime()) {
        skipped++; continue;
      }
      if (conv.last_ai_reply_at && Date.now() - new Date(conv.last_ai_reply_at).getTime() < AUTO_REPLY_MIN_INTERVAL_MS) {
        skipped++; continue;
      }

      // El bot de flujos tiene prioridad salvo que esté en handoff o no exista flujo.
      let botState: string | null = null;
      if (conv.contact_id) {
        const { data: contact } = await supabase
          .from('contacts')
          .select('bot_state')
          .eq('id', conv.contact_id)
          .maybeSingle();
        botState = (contact as any)?.bot_state ?? null;
      }
      const flowActive = await orgHasActiveFlow(conv.organization_id, conv.platform_connection_id || conv.whatsapp_connection_id || null);
      // La IA solo responde cuando el bot está realmente en pausa para humano
      // (handoff) o cuando no hay ningún flujo activo que lo atienda. Estados
      // capture_/confirmation_/handoff_offer_ significan bot esperando input.
      const botSilent = botState === 'handoff' || (!flowActive && !botState);
      if (!botSilent) { skipped++; continue; }

      // Generar y enviar.
      const conversation = await loadConversationForSend(conv.organization_id, conv.id);
      if (!conversation) { skipped++; continue; }
      const transcript = await buildTranscript(conv.organization_id, conv.id);
      if (transcript.length === 0) { skipped++; continue; }
      const autoSystem = await buildAssistantSystem(
        SUGGEST_SYSTEM + ' Respondes como el agente de IA de la empresa: si el cliente pide hablar con una persona o es un tema complejo, ofrécele que un agente humano le contactará.',
        conv.organization_id
      );
      const result = await complete(conv.organization_id, autoSystem, transcript, 350);
      if (!result.text) { skipped++; continue; }

      await sendConversationText(conv.organization_id, conversation, result.text, {
        sentBy: null,
        senderType: 'bot',
        dedupeKey: `ai-autoreply:${last.id}`,
      });
      await supabase
        .from('conversations')
        .update({ last_ai_reply_at: new Date().toISOString() })
        .eq('id', conv.id)
        .eq('organization_id', conv.organization_id);
      replied++;
    } catch (e: any) {
      console.warn(`[AIAssistant] auto-reply falló para ${conv.id}:`, e?.message);
      skipped++;
    }
  }

  return { processed, replied, skipped };
}

let autoReplyTimer: NodeJS.Timeout | null = null;

/** Scheduler in-process (mismo patrón que SLA/reminders). */
export function startAiAutoReplyScheduler(intervalMs = 30_000) {
  if (autoReplyTimer) return;
  autoReplyTimer = setInterval(() => {
    runAutoReplyTick().catch((e) => console.error('[AIAssistant] tick error:', e?.message));
  }, intervalMs);
  autoReplyTimer.unref?.();
  console.log('[AIAssistant] ⏰ Scheduler de auto-respuesta iniciado (cada 30s)');
}
