import { supabase } from '../../core/config/supabase';
import { getSlaStates, SlaConversationView } from '../sla/slaEngine.service';

/**
 * H4 — Cola de trabajo del agente ("Mi día").
 *
 * Agrega en una sola llamada las tres fuentes de trabajo personal:
 *  - Conversaciones SLA que requieren atención (motor H3, tiempo hábil).
 *  - Conversaciones abiertas asignadas al usuario.
 *  - Tareas propias pendientes/en curso (módulo H1).
 *  - Conversaciones abiertas sin asignar (solo si el usuario puede asignar).
 *
 * Todo se filtra por organization_id del contexto del request; userId viene
 * de la sesión autenticada. No confía en datos del frontend.
 */

const PRIORITY_RANK: Record<string, number> = { urgent: 3, high: 2, normal: 1, low: 0 };
const SLA_SEVERITY: Record<string, number> = { breached: 0, warning: 1, active: 2, paused: 3 };

const priorityRank = (p?: string | null) => PRIORITY_RANK[p || 'normal'] ?? 1;

const nextSlaRemaining = (sla?: SlaConversationView) => {
  const pending = [sla?.firstResponse, sla?.nextResponse, sla?.resolution]
    .filter((metric: any) => metric && !metric.done && metric.targetSeconds != null);
  return pending.length ? Math.min(...pending.map((metric: any) => metric.remainingSeconds ?? Infinity)) : null;
};

const contactName = (c: any): string => {
  const profile = c?.contacts?.profile_name;
  if (profile && profile !== 'Sin nombre') return profile;
  return c?.contacts?.phone_number || 'Desconocido';
};

const toConversationItem = (conv: any, sla?: SlaConversationView) => ({
  id: conv.id,
  contactName: contactName(conv),
  phone: conv.contacts?.phone_number || null,
  platform: conv.platform_type || null,
  priority: conv.priority || 'normal',
  department: conv.department || null,
  lastMessageAt: conv.last_message_at || conv.created_at || null,
  slaStatus: sla?.status || null,
  slaRemainingSeconds: nextSlaRemaining(sla),
  slaPaused: sla?.paused || false,
});

interface MessageContext {
  lastMsg: Map<string, { content: string | null; direction: string | null }>;
  unread: Map<string, number>;
  failed: boolean;
}

/**
 * Último mensaje + conteo de inbound no leídos por conversación (batch).
 * Misma lógica que el Inbox: inbound con status != 'read'.
 */
async function fetchMessageContext(orgId: string, convIds: string[]): Promise<MessageContext> {
  const lastMsg = new Map<string, { content: string | null; direction: string | null }>();
  const unread = new Map<string, number>();
  if (!convIds.length) return { lastMsg, unread, failed: false };

  const { data, error } = await supabase
    .from('messages')
    .select('conversation_id, content, direction, status, created_at')
    .eq('organization_id', orgId)
    .in('conversation_id', convIds)
    .order('created_at', { ascending: false })
    .limit(4000);

  if (error) {
    console.warn('[workqueue] message context failed:', error?.message || error);
    return { lastMsg, unread, failed: true };
  }
  for (const m of (data || []) as any[]) {
    if (!lastMsg.has(m.conversation_id)) {
      lastMsg.set(m.conversation_id, { content: m.content ?? null, direction: m.direction ?? null });
    }
    if (m.direction === 'inbound' && m.status !== 'read') {
      unread.set(m.conversation_id, (unread.get(m.conversation_id) || 0) + 1);
    }
  }
  return { lastMsg, unread, failed: false };
}

const MESSAGE_SNIPPET_MAX = 140;

const enrichWithMessages = (item: any, ctx: MessageContext) => {
  const last = ctx.lastMsg.get(item.id);
  const raw = typeof last?.content === 'string' ? last.content : '';
  const snippet = raw.startsWith('{') ? '[adjunto]' : raw.replace(/\s+/g, ' ').trim();
  const unreadCount = ctx.unread.get(item.id) || 0;
  // Leer un mensaje no significa que ya se haya respondido. Se resuelve cuando
  // el mensaje más reciente de la conversación es saliente.
  const needsReply = last?.direction === 'inbound';
  return {
    ...item,
    lastMessage: snippet ? snippet.slice(0, MESSAGE_SNIPPET_MAX) : null,
    lastMessageDirection: last?.direction || null,
    unreadCount,
    needsReply,
  };
};

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
};

export interface WorkQueueOptions {
  includeTasks?: boolean;
  includeUnassigned?: boolean;
}

export async function getMyWorkQueue(orgId: string, userId: string, opts: WorkQueueOptions = {}) {
  const includeTasks = opts.includeTasks !== false;
  const includeUnassigned = opts.includeUnassigned === true;

  // 1) Conversaciones abiertas asignadas al agente.
  const { data: convs, count: openConversationCount, error: convErr } = await supabase
    .from('conversations')
    .select('id, status, priority, platform_type, department, last_message_at, created_at, contacts(phone_number, profile_name)', { count: 'exact' })
    .eq('organization_id', orgId)
    .eq('assigned_to', userId)
    .eq('status', 'open')
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(100);

  if (convErr) throw convErr;
  const myConvs: any[] = convs || [];

  // 2) Estados SLA de esas conversaciones (tiempo hábil vía motor H3).
  let slaLoadError: string | null = null;
  const convIds = myConvs.map((c) => c.id);
  const slaStates = convIds.length
    ? await getSlaStates(orgId, convIds).catch((error) => {
      console.warn('[workqueue] SLA context failed:', error?.message || error);
      slaLoadError = 'No se pudo consultar el estado de los SLA.';
      return [] as SlaConversationView[];
    })
    : ([] as SlaConversationView[]);
  const slaByConv = new Map(slaStates.map((s) => [s.conversationId, s]));

  // Orden de la cola: severidad SLA primero, luego prioridad, luego actividad.
  const slaAttention = myConvs
    .map((c) => ({ conv: c, sla: slaByConv.get(c.id) }))
    .filter((x) => x.sla && ['active', 'warning', 'breached', 'paused'].includes(x.sla.status))
    .map((x) => ({
      ...toConversationItem(x.conv, x.sla),
      policyName: x.sla!.policyName,
      firstResponse: x.sla!.firstResponse,
      nextResponse: x.sla!.nextResponse,
      resolution: x.sla!.resolution,
      pauseReason: x.sla!.pauseReason,
    }))
    .sort((a: any, b: any) => {
      const sev = (SLA_SEVERITY[a.slaStatus] ?? 9) - (SLA_SEVERITY[b.slaStatus] ?? 9);
      if (sev !== 0) return sev;
      const rem = (nextSlaRemaining(a) ?? Infinity) - (nextSlaRemaining(b) ?? Infinity);
      if (rem !== 0) return rem;
      return priorityRank(b.priority) - priorityRank(a.priority);
    })
    .slice(0, 25);

  const conversations = myConvs
    .map((c) => toConversationItem(c, slaByConv.get(c.id)))
    .sort((a, b) => {
      const p = priorityRank(b.priority) - priorityRank(a.priority);
      if (p !== 0) return p;
      return new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime();
    });

  // 3) Tareas propias (pendientes / en curso), paginadas para que los KPIs
  //    cuenten todas aunque en la interfaz solo se muestren las 25 primeras.
  let tasks: any[] = [];
  let taskLoadError: string | null = null;
  if (includeTasks) {
    try {
      const taskRows: any[] = [];
      const taskPageSize = 500;
      for (let offset = 0; ; offset += taskPageSize) {
        const { data, error } = await supabase
          .from('organization_tasks')
          .select('id, title, status, priority, due_at, conversation_id, contact_id, created_at')
          .eq('organization_id', orgId)
          .is('deleted_at', null)
          .or(`assigned_to.eq.${userId},created_by.eq.${userId}`)
          .in('status', ['pending', 'in_progress'])
          .order('due_at', { ascending: true, nullsFirst: false })
          .range(offset, offset + taskPageSize - 1);
        if (error) throw error;
        taskRows.push(...(data || []));
        if (!data || data.length < taskPageSize) break;
      }
      tasks = taskRows.map((t: any) => {
        const due = t.due_at ? new Date(t.due_at) : null;
        const now = new Date();
        return {
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority || 'normal',
          dueAt: t.due_at || null,
          overdue: Boolean(due && due < now),
          dueToday: Boolean(due && due >= startOfToday() && due <= endOfToday()),
          conversationId: t.conversation_id || null,
          contactId: t.contact_id || null,
        };
      }).sort((a, b) => {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        if (a.dueToday !== b.dueToday) return a.dueToday ? -1 : 1;
        const ad = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
        const bd = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
        if (ad !== bd) return ad - bd;
        return priorityRank(b.priority) - priorityRank(a.priority);
      });
    } catch (e: any) {
      console.error('[workqueue] tasks query failed:', e?.message || e);
      tasks = [];
      taskLoadError = 'No se pudieron cargar las tareas.';
    }
  }

  // 4) Conversaciones abiertas sin asignar (solo para quien puede asignar).
  let unassigned: any[] = [];
  let unassignedCount = 0;
  let unassignedLoadError: string | null = null;
  if (includeUnassigned) {
    const { data, count, error } = await supabase
      .from('conversations')
      .select('id, priority, platform_type, last_message_at, created_at, contacts(phone_number, profile_name)', { count: 'exact' })
      .eq('organization_id', orgId)
      .eq('status', 'open')
      .is('assigned_to', null)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(10);
    if (!error) {
      unassignedCount = count ?? 0;
      unassigned = (data || []).map((c: any) => toConversationItem(c));
    } else {
      console.warn('[workqueue] unassigned conversations query failed:', error.message);
      unassignedLoadError = 'No se pudo cargar la cola sin asignar.';
    }
  }

  // 5) Contexto de mensajes (último mensaje + no leídos) para las
  //    conversaciones propias y las sin asignar — una sola query batch.
  const allConvIds = [...new Set([...convIds, ...unassigned.map((c: any) => c.id)])];
  const msgCtx = await fetchMessageContext(orgId, allConvIds);
  const sectionErrors = {
    ...(slaLoadError ? { sla: slaLoadError } : {}),
    ...(taskLoadError ? { tasks: taskLoadError } : {}),
    ...(unassignedLoadError ? { unassigned: unassignedLoadError } : {}),
    ...(msgCtx.failed ? { messages: 'No se pudo cargar el contexto de mensajes.' } : {}),
  };
  const enrichedSlaAttention = slaAttention.map((item: any) => enrichWithMessages(item, msgCtx));
  const enrichedConversations = conversations.map((item: any) => enrichWithMessages(item, msgCtx));
  const enrichedUnassigned = unassigned.map((item: any) => enrichWithMessages(item, msgCtx));

  // 6) Resumen agregado.
  const summary = {
    openConversations: openConversationCount ?? myConvs.length,
    unreadMessages: enrichedConversations.reduce((sum: number, c: any) => sum + (c.unreadCount || 0), 0),
    needsReply: enrichedConversations.filter((c: any) => c.needsReply).length,
    slaActive: slaStates.filter((s) => s.status === 'active').length,
    slaWarning: slaStates.filter((s) => s.status === 'warning').length,
    slaBreached: slaStates.filter((s) => s.status === 'breached').length,
    slaPaused: slaStates.filter((s) => s.status === 'paused').length,
    tasksPending: tasks.filter((t) => t.status === 'pending').length,
    tasksInProgress: tasks.filter((t) => t.status === 'in_progress').length,
    tasksOverdue: tasks.filter((t) => t.overdue).length,
    tasksDueToday: tasks.filter((t) => t.dueToday).length,
    unassignedOpen: unassignedCount,
  };

  return {
    generatedAt: new Date().toISOString(),
    summary,
    sectionErrors,
    slaAttention: enrichedSlaAttention,
    conversations: enrichedConversations.slice(0, 25),
    tasks: tasks.slice(0, 25),
    unassigned: enrichedUnassigned,
  };
}
