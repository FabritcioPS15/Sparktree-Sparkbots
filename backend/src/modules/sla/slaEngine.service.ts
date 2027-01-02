import { supabase } from '../../core/config/supabase';
import { notificationService } from '../notifications/notification.service';
import { slaPoliciesService, SlaPolicy } from './slaPolicies.service';
import {
  OrgSchedule, getOrgSchedule, isBusinessTime,
  computeDueAt, elapsedBusinessSeconds,
} from './businessHours.service';
import { isMissingRelation } from '../../access/membership';

/**
 * Motor SLA.
 *
 * Decisiones de diseño:
 *  - conversation_sla UNIQUE(conversation_id) guarda el ciclo VIGENTE.
 *    Al reabrir una conversación el ciclo se archiva en sla_cycles y se crea
 *    uno nuevo (cycle+1) → el historial nunca se sobrescribe.
 *  - Resolución = status 'closed' o 'archived' (los únicos estados finales
 *    que usa Inbox hoy). 'resolved'/'bot_handled' del modelo legacy no se
 *    usan en el esquema actual.
 *  - Primera respuesta = primer mensaje OUTBOUND cuyo sender_type no sea
 *    'bot' ni 'system' (NULL legacy = agente). Los mensajes del bot
 *    (flow-core) se marcan 'bot' en el insert.
 *  - Respuesta posterior = último inbound → siguiente outbound humano.
 *  - Tiempos: business_hours_mode 'business' descuenta pausas y solo cuenta
 *    tiempo laboral; 'calendar' cuenta wall-clock.
 *  - Pausas: manuales (endpoint) + automáticas por política
 *    (outside_business_hours, waiting_customer). Las automáticas se cierran
 *    solas cuando la condición desaparece; las manuales solo por resume.
 *  - Notificaciones idempotentes vía dedupeKey por ciclo.
 */

export type SlaStatus = 'active' | 'warning' | 'breached' | 'paused' | 'completed' | 'cancelled';

export interface ConversationSlaRow {
  id: string;
  organization_id: string;
  conversation_id: string;
  policy_id: string | null;
  cycle: number;
  status: SlaStatus;
  cycle_started_at: string;
  first_response_at: string | null;
  first_response_due_at: string | null;
  next_response_due_at: string | null;
  resolution_due_at: string | null;
  resolved_at: string | null;
  paused_at: string | null;
  paused_reason: string | null;
  paused_seconds: number;
  warning_notified_at: string | null;
  breached_notified_at: string | null;
  escalated_at: string | null;
}

const RESOLVED_STATUSES = new Set(['closed', 'archived']);
const HUMAN_EXCLUDED_SENDERS = new Set(['bot', 'system']);
const AUTO_PAUSE_REASONS = new Set(['outside_business_hours', 'waiting_customer']);

const missing = (e: any) => isMissingRelation(e);

interface Ctx {
  schedule: OrgSchedule;
  policy: SlaPolicy | null;
  businessMode: boolean;
}

async function loadCtx(orgId: string, policyId: string | null): Promise<Ctx> {
  const schedule = await getOrgSchedule(orgId).catch(() => ({
    timezone: 'UTC', intervals: [], exceptions: [],
  } as OrgSchedule));
  let policy: SlaPolicy | null = null;
  if (policyId) {
    const { data } = await supabase.from('sla_policies')
      .select('*').eq('id', policyId).eq('organization_id', orgId).maybeSingle();
    policy = (data as SlaPolicy) || null;
  }
  return { schedule, policy, businessMode: policy?.business_hours_mode !== 'calendar' };
}

function isHumanOutbound(msg: any): boolean {
  return msg?.direction === 'outbound'
    && !HUMAN_EXCLUDED_SENDERS.has(String(msg.sender_type || 'agent'));
}

/** Pausa abierta más antigua que siga vigente, si la hay. */
async function openPause(slaId: string) {
  const { data } = await supabase.from('sla_pauses')
    .select('*').eq('conversation_sla_id', slaId).is('ended_at', null)
    .order('started_at', { ascending: true }).limit(1).maybeSingle();
  return data;
}

async function closePause(pauseId: string, endedAt: Date) {
  await supabase.from('sla_pauses')
    .update({ ended_at: endedAt.toISOString() })
    .eq('id', pauseId);
}

async function openAutoPause(
  orgId: string, convId: string, slaId: string, reason: string, at: Date,
) {
  await supabase.from('sla_pauses').insert({
    organization_id: orgId,
    conversation_id: convId,
    conversation_sla_id: slaId,
    started_at: at.toISOString(),
    reason,
  });
}

/**
 * Segundos de pausa acumulados (en la misma unidad que elapsedBusinessSeconds
 * del modo de la política) entre cycleStart y `now`.
 */
async function pausedSecondsFor(
  orgId: string, convId: string, slaId: string,
  ctx: Ctx, now: Date,
): Promise<{ total: number; closed: number }> {
  const { data: pauses, error } = await supabase.from('sla_pauses')
    .select('started_at, ended_at')
    .eq('conversation_id', convId)
    .eq('organization_id', orgId)
    .lte('started_at', now.toISOString())
    .or(`conversation_sla_id.is.null,conversation_sla_id.eq.${slaId}`);
  if (error || !pauses?.length) return { total: 0, closed: 0 };
  let total = 0;
  let closed = 0;
  for (const p of pauses) {
    const start = new Date(p.started_at);
    const end = p.ended_at ? new Date(p.ended_at) : now;
    if (end <= start) continue;
    const duration = elapsedBusinessSeconds(ctx.schedule, start, end, ctx.businessMode);
    total += duration;
    if (p.ended_at) closed += duration;
  }
  return { total, closed };
}

async function firstHumanResponseAt(orgId: string, convId: string, afterIso: string): Promise<Date | null> {
  // Escanea mensajes salientes en orden ascendente; el primero no-bot/system
  // es la primera respuesta humana del ciclo.
  const { data, error } = await supabase.from('messages')
    .select('sender_type, direction, created_at')
    .eq('organization_id', orgId)
    .eq('conversation_id', convId)
    .eq('direction', 'outbound')
    .gte('created_at', afterIso)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error || !data) return null;
  const hit = data.find(isHumanOutbound);
  return hit ? new Date(hit.created_at) : null;
}

async function lastInboundAt(orgId: string, convId: string): Promise<Date | null> {
  const { data } = await supabase.from('messages')
    .select('created_at')
    .eq('organization_id', orgId)
    .eq('conversation_id', convId)
    .eq('direction', 'inbound')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.created_at ? new Date(data.created_at) : null;
}

async function lastOutboundAt(orgId: string, convId: string): Promise<Date | null> {
  // Último outbound HUMANO (excluye bot/sistema): lo usa pause_waiting_customer.
  const { data } = await supabase.from('messages')
    .select('sender_type, created_at')
    .eq('organization_id', orgId)
    .eq('conversation_id', convId)
    .eq('direction', 'outbound')
    .order('created_at', { ascending: false })
    .limit(50);
  const human = (data || []).find(m => isHumanOutbound({ direction: 'outbound', sender_type: m.sender_type }));
  return human?.created_at ? new Date(human.created_at) : null;
}

interface MetricEval {
  key: 'first_response' | 'next_response' | 'resolution';
  targetSeconds: number | null;
  elapsedSeconds: number;
  pending: boolean;
  breached: boolean;
  dueAt: Date | null;
}

/**
 * Recalcula el estado de una conversación y persiste cambios.
 * Idempotente: se puede llamar tantas veces como sea necesario.
 */
export async function refreshConversationSla(orgId: string, conversationId: string): Promise<ConversationSlaRow | null> {
  const { data: sla } = await supabase.from('conversation_sla')
    .select('*').eq('conversation_id', conversationId).eq('organization_id', orgId).maybeSingle();
  if (!sla) return null;
  const row = sla as ConversationSlaRow;
  if (row.status === 'completed' || row.status === 'cancelled') return row;

  const [{ data: conv }, ctx] = await Promise.all([
    supabase.from('conversations')
      .select('id, status, priority, platform_type, department_id, assigned_to, created_at, resolved_at, status_changed_at, updated_at')
      .eq('id', conversationId).eq('organization_id', orgId).maybeSingle(),
    loadCtx(orgId, row.policy_id),
  ]);
  if (!conv) return row;

  const now = new Date();
  const cycleStart = new Date(row.cycle_started_at);

  // ---- resolución ----
  const isResolved = RESOLVED_STATUSES.has(String(conv.status));
  const resolvedAt = isResolved
    ? new Date(conv.resolved_at || conv.status_changed_at || conv.updated_at || now.toISOString())
    : null;

  // ---- primera respuesta humana ----
  let firstResponseAt: Date | null = row.first_response_at ? new Date(row.first_response_at) : null;
  if (!firstResponseAt) {
    firstResponseAt = await firstHumanResponseAt(orgId, conversationId, row.cycle_started_at);
  }

  // ---- último inbound / outbound (para respuesta posterior y waiting_customer) ----
  const [lastIn, lastOut] = await Promise.all([
    lastInboundAt(orgId, conversationId),
    lastOutboundAt(orgId, conversationId),
  ]);

  // ---- pausas ----
  const policy = ctx.policy;
  const openP = await openPause(row.id);

  // Auto-pausa: fuera de horario laboral
  const shouldPauseOutside = Boolean(policy?.pause_outside_business_hours)
    && ctx.businessMode
    && scheduleHasIntervals(ctx.schedule)
    && !isBusinessTime(ctx.schedule, now);
  // Auto-pausa: esperando al cliente (último mensaje fue del agente)
  const shouldPauseWaiting = Boolean(policy?.pause_waiting_customer)
    && Boolean(lastOut && (!lastIn || lastOut.getTime() > lastIn.getTime()));

  const isAutoOpen = openP && AUTO_PAUSE_REASONS.has(String(openP.reason));

  let pausedAt: Date | null = row.paused_at ? new Date(row.paused_at) : null;
  let pausedReason = row.paused_reason;

  if (openP) {
    pausedAt = new Date(openP.started_at);
    pausedReason = openP.reason;
    // Cerrar auto-pausa si su condición ya no aplica
    if (isAutoOpen) {
      const stillPaused = openP.reason === 'outside_business_hours' ? shouldPauseOutside : shouldPauseWaiting;
      if (!stillPaused) {
        await closePause(openP.id, now);
        openP.ended_at = now.toISOString();
        pausedAt = null; pausedReason = null;
      }
    }
  } else {
    // Abrir auto-pausa si corresponde (prioridad: fuera de horario > waiting)
    if (shouldPauseOutside) {
      await openAutoPause(orgId, conversationId, row.id, 'outside_business_hours', now);
      pausedAt = now; pausedReason = 'outside_business_hours';
    } else if (shouldPauseWaiting) {
      await openAutoPause(orgId, conversationId, row.id, 'waiting_customer', now);
      pausedAt = now; pausedReason = 'waiting_customer';
    }
  }

  // Si estaba marcada paused en la fila pero no hay pausa abierta → resincronizar
  if (!openP && pausedAt == null && row.paused_at) {
    pausedAt = null; pausedReason = null;
  }

  // ---- segundos de pausa acumulados ----
  const pauseTotals = await pausedSecondsFor(orgId, conversationId, row.id, ctx, now);
  const pausedSec = pauseTotals.total;
  const closedPausedSec = pauseTotals.closed;

  // ---- evaluación de métricas ----
  const businessSeconds = (from: Date, to: Date) =>
    elapsedBusinessSeconds(ctx.schedule, from, to, ctx.businessMode);

  const metrics: MetricEval[] = [];

  // 1) Primera respuesta
  const t1 = policy?.first_response_target_seconds ?? null;
  if (t1 != null) {
    const effElapsed = Math.max(0,
      businessSeconds(cycleStart, now) - pausedSec);
    metrics.push({
      key: 'first_response', targetSeconds: t1,
      elapsedSeconds: effElapsed,
      pending: !firstResponseAt,
      breached: !firstResponseAt && effElapsed > t1,
      dueAt: computeDueAt(ctx.schedule, cycleStart, t1 + pausedSec, ctx.businessMode),
    });
  }

  // 2) Respuesta posterior: desde el último inbound posterior a first_response.
  //    Pendiente solo si después de ese inbound no hubo respuesta humana.
  const t2 = policy?.next_response_target_seconds ?? null;
  if (t2 != null && firstResponseAt && lastIn && lastIn.getTime() > firstResponseAt.getTime()) {
    const answeredByHuman = lastOut && lastOut.getTime() > lastIn.getTime()
      ? await lastHumanOutboundAfter(orgId, conversationId, lastIn)
      : false;
    if (!answeredByHuman) {
      const effElapsed = Math.max(0, businessSeconds(lastIn, now) - pausedSec);
      metrics.push({
        key: 'next_response', targetSeconds: t2,
        elapsedSeconds: effElapsed,
        pending: true,
        breached: effElapsed > t2,
        dueAt: computeDueAt(ctx.schedule, lastIn, t2 + pausedSec, ctx.businessMode),
      });
    }
  }

  // 3) Resolución
  const t3 = policy?.resolution_target_seconds ?? null;
  if (t3 != null) {
    const effElapsed = Math.max(0, businessSeconds(cycleStart, resolvedAt || now) - pausedSec);
    metrics.push({
      key: 'resolution', targetSeconds: t3,
      elapsedSeconds: effElapsed,
      pending: !isResolved,
      breached: !isResolved && effElapsed > t3,
      dueAt: computeDueAt(ctx.schedule, cycleStart, t3 + pausedSec, ctx.businessMode),
    });
  }

  // ---- estado derivado ----
  let status: SlaStatus;
  if (isResolved) status = 'completed';
  else if (pausedAt) status = 'paused';
  else if (metrics.some(m => m.pending && m.breached)) status = 'breached';
  else {
    const warnPct = policy?.warning_threshold_percent ?? 80;
    const nearBreach = metrics.some(m => m.pending && m.targetSeconds
      && m.elapsedSeconds >= (m.targetSeconds * warnPct) / 100);
    status = nearBreach ? 'warning' : 'active';
  }

  // ---- persistir ----
  const updates: Record<string, any> = {
    status,
    first_response_at: firstResponseAt?.toISOString() || row.first_response_at,
    first_response_due_at: metrics.find(m => m.key === 'first_response')?.dueAt?.toISOString() || row.first_response_due_at,
    next_response_due_at: metrics.find(m => m.key === 'next_response')?.dueAt?.toISOString() || row.next_response_due_at,
    resolution_due_at: metrics.find(m => m.key === 'resolution')?.dueAt?.toISOString() || row.resolution_due_at,
    resolved_at: resolvedAt?.toISOString() || null,
    paused_at: pausedAt?.toISOString() || null,
    paused_reason: pausedReason || null,
    // This column stores closed pauses only; an active pause is calculated
    // separately from paused_at / sla_pauses when rendering the current state.
    paused_seconds: Math.round(closedPausedSec),
    updated_at: now.toISOString(),
  };
  const { error: upErr } = await supabase.from('conversation_sla')
    .update(updates).eq('id', row.id);
  if (upErr && !missing(upErr)) console.error('[SLA] update failed:', upErr.message);

  const updated = { ...row, ...updates } as ConversationSlaRow;

  // ---- notificaciones idempotentes ----
  await maybeNotify(orgId, updated, conv, metrics, policy, now).catch(err =>
    console.error('[SLA] notify failed:', err?.message || err));

  return updated;
}

function scheduleHasIntervals(schedule: OrgSchedule): boolean {
  return schedule.intervals.length > 0;
}

async function lastHumanOutboundAfter(orgId: string, convId: string, after: Date): Promise<boolean> {
  const { data } = await supabase.from('messages')
    .select('sender_type')
    .eq('organization_id', orgId)
    .eq('conversation_id', convId)
    .eq('direction', 'outbound')
    .gt('created_at', after.toISOString())
    .order('created_at', { ascending: false })
    .limit(50);
  if (!data?.length) return false;
  // Buscar el más reciente que sea humano
  return data.some(m => isHumanOutbound({ direction: 'outbound', sender_type: m.sender_type }));
}

async function maybeNotify(
  orgId: string, row: ConversationSlaRow, conv: any,
  metrics: MetricEval[], policy: SlaPolicy | null, now: Date,
) {
  if (row.status === 'completed' || row.status === 'cancelled') return;

  const breachedPending = metrics.filter(m => m.pending && m.breached);
  const convLabel = `Conversación ${String(conv.id).slice(0, 8)}`;

  const agentAudience = conv.assigned_to ? { userIds: [conv.assigned_to] } : { roles: ['admin', 'staff'] as any };

  // Advertencia: una sola vez por ciclo cuando cruza el umbral
  if (row.status === 'warning' && !row.warning_notified_at) {
    const pending = metrics.filter(m => m.pending);
    const worst = pending.sort((a, b) =>
      (b.targetSeconds ? b.elapsedSeconds / b.targetSeconds : 0)
      - (a.targetSeconds ? a.elapsedSeconds / a.targetSeconds : 0))[0];
    if (worst) {
      try {
        await notificationService.publish(orgId, 'system', {
          category: 'sla',
          severity: 'warning',
          scope: 'user',
          title: 'SLA próximo a vencer',
          message: `${convLabel}: ${metricLabel(worst.key)} al ${Math.round((worst.elapsedSeconds / (worst.targetSeconds || 1)) * 100)}% del objetivo.`,
          dedupeKey: `sla:warn:${row.id}:${row.cycle}`,
          audience: agentAudience,
          action: { label: 'Abrir conversación', path: '/inbox?conversation=' + conv.id },
        });
        await supabase.from('conversation_sla')
          .update({ warning_notified_at: now.toISOString() }).eq('id', row.id);
        row.warning_notified_at = now.toISOString();
      } catch (e: any) {
        console.warn('[SLA] warning notification failed:', e?.message);
      }
    }
  }

  // Incumplimiento: una vez por ciclo
  if (breachedPending.length > 0 && !row.breached_notified_at) {
    const labels = breachedPending.map(m => metricLabel(m.key)).join(', ');
    try {
      await notificationService.publish(orgId, 'system', {
        category: 'sla',
        severity: 'error',
        scope: 'user',
        title: 'SLA incumplido',
        message: `${convLabel}: se incumplió ${labels}.`,
        dedupeKey: `sla:breach:${row.id}:${row.cycle}`,
        audience: agentAudience,
        action: { label: 'Abrir conversación', path: '/inbox?conversation=' + conv.id },
      });
      await supabase.from('conversation_sla')
        .update({ breached_notified_at: now.toISOString() }).eq('id', row.id);
      row.breached_notified_at = now.toISOString();
    } catch (e: any) {
      console.warn('[SLA] breach notification failed:', e?.message);
    }
  }

  // Escalamiento: una vez por ciclo, a supervisores
  const breachesBeforeEscalation = Number(policy?.escalation_config?.breachesBeforeEscalation ?? 1);
  const totalBreaches = breachedPending.length;
  if (totalBreaches >= breachesBeforeEscalation && !row.escalated_at) {
    try {
      await notificationService.publish(orgId, 'system', {
        category: 'sla',
        severity: 'error',
        scope: 'organization',
        title: 'Escalamiento SLA',
        message: `${convLabel} requiere escalamiento: ${labels(breachedPending)}.`,
        dedupeKey: `sla:escalate:${row.id}:${row.cycle}`,
        audience: {
          roles: (policy?.escalation_config?.notifyRoles as any[])?.length
            ? policy!.escalation_config.notifyRoles
            : ['admin', 'staff'],
        },
        action: { label: 'Abrir conversación', path: '/inbox?conversation=' + conv.id },
      });
      await supabase.from('conversation_sla')
        .update({ escalated_at: now.toISOString() }).eq('id', row.id);
      row.escalated_at = now.toISOString();
    } catch (e: any) {
      console.warn('[SLA] escalation notification failed:', e?.message);
    }
  }
}

function metricLabel(key: string): string {
  switch (key) {
    case 'first_response': return 'primera respuesta';
    case 'next_response': return 'respuesta posterior';
    case 'resolution': return 'resolución';
    default: return key;
  }
}
function labels(metrics: MetricEval[]): string {
  return metrics.map(m => metricLabel(m.key)).join(', ');
}

// ===================== API del engine =====================

/**
 * Crea el ciclo SLA de una conversación si no existe y hay política aplicable.
 * Devuelve la fila o null si no aplica SLA.
 */
export async function ensureCycle(orgId: string, conv: any): Promise<ConversationSlaRow | null> {
  const { data: existing } = await supabase.from('conversation_sla')
    .select('*').eq('conversation_id', conv.id).eq('organization_id', orgId).maybeSingle();
  if (existing) return existing as ConversationSlaRow;

  // Conversaciones ya cerradas no inician ciclo retroactivo
  if (RESOLVED_STATUSES.has(String(conv.status))) return null;

  const policy = await slaPoliciesService.findMatchingPolicy(orgId, {
    channel: conv.platform_type,
    departmentId: conv.department_id,
    conversationPriority: conv.priority,
  });
  if (!policy) return null;

  const cycleStart = conv.created_at ? new Date(conv.created_at) : new Date();
  const ctx = await loadCtx(orgId, policy.id);
  const now = new Date();

  const insert = {
    organization_id: orgId,
    conversation_id: conv.id,
    policy_id: policy.id,
    cycle: 1,
    status: 'active' as SlaStatus,
    cycle_started_at: cycleStart.toISOString(),
    first_response_due_at: policy.first_response_target_seconds != null
      ? computeDueAt(ctx.schedule, cycleStart, policy.first_response_target_seconds, ctx.businessMode)?.toISOString() || null
      : null,
    resolution_due_at: policy.resolution_target_seconds != null
      ? computeDueAt(ctx.schedule, cycleStart, policy.resolution_target_seconds, ctx.businessMode)?.toISOString() || null
      : null,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  };
  const { data, error } = await supabase.from('conversation_sla')
    .insert(insert).select().single();
  if (error) {
    if (missing(error)) return null;
    // UNIQUE(conversation_id): otro proceso la creó → re-leer
    if (error.code === '23505') {
      const { data: again } = await supabase.from('conversation_sla')
        .select('*').eq('conversation_id', conv.id).eq('organization_id', orgId).maybeSingle();
      return (again as ConversationSlaRow) || null;
    }
    throw error;
  }
  return data as ConversationSlaRow;
}

/** Asegura ciclo y refresca — punto de entrada para hooks de mensajes/estado. */
export async function touchConversation(orgId: string, convId: string): Promise<void> {
  const { data: conv } = await supabase.from('conversations')
    .select('id, status, priority, platform_type, department_id, assigned_to, created_at, resolved_at, status_changed_at, updated_at')
    .eq('id', convId).eq('organization_id', orgId).maybeSingle();
  if (!conv) return;
  const sla = await ensureCycle(orgId, conv);
  if (sla) await refreshConversationSla(orgId, convId);
}

/** Hook: cambio de estado de conversación (Inbox). */
export async function onConversationStatusChange(
  orgId: string, convId: string, newStatus: string, oldStatus?: string,
): Promise<void> {
  try {
    const wasResolved = oldStatus ? RESOLVED_STATUSES.has(oldStatus) : false;
    const isOpen = newStatus === 'open';
    const isResolved = RESOLVED_STATUSES.has(newStatus);

    if (isResolved) {
      // Asegurar ciclo y marcar completado
      await touchConversation(orgId, convId);
      return;
    }

    if (isOpen && wasResolved) {
      // Reapertura → archivar ciclo y crear uno nuevo
      const { data: sla } = await supabase.from('conversation_sla')
        .select('*').eq('conversation_id', convId).eq('organization_id', orgId).maybeSingle();
      if (sla) {
        const row = sla as ConversationSlaRow;
        const ctx = await loadCtx(orgId, row.policy_id);
        const now = new Date();
        const pausedSec = (await pausedSecondsFor(orgId, convId, row.id, ctx, now)).total;
        const start = new Date(row.cycle_started_at);
        const mode = ctx.businessMode;
        const firstRespSec = row.first_response_at
          ? Math.max(0, elapsedBusinessSeconds(ctx.schedule, start, new Date(row.first_response_at), mode) - pausedSec)
          : null;
        const resSec = row.resolved_at
          ? Math.max(0, elapsedBusinessSeconds(ctx.schedule, start, new Date(row.resolved_at), mode) - pausedSec)
          : null;

        await supabase.from('sla_cycles').upsert({
          organization_id: orgId,
          conversation_id: convId,
          policy_id: row.policy_id,
          cycle: row.cycle,
          started_at: row.cycle_started_at,
          first_response_at: row.first_response_at,
          first_response_seconds: firstRespSec != null ? Math.round(firstRespSec) : null,
          resolved_at: row.resolved_at || now.toISOString(),
          resolution_seconds: resSec != null ? Math.round(resSec) : null,
          final_status: 'reopened',
          breached_first_response: Boolean(row.breached_notified_at && !row.first_response_at),
          breached_resolution: false,
          paused_seconds: Math.round(pausedSec),
        }, { onConflict: 'conversation_id,cycle' });

        // Cerrar pausas abiertas del ciclo anterior
        await supabase.from('sla_pauses')
          .update({ ended_at: now.toISOString() })
          .eq('conversation_sla_id', row.id).is('ended_at', null);

        // Nueva política puede aplicar tras reapertura
        const { data: conv } = await supabase.from('conversations')
          .select('id, status, priority, platform_type, department_id, assigned_to, created_at')
          .eq('id', convId).eq('organization_id', orgId).maybeSingle();
        const policy = conv ? await slaPoliciesService.findMatchingPolicy(orgId, {
          channel: conv.platform_type,
          departmentId: conv.department_id,
          conversationPriority: conv.priority,
        }) : null;

        await supabase.from('conversation_sla').update({
          cycle: row.cycle + 1,
          policy_id: policy?.id || row.policy_id,
          status: 'active',
          cycle_started_at: now.toISOString(),
          first_response_at: null,
          first_response_due_at: null,
          next_response_due_at: null,
          resolution_due_at: null,
          resolved_at: null,
          paused_at: null,
          paused_reason: null,
          paused_seconds: 0,
          warning_notified_at: null,
          breached_notified_at: null,
          escalated_at: null,
          updated_at: now.toISOString(),
        }).eq('id', row.id);
        return;
      }
    }

    // Cualquier otro cambio → refresh perezoso
    await touchConversation(orgId, convId);
  } catch (e: any) {
    console.error('[SLA] onConversationStatusChange failed:', e?.message || e);
  }
}

/** Hook: nuevo mensaje (inbound u outbound). Ligero: refresh del ciclo. */
export async function onConversationMessage(orgId: string, convId: string): Promise<void> {
  try {
    await touchConversation(orgId, convId);
  } catch (e: any) {
    console.error('[SLA] onConversationMessage failed:', e?.message || e);
  }
}

// ---------- pausas manuales ----------

export async function pauseConversation(
  orgId: string, convId: string, reason: string | undefined, userId: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const { data: sla } = await supabase.from('conversation_sla')
    .select('*').eq('conversation_id', convId).eq('organization_id', orgId).maybeSingle();
  if (!sla) return { ok: false, error: 'La conversación no tiene SLA activo' };
  const open = await openPause(sla.id);
  if (open) return { ok: true }; // ya pausada → idempotente
  const now = new Date();
  const { error } = await supabase.from('sla_pauses').insert({
    organization_id: orgId,
    conversation_id: convId,
    conversation_sla_id: sla.id,
    started_at: now.toISOString(),
    reason: reason || 'manual',
    paused_by: userId,
  });
  if (error) return { ok: false, error: error.message };
  await refreshConversationSla(orgId, convId);
  return { ok: true };
}

export async function resumeConversation(orgId: string, convId: string): Promise<{ ok: boolean; error?: string }> {
  const { data: sla } = await supabase.from('conversation_sla')
    .select('id').eq('conversation_id', convId).eq('organization_id', orgId).maybeSingle();
  if (!sla) return { ok: false, error: 'La conversación no tiene SLA activo' };
  const open = await openPause(sla.id);
  if (!open) return { ok: true }; // ya activa → idempotente
  await closePause(open.id, new Date());
  await refreshConversationSla(orgId, convId);
  return { ok: true };
}

// ---------- consultas ----------

export interface SlaConversationView {
  conversationId: string;
  slaId: string;
  cycle: number;
  status: SlaStatus;
  policyName: string | null;
  firstResponse: { targetSeconds: number | null; elapsedSeconds: number; remainingSeconds: number | null; breached: boolean; done: boolean };
  nextResponse: { targetSeconds: number | null; elapsedSeconds: number; remainingSeconds: number | null; breached: boolean; pending: boolean } | null;
  resolution: { targetSeconds: number | null; elapsedSeconds: number; remainingSeconds: number | null; breached: boolean; done: boolean };
  paused: boolean;
  pauseReason: string | null;
}

/** Estado SLA consolidado para el Inbox (batch por conversación). */
export async function getSlaStates(orgId: string, conversationIds?: string[]): Promise<SlaConversationView[]> {
  let q = supabase.from('conversation_sla')
    .select('*, sla_policies(name, first_response_target_seconds, next_response_target_seconds, resolution_target_seconds, warning_threshold_percent, business_hours_mode)')
    .eq('organization_id', orgId)
    .in('status', ['active', 'warning', 'breached', 'paused']);
  if (conversationIds?.length) q = q.in('conversation_id', conversationIds);
  const { data, error } = await q.limit(1000);
  if (error) {
    if (missing(error)) return [];
    throw error;
  }
  if (!data?.length) return [];

  const schedule = await getOrgSchedule(orgId).catch(() => null);
  const now = new Date();
  const rows = data as any[];
  const convIds = [...new Set(rows.map(row => row.conversation_id).filter(Boolean))];
  const [{ data: pauses, error: pauseError }, { data: messages, error: messageError }] = await Promise.all([
    supabase.from('sla_pauses')
      .select('conversation_id, conversation_sla_id, started_at, ended_at')
      .eq('organization_id', orgId)
      .in('conversation_id', convIds),
    supabase.from('messages')
      .select('conversation_id, direction, sender_type, created_at')
      .eq('organization_id', orgId)
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(10_000),
  ]);
  if (pauseError && !missing(pauseError)) throw pauseError;
  if (messageError && !missing(messageError)) throw messageError;

  const pausesByConversation = new Map<string, any[]>();
  for (const pause of pauses || []) {
    const list = pausesByConversation.get(pause.conversation_id) || [];
    list.push(pause);
    pausesByConversation.set(pause.conversation_id, list);
  }
  const messagesByConversation = new Map<string, { lastInbound: Date | null; lastHumanOutbound: Date | null }>();
  for (const message of messages || []) {
    const current = messagesByConversation.get(message.conversation_id) || { lastInbound: null, lastHumanOutbound: null };
    const timestamp = new Date(message.created_at);
    if (!Number.isFinite(timestamp.getTime())) continue;
    if (message.direction === 'inbound' && !current.lastInbound) current.lastInbound = timestamp;
    if (isHumanOutbound(message) && !current.lastHumanOutbound) current.lastHumanOutbound = timestamp;
    messagesByConversation.set(message.conversation_id, current);
  }

  const views: SlaConversationView[] = [];

  for (const row of rows) {
    const policy = row.sla_policies;
    const businessMode = policy?.business_hours_mode !== 'calendar';
    const sched = schedule || { timezone: 'UTC', intervals: [], exceptions: [] };
    const cycleStart = new Date(row.cycle_started_at);
    const relevantPauses = (pausesByConversation.get(row.conversation_id) || [])
      .filter(pause => !pause.conversation_sla_id || pause.conversation_sla_id === row.id);
    const pausedSecondsSince = (from: Date) => relevantPauses.reduce((total, pause) => {
      const start = new Date(pause.started_at);
      const end = pause.ended_at ? new Date(pause.ended_at) : now;
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return total;
      const clippedStart = start > from ? start : from;
      const clippedEnd = end < now ? end : now;
      if (clippedEnd <= clippedStart) return total;
      return total + elapsedBusinessSeconds(sched, clippedStart, clippedEnd, businessMode);
    }, 0);
    const elapsedSince = (from: Date) => Math.max(0,
      elapsedBusinessSeconds(sched, from, now, businessMode) - pausedSecondsSince(from));

    const mkMetric = (target: number | null | undefined, elapsed: number, done: boolean) => ({
      targetSeconds: target ?? null,
      elapsedSeconds: Math.round(elapsed),
      remainingSeconds: target != null ? Math.max(0, Math.round(target - elapsed)) : null,
      breached: !done && target != null && elapsed > target,
      done,
    });

    const firstDone = Boolean(row.first_response_at);
    const firstResponseAt = row.first_response_at ? new Date(row.first_response_at) : null;
    const latestMessages = messagesByConversation.get(row.conversation_id);
    const lastInbound = latestMessages?.lastInbound || null;
    const lastHumanOutbound = latestMessages?.lastHumanOutbound || null;
    const nextResponseTarget = policy?.next_response_target_seconds ?? null;
    const nextResponsePending = nextResponseTarget != null
      && Boolean(firstResponseAt && lastInbound && lastInbound > firstResponseAt
        && (!lastHumanOutbound || lastHumanOutbound <= lastInbound));
    const nextResponseElapsed = nextResponsePending && lastInbound ? elapsedSince(lastInbound) : 0;
    views.push({
      conversationId: row.conversation_id,
      slaId: row.id,
      cycle: row.cycle,
      status: row.status as SlaStatus,
      policyName: policy?.name || null,
      firstResponse: mkMetric(policy?.first_response_target_seconds, elapsedSince(cycleStart), firstDone),
      nextResponse: nextResponsePending ? {
        targetSeconds: nextResponseTarget,
        elapsedSeconds: Math.round(nextResponseElapsed),
        remainingSeconds: Math.max(0, Math.round(nextResponseTarget! - nextResponseElapsed)),
        breached: nextResponseElapsed > nextResponseTarget!,
        pending: true,
      } : null,
      resolution: mkMetric(
        policy?.resolution_target_seconds,
        elapsedSince(cycleStart),
        row.status === 'completed',
      ),
      paused: Boolean(row.paused_at),
      pauseReason: row.paused_reason || null,
    });
  }
  return views;
}

/** Detalle SLA de una conversación + historial de pausas y ciclos. */
export async function getConversationSlaDetail(orgId: string, convId: string) {
  const { data: sla } = await supabase.from('conversation_sla')
    .select('*, sla_policies(*)')
    .eq('conversation_id', convId).eq('organization_id', orgId).maybeSingle();
  const { data: pauses } = await supabase.from('sla_pauses')
    .select('*').eq('conversation_id', convId).eq('organization_id', orgId)
    .order('started_at', { ascending: false }).limit(50);
  const { data: cycles } = await supabase.from('sla_cycles')
    .select('*').eq('conversation_id', convId).eq('organization_id', orgId)
    .order('cycle', { ascending: false }).limit(50);
  return { current: sla || null, pauses: pauses || [], cycles: cycles || [] };
}

// ---------- worker ----------

/**
 * Evaluación periódica: refresca todas las conversaciones con SLA abierto
 * y crea ciclos para conversaciones abiertas recientes sin SLA.
 * Idempotente: refreshConversationSla deduplica notificaciones por ciclo.
 */
export async function evaluateAllSla(limit = 200): Promise<{ scanned: number; errors: number }> {
  let scanned = 0, errors = 0;

  // 1) Ciclos existentes no terminales
  const { data: open, error } = await supabase.from('conversation_sla')
    .select('organization_id, conversation_id')
    .in('status', ['active', 'warning', 'breached', 'paused'])
    .order('updated_at', { ascending: true })
    .limit(limit);
  if (error && !missing(error)) {
    console.error('[SLA] evaluateAll open query failed:', error.message);
    return { scanned, errors: errors + 1 };
  }
  if (error && missing(error)) return { scanned, errors };

  const seen = new Set<string>();
  for (const row of open || []) {
    const key = `${row.organization_id}:${row.conversation_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    scanned++;
    try {
      await refreshConversationSla(row.organization_id, row.conversation_id);
    } catch (e: any) {
      errors++;
      console.error(`[SLA] refresh ${row.conversation_id} failed:`, e?.message || e);
    }
  }

  // 2) Conversaciones abiertas sin ciclo SLA. Se revisan páginas en orden
  // estable, saltando las que ya tienen ciclo para no volver a escanear siempre
  // las primeras 200 conversaciones y dejar las antiguas sin SLA.
  const pageSize = 500;
  let offset = 0;
  let createdCycles = 0;
  while (createdCycles < limit) {
    const { data: convs, error: convError } = await supabase.from('conversations')
      .select('id, organization_id, status, priority, platform_type, department_id, assigned_to, created_at')
      .eq('status', 'open')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (convError) {
      errors++;
      console.error('[SLA] evaluateAll candidate query failed:', convError.message);
      break;
    }
    if (!convs?.length) break;

    const candidateIds = convs.map((conv: any) => conv.id);
    const { data: existingCycles, error: existingError } = await supabase.from('conversation_sla')
      .select('organization_id, conversation_id')
      .in('conversation_id', candidateIds);
    if (existingError) {
      if (!missing(existingError)) {
        errors++;
        console.error('[SLA] evaluateAll candidate cycle query failed:', existingError.message);
      }
      break;
    }
    const existingKeys = new Set((existingCycles || []).map((row: any) => `${row.organization_id}:${row.conversation_id}`));

    for (const conv of convs) {
      const key = `${conv.organization_id}:${conv.id}`;
      if (seen.has(key) || existingKeys.has(key)) continue;
      try {
        const sla = await ensureCycle(conv.organization_id, conv);
        if (sla) {
          seen.add(key);
          createdCycles++;
          scanned++;
          await refreshConversationSla(conv.organization_id, conv.id);
        }
      } catch (e: any) {
        errors++;
        console.error(`[SLA] ensureCycle ${conv.id} failed:`, e?.message || e);
      }
      if (createdCycles >= limit) break;
    }

    if (convs.length < pageSize || createdCycles >= limit) break;
    offset += pageSize;
  }

  return { scanned, errors };
}

let schedulerTimer: NodeJS.Timeout | null = null;
export function startSlaScheduler(intervalMs = 60_000): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    try {
      const res = await evaluateAllSla();
      if (res.scanned > 0) console.log(`[SLA] ⏱ Evaluación: ${res.scanned} conversaciones, ${res.errors} errores`);
    } catch (e: any) {
      console.error('[SLA] scheduler error:', e?.message || e);
    }
  }, intervalMs);
  schedulerTimer.unref?.();
  console.log(`[SLA] ⏰ Scheduler iniciado (cada ${Math.round(intervalMs / 1000)}s)`);
}

export function stopSlaScheduler(): void {
  if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
}
