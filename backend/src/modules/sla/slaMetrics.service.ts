import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';

/**
 * Métricas SLA del panel de control.
 *
 * Fuentes:
 *  - conversation_sla: estado vigente de cada conversación (ciclo actual).
 *  - sla_cycles: historial de ciclos completados/reabiertos (métricas finales).
 *
 * Todas las agregaciones se hacen en backend; el frontend nunca carga todas
 * las conversaciones. Sin datos → devuelve ceros/arrays vacíos (el frontend
 * muestra estados vacíos, no métricas ficticias).
 */

export interface SlaDashboardFilters {
  from?: string;          // ISO date
  to?: string;
  channel?: string;       // platform_type
  departmentId?: string;
  agentId?: string;       // assigned_to
  priority?: string;      // conversation priority
  status?: string;        // sla status
}

interface ConvJoin {
  id: string;
  platform_type: string | null;
  department_id: string | null;
  assigned_to: string | null;
  priority: string | null;
}

async function fetchScopedRows(orgId: string, filters: SlaDashboardFilters) {
  // Estados vigentes
  let q = supabase.from('conversation_sla')
    .select(`id, conversation_id, policy_id, cycle, status, cycle_started_at,
             first_response_at, resolved_at, paused_seconds,
             conversations:conversation_id (id, platform_type, department_id, assigned_to, priority)`)
    .eq('organization_id', orgId)
    .limit(5000);
  if (filters.status) q = q.eq('status', filters.status);
  const { data, error } = await q;
  if (error) {
    if (isMissingRelation(error)) return { rows: [] as any[], error };
    throw error;
  }

  let rows = (data || []) as any[];
  const from = filters.from;
  const to = filters.to;
  if (filters.channel) rows = rows.filter(r => r.conversations?.platform_type === filters.channel);
  if (filters.departmentId) rows = rows.filter(r => r.conversations?.department_id === filters.departmentId);
  if (filters.agentId) rows = rows.filter(r => r.conversations?.assigned_to === filters.agentId);
  if (filters.priority) rows = rows.filter(r => r.conversations?.priority === filters.priority);
  if (from) rows = rows.filter(r => r.cycle_started_at >= from);
  if (to) rows = rows.filter(r => r.cycle_started_at <= `${to}T23:59:59.999Z`);
  return { rows, error: null };
}

async function fetchCycles(orgId: string, filters: SlaDashboardFilters) {
  let q = supabase.from('sla_cycles')
    .select(`id, conversation_id, policy_id, cycle, started_at, first_response_at,
             first_response_seconds, resolved_at, resolution_seconds,
             final_status, breached_first_response, breached_resolution,
             conversations:conversation_id (id, platform_type, department_id, assigned_to, priority)`)
    .eq('organization_id', orgId)
    .order('started_at', { ascending: false })
    .limit(5000);
  if (filters.from) q = q.gte('started_at', filters.from);
  if (filters.to) q = q.lte('started_at', `${filters.to}T23:59:59.999Z`);
  const { data, error } = await q;
  if (error) {
    if (isMissingRelation(error)) return [] as any[];
    return [];
  }
  let rows = (data || []) as any[];
  if (filters.channel) rows = rows.filter(r => r.conversations?.platform_type === filters.channel);
  if (filters.departmentId) rows = rows.filter(r => r.conversations?.department_id === filters.departmentId);
  if (filters.agentId) rows = rows.filter(r => r.conversations?.assigned_to === filters.agentId);
  if (filters.priority) rows = rows.filter(r => r.conversations?.priority === filters.priority);
  return rows;
}

export const slaMetricsService = {
  /** KPIs principales del panel. */
  async summary(orgId: string, filters: SlaDashboardFilters = {}) {
    const [{ rows: current }, cycles] = await Promise.all([
      fetchScopedRows(orgId, filters),
      fetchCycles(orgId, filters),
    ]);

    const total = current.length;
    const byStatus = current.reduce((acc: Record<string, number>, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {});

    // Cumplimiento: ciclos completados sin breach de resolución vs total ciclos
    const finished = cycles.filter(c => c.resolved_at || c.final_status === 'completed' || c.final_status === 'reopened');
    const breachedRes = finished.filter(c => c.breached_resolution).length;
    const compliancePct = finished.length
      ? Math.round(((finished.length - breachedRes) / finished.length) * 1000) / 10
      : null;

    const firstRespTimes = cycles
      .map(c => c.first_response_seconds)
      .filter((v): v is number => typeof v === 'number' && v >= 0);
    const resTimes = cycles
      .map(c => c.resolution_seconds)
      .filter((v): v is number => typeof v === 'number' && v >= 0);

    const avg = (arr: number[]) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;

    return {
      totalTracked: total,
      active: byStatus.active || 0,
      warning: byStatus.warning || 0,
      breached: byStatus.breached || 0,
      paused: byStatus.paused || 0,
      completed: byStatus.completed || 0,
      compliancePct,
      avgFirstResponseSeconds: avg(firstRespTimes),
      avgResolutionSeconds: avg(resTimes),
      cyclesMeasured: cycles.length,
    };
  },

  /** Serie temporal de cumplimiento por día (últimos N días). */
  async complianceByDay(orgId: string, filters: SlaDashboardFilters = {}, days = 30) {
    const cycles = await fetchCycles(orgId, filters);
    const map = new Map<string, { total: number; breached: number }>();
    for (const c of cycles) {
      const day = String(c.started_at).slice(0, 10);
      const e = map.get(day) || { total: 0, breached: 0 };
      e.total++;
      if (c.breached_resolution || c.breached_first_response) e.breached++;
      map.set(day, e);
    }
    const out: Array<{ date: string; total: number; breached: number; compliancePct: number | null }> = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
      const e = map.get(d);
      out.push({
        date: d,
        total: e?.total || 0,
        breached: e?.breached || 0,
        compliancePct: e && e.total ? Math.round(((e.total - e.breached) / e.total) * 1000) / 10 : null,
      });
    }
    return out;
  },

  /** Cumplimiento agrupado por dimensión (agent/departament/channel/priority). */
  async breakdown(orgId: string, filters: SlaDashboardFilters = {}, groupBy: 'agent' | 'department' | 'channel' | 'priority') {
    const cycles = await fetchCycles(orgId, filters);
    const map = new Map<string, { total: number; breached: number; firstRespSum: number; firstRespN: number; resSum: number; resN: number }>();
    const keyOf = (c: any): string => {
      const conv = c.conversations || {};
      switch (groupBy) {
        case 'agent': return conv.assigned_to || 'unassigned';
        case 'department': return conv.department_id || 'none';
        case 'channel': return conv.platform_type || 'unknown';
        case 'priority': return conv.priority || 'normal';
      }
    };
    for (const c of cycles) {
      const k = keyOf(c);
      const e = map.get(k) || { total: 0, breached: 0, firstRespSum: 0, firstRespN: 0, resSum: 0, resN: 0 };
      e.total++;
      if (c.breached_resolution || c.breached_first_response) e.breached++;
      if (typeof c.first_response_seconds === 'number') { e.firstRespSum += c.first_response_seconds; e.firstRespN++; }
      if (typeof c.resolution_seconds === 'number') { e.resSum += c.resolution_seconds; e.resN++; }
      map.set(k, e);
    }
    return [...map.entries()].map(([key, e]) => ({
      key,
      total: e.total,
      breached: e.breached,
      compliancePct: e.total ? Math.round(((e.total - e.breached) / e.total) * 1000) / 10 : null,
      avgFirstResponseSeconds: e.firstRespN ? Math.round(e.firstRespSum / e.firstRespN) : null,
      avgResolutionSeconds: e.resN ? Math.round(e.resSum / e.resN) : null,
    })).sort((a, b) => b.total - a.total);
  },

  /** Conversaciones que requieren atención SLA ahora (para lista operativa). */
  async attentionList(orgId: string, filters: SlaDashboardFilters = {}, limit = 100) {
    const { rows } = await fetchScopedRows(orgId, { ...filters, status: undefined });
    const now = Date.now();
    return rows
      .filter(r => ['active', 'warning', 'breached', 'paused'].includes(r.status))
      .map(r => ({
        conversationId: r.conversation_id,
        slaId: r.id,
        cycle: r.cycle,
        status: r.status,
        cycleStartedAt: r.cycle_started_at,
        firstResponseAt: r.first_response_at,
        resolvedAt: r.resolved_at,
        pausedSeconds: r.paused_seconds || 0,
        channel: r.conversations?.platform_type || null,
        agentId: r.conversations?.assigned_to || null,
        priority: r.conversations?.priority || null,
        ageSeconds: Math.max(0, Math.round((now - new Date(r.cycle_started_at).getTime()) / 1000)),
      }))
      .sort((a, b) => {
        const rank = { breached: 0, warning: 1, active: 2, paused: 3 } as Record<string, number>;
        return (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      })
      .slice(0, limit);
  },
};
