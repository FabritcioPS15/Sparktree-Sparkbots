import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';
import { normalizeStrategy, AssignmentRule } from './assignmentRules.service';
import { notificationService } from '../notifications/notification.service';

export class EngineError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'EngineError';
    this.statusCode = statusCode;
  }
}

/** Estados en los que un agente puede recibir asignaciones automáticas. */
const ELIGIBLE_AVAILABILITY = new Set(['online', 'away']);
const DEFAULT_CAPACITY = 20;

interface WorkloadRow {
  user_id: string;
  active_conversations: number;
  max_capacity: number | null;
  availability_status: string;
  is_online: boolean | null;
  is_available: boolean | null;
  last_assigned_at: string | null;
}

export interface EligibleAgent {
  userId: string;
  role: string;
  activeConversations: number;
  maxCapacity: number | null;
  availabilityStatus: string;
  lastAssignedAt: string | null;
}

export interface DiscardedAgent {
  userId: string;
  reason: string;
}

interface ConversationLike {
  id?: string;
  platform_type?: string | null;
  department?: string | null;
  priority?: string | null;
  status?: string | null;
  assigned_to?: string | null;
  [key: string]: any;
}

const ROLE_RANK: Record<string, number> = { super_admin: 4, admin: 3, staff: 2, agent: 1, empresa: 3 };

function isMissingRpc(error: any): boolean {
  return error?.code === 'PGRST202' || /could not find the function|schema cache/i.test(error?.message || '');
}

export class AssignmentEngine {
  // ---------- lectura base ----------

  private async getConversation(organizationId: string, conversationId: string) {
    const { data, error } = await supabase
      .from('conversations')
      .select('id, organization_id, assigned_to, assigned_at, assignment_type, platform_type, department, priority, status')
      .eq('id', conversationId)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new EngineError('Conversación no encontrada', 404);
    return data;
  }

  private async getOrgMembers(organizationId: string): Promise<Map<string, string>> {
    const { data: members, error } = await supabase
      .from('organization_members')
      .select('user_id, role')
      .eq('organization_id', organizationId)
      .eq('status', 'active');

    if (error) {
      if (!isMissingRelation(error)) throw error;
      const { data: users, error: usersError } = await supabase
        .from('users')
        .select('id, role')
        .eq('organization_id', organizationId);
      if (usersError) throw usersError;
      return new Map((users || []).map((u: any) => [u.id, u.role || 'agent']));
    }
    return new Map((members || []).map((m: any) => [m.user_id, m.role || 'agent']));
  }

  private async getWorkloads(organizationId: string): Promise<Map<string, WorkloadRow>> {
    const columns = 'user_id, active_conversations, max_capacity, availability_status, is_online, is_available, last_assigned_at';
    let data: any[] | null = null;
    let error: any = null;
    const first = await supabase
      .from('agent_workload')
      .select(columns)
      .eq('organization_id', organizationId);
    data = first.data;
    error = first.error;

    // max_capacity/availability_status existen desde la migración 015;
    // sin ellas se trabaja solo con los booleanos legados.
    if (error && /column|schema cache|does not exist/i.test(error.message || '')) {
      const retry = await supabase
        .from('agent_workload')
        .select('user_id, active_conversations, is_online, is_available, last_assigned_at')
        .eq('organization_id', organizationId);
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return new Map((data || []).map((w: any) => [w.user_id, w]));
  }

  private async getDepartmentMemberIds(departmentId: string, organizationId: string): Promise<Set<string>> {
    const { data: dept, error: deptError } = await supabase
      .from('departments')
      .select('id')
      .eq('id', departmentId)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (deptError) throw deptError;
    if (!dept) throw new EngineError('Departamento no encontrado en la organización', 404);

    const { data, error } = await supabase
      .from('department_members')
      .select('user_id')
      .eq('department_id', departmentId);
    if (error) throw error;
    return new Set((data || []).map((m: any) => m.user_id));
  }

  // ---------- reglas ----------

  private async getActiveRules(organizationId: string): Promise<AssignmentRule[]> {
    const { data, error } = await supabase
      .from('assignment_rules')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_active', true)
      .order('priority', { ascending: false })
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  /**
   * Una regla coincide si todas sus condiciones declaradas se cumplen.
   * Condiciones soportadas en `conditions`: channel, priority, department.
   * Los campos de primer nivel (channel, department_id) también filtran.
   */
  matchesRule(rule: AssignmentRule, conversation: ConversationLike, departmentName?: string | null): boolean {
    const strategy = normalizeStrategy(rule.rule_type);
    if (strategy === 'manual') return false; // manual nunca autoselecciona

    if (rule.channel && rule.channel !== conversation.platform_type) return false;

    const cond = rule.conditions || {};
    if (cond.channel && cond.channel !== conversation.platform_type) return false;

    if (cond.priority) {
      const wanted = Array.isArray(cond.priority) ? cond.priority : [cond.priority];
      if (!wanted.includes(conversation.priority)) return false;
    }

    const wantedDept = cond.department ?? null;
    if (wantedDept && wantedDept !== conversation.department) return false;

    if (rule.department_id) {
      // conversations.department es texto (nombre); comparamos contra el
      // nombre del departamento de la regla cuando está disponible.
      if (departmentName && rule.department_id === departmentName) return false;
      if (!departmentName && !conversation.department) return false;
      // El filtrado real por membresía de departamento ocurre en elegibilidad.
    }

    return true;
  }

  // ---------- elegibilidad ----------

  /**
   * Devuelve agentes elegibles y los descartados con motivo.
   * scope: {} = toda la org; {agentIds, departmentId} = restringido por regla.
   */
  async evaluateEligibility(
    organizationId: string,
    scope: { agentIds?: string[] | null; departmentId?: string | null } = {}
  ): Promise<{ eligible: EligibleAgent[]; discarded: DiscardedAgent[] }> {
    const [members, workloads] = await Promise.all([
      this.getOrgMembers(organizationId),
      this.getWorkloads(organizationId),
    ]);

    let deptMembers: Set<string> | null = null;
    if (scope.departmentId) {
      deptMembers = await this.getDepartmentMemberIds(scope.departmentId, organizationId);
    }
    const scopeAgents = scope.agentIds?.length ? new Set(scope.agentIds) : null;

    const eligible: EligibleAgent[] = [];
    const discarded: DiscardedAgent[] = [];

    for (const [userId, role] of members) {
      const w = workloads.get(userId);
      const active = w?.active_conversations ?? 0;
      const capacity = w?.max_capacity ?? null;
      const status = w?.availability_status
        || (w?.is_online === false ? 'offline' : w?.is_available === false ? 'busy' : 'online');

      const reject = (reason: string) => discarded.push({ userId, reason });

      if (scopeAgents && !scopeAgents.has(userId)) { reject('outside_rule_scope'); continue; }
      if (deptMembers && !deptMembers.has(userId)) { reject('not_in_department'); continue; }
      if (!ELIGIBLE_AVAILABILITY.has(status)) { reject(`availability_${status}`); continue; }
      // Compatibilidad con booleanos legados por si availability_status no se sincronizó
      if (w?.is_online === false) { reject('offline'); continue; }
      if (w?.is_available === false) { reject('unavailable'); continue; }
      if (capacity != null && active >= capacity) { reject('at_capacity'); continue; }

      eligible.push({
        userId,
        role,
        activeConversations: active,
        maxCapacity: capacity,
        availabilityStatus: status,
        lastAssignedAt: w?.last_assigned_at || null,
      });
    }

    return { eligible, discarded };
  }

  // ---------- selección por estrategia ----------

  private byLoadBalance(a: EligibleAgent, b: EligibleAgent): number {
    const capA = a.maxCapacity ?? DEFAULT_CAPACITY;
    const capB = b.maxCapacity ?? DEFAULT_CAPACITY;
    const scoreA = a.activeConversations / capA;
    const scoreB = b.activeConversations / capB;
    if (scoreA !== scoreB) return scoreA - scoreB;
    return a.activeConversations - b.activeConversations || a.userId.localeCompare(b.userId);
  }

  private byLeastActive(a: EligibleAgent, b: EligibleAgent): number {
    if (a.activeConversations !== b.activeConversations) return a.activeConversations - b.activeConversations;
    const tA = a.lastAssignedAt ? new Date(a.lastAssignedAt).getTime() : 0;
    const tB = b.lastAssignedAt ? new Date(b.lastAssignedAt).getTime() : 0;
    return tA - tB || a.userId.localeCompare(b.userId);
  }

  private byPriority(a: EligibleAgent, b: EligibleAgent): number {
    const rankA = ROLE_RANK[a.role] ?? 0;
    const rankB = ROLE_RANK[b.role] ?? 0;
    if (rankA !== rankB) return rankB - rankA;
    return this.byLeastActive(a, b);
  }

  /** Selección determinista sin efectos (usada por simulate y por RR sin RPC). */
  private selectDeterministic(strategy: string, candidates: EligibleAgent[]): EligibleAgent | null {
    if (candidates.length === 0) return null;
    const sorted = [...candidates];
    if (strategy === 'load_balance') sorted.sort(this.byLoadBalance);
    else if (strategy === 'least_active') sorted.sort(this.byLeastActive);
    else if (strategy === 'priority_based') sorted.sort(this.byPriority);
    else sorted.sort(this.byLeastActive); // default: menor carga
    return sorted[0];
  }

  /**
   * Round robin con cursor persistente.
   * Con RPC: atómico (claim_assignment_agent). Sin RPC (migración
   * pendiente): lee el cursor y lo avanza — NO es atómico y dos
   * asignaciones concurrentes podrían elegir el mismo agente.
   */
  private async selectRoundRobin(
    organizationId: string,
    scopeKey: string,
    candidates: EligibleAgent[],
    simulate: boolean
  ): Promise<EligibleAgent | null> {
    if (candidates.length === 0) return null;
    const ids = candidates.map(c => c.userId);

    if (!simulate) {
      const { data, error } = await supabase.rpc('claim_assignment_agent', {
        p_organization_id: organizationId,
        p_scope_key: scopeKey,
        p_candidates: ids,
      });
      if (!error && data) {
        return candidates.find(c => c.userId === data) || null;
      }
      if (error && !isMissingRpc(error)) throw error;
      // RPC no disponible → cursor en memoria de aplicación (no atómico)
      console.warn('[AssignmentEngine] claim_assignment_agent no disponible; usando cursor no atómico');
    }

    // Cursor persistente vía tabla (fallback) o simulación
    const { data: cursor, error: cursorError } = await supabase
      .from('assignment_cursors')
      .select('last_user_id, cursor_index')
      .eq('organization_id', organizationId)
      .eq('scope_key', scopeKey)
      .maybeSingle();
    if (cursorError && !isMissingRelation(cursorError)) throw cursorError;

    let idx = -1;
    if (cursor?.last_user_id) idx = ids.indexOf(cursor.last_user_id);
    const next = candidates[(idx + 1) % candidates.length];

    if (!simulate) {
      if (cursor) {
        await supabase
          .from('assignment_cursors')
          .update({ last_user_id: next.userId, cursor_index: (cursor as any).cursor_index ? (cursor as any).cursor_index + 1 : 1, updated_at: new Date().toISOString() })
          .eq('organization_id', organizationId)
          .eq('scope_key', scopeKey);
      } else if (!cursorError) {
        // Primera asignación del ámbito: crear el cursor
        await supabase.from('assignment_cursors').insert({
          organization_id: organizationId,
          scope_key: scopeKey,
          last_user_id: next.userId,
          cursor_index: 1,
        });
      }
    }
    return next;
  }

  private async selectAgent(
    strategy: string,
    candidates: EligibleAgent[],
    organizationId: string,
    scopeKey: string,
    simulate: boolean
  ): Promise<EligibleAgent | null> {
    const normalized = normalizeStrategy(strategy);
    if (normalized === 'manual') return null;
    if (normalized === 'round_robin') {
      return this.selectRoundRobin(organizationId, scopeKey, candidates, simulate);
    }
    if (normalized === 'load_balance') return this.selectDeterministic('load_balance', candidates);
    if (normalized === 'least_active') return this.selectDeterministic('least_active', candidates);
    if (normalized === 'priority_based') return this.selectDeterministic('priority_based', candidates);
    return this.selectDeterministic('least_active', candidates);
  }

  // ---------- aplicación ----------

  /** Ajuste de workload: RPC atómico → fallback legacy (no atómico). */
  private async adjustWorkload(organizationId: string, userId: string, delta: number): Promise<void> {
    const { error } = await supabase.rpc('adjust_agent_workload', {
      p_organization_id: organizationId,
      p_user_id: userId,
      p_delta: delta,
    });
    if (!error) return;
    if (!isMissingRpc(error)) throw error;

    console.warn('[AssignmentEngine] adjust_agent_workload no disponible; usando update no atómico');
    const { data: workload } = await supabase
      .from('agent_workload')
      .select('active_conversations, total_conversations_today, last_assigned_at')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!workload) {
      await supabase.from('agent_workload').insert({
        organization_id: organizationId,
        user_id: userId,
        active_conversations: Math.max(0, delta),
        total_conversations_today: delta > 0 ? 1 : 0,
        last_assigned_at: delta > 0 ? new Date().toISOString() : null,
      });
      return;
    }
    await supabase
      .from('agent_workload')
      .update({
        active_conversations: Math.max(0, (workload.active_conversations || 0) + delta),
        total_conversations_today: (workload.total_conversations_today || 0) + (delta > 0 ? 1 : 0),
        last_assigned_at: delta > 0 ? new Date().toISOString() : workload.last_assigned_at,
        updated_at: new Date().toISOString(),
      })
      .eq('organization_id', organizationId)
      .eq('user_id', userId);
  }

  /**
   * Aplica la asignación. Con RPC: transacción única (conversación +
   * workloads + transfer log). Sin RPC: secuencia no atómica documentada.
   */
  private async applyAssignment(params: {
    organizationId: string;
    conversationId: string;
    agentId: string | null;
    assignmentType: string;
    ruleId?: string | null;
    reason?: string | null;
    trigger: 'auto' | 'rebalance' | 'manual' | 'transfer';
    actorId?: string | null;
  }): Promise<{ changed: boolean; fromUserId: string | null }> {
    const { error, data } = await supabase.rpc('apply_conversation_assignment', {
      p_conversation_id: params.conversationId,
      p_organization_id: params.organizationId,
      p_agent_id: params.agentId,
      p_assignment_type: params.assignmentType,
      p_rule_id: params.ruleId || null,
      p_reason: params.reason || null,
      p_trigger: params.trigger,
      p_actor_id: params.actorId || null,
    });

    if (!error) return { changed: Boolean((data as any)?.changed), fromUserId: (data as any)?.fromUserId ?? null };
    if (!isMissingRpc(error)) throw error;

    console.warn('[AssignmentEngine] apply_conversation_assignment no disponible; usando secuencia no atómica');
    const conv = await this.getConversation(params.organizationId, params.conversationId);
    const from = conv.assigned_to || null;
    if (from === params.agentId) return { changed: false, fromUserId: from };

    const { error: updateError } = await supabase
      .from('conversations')
      .update({
        assigned_to: params.agentId,
        assigned_at: params.agentId ? new Date().toISOString() : null,
        assignment_type: params.agentId ? params.assignmentType : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.conversationId)
      .eq('organization_id', params.organizationId);
    if (updateError) throw updateError;

    if (from && from !== params.agentId) await this.adjustWorkload(params.organizationId, from, -1);
    if (params.agentId) await this.adjustWorkload(params.organizationId, params.agentId, 1);

    const transferPayload: Record<string, any> = {
      organization_id: params.organizationId,
      conversation_id: params.conversationId,
      from_user_id: from,
      to_user_id: params.agentId,
      reason: params.reason || null,
      rule_id: params.ruleId || null,
      trigger_type: params.trigger,
      metadata: { assignmentType: params.assignmentType, actorId: params.actorId || null },
    };
    let { error: transferError } = await supabase
      .from('conversation_transfers')
      .insert(transferPayload);

    // rule_id/trigger_type/metadata existen desde la migración 015
    if (transferError && /column|schema cache|does not exist/i.test(transferError.message || '')) {
      const { rule_id, trigger_type, metadata, ...legacy } = transferPayload;
      const retry = await supabase.from('conversation_transfers').insert(legacy);
      transferError = retry.error;
    }
    if (transferError) {
      console.error('[AssignmentEngine] transfer log insert failed:', transferError.message);
    }

    return { changed: true, fromUserId: from };
  }

  // ---------- motor principal ----------

  /**
   * Intenta asignar una conversación según las reglas activas.
   * Idempotente: si ya está asignada, no hace nada.
   * Devuelve un resultado estructurado (no lanza por "sin agentes").
   */
  async autoAssignConversation(
    organizationId: string,
    conversationId: string,
    opts: { trigger?: 'auto' | 'rebalance'; actorId?: string | null; simulate?: boolean } = {}
  ) {
    const simulate = Boolean(opts.simulate);
    const trigger = opts.trigger || 'auto';
    const conv = await this.getConversation(organizationId, conversationId);

    if (conv.assigned_to) {
      return { assigned: false, reason: 'already_assigned', agentId: conv.assigned_to, rule: null };
    }

    const rules = await this.getActiveRules(organizationId);
    const report: any = { matchedRule: null, eligible: [], discarded: [], selectedAgentId: null, fallbackUsed: null, reason: null };

    // Primera regla activa cuyas condiciones coinciden (priority DESC, created_at ASC)
    const matched = rules.find(rule => this.matchesRule(rule, conv)) || null;

    const attempt = async (rule: AssignmentRule | null, scopeOverride?: { agentIds?: string[] | null; departmentId?: string | null }) => {
      const scope = scopeOverride ?? {
        agentIds: rule?.agent_ids ?? null,
        departmentId: rule?.department_id ?? null,
      };
      const { eligible, discarded } = await this.evaluateEligibility(organizationId, scope);
      const strategy = rule ? normalizeStrategy(rule.rule_type) : 'round_robin';
      const scopeKey = rule ? `rule:${rule.id}` : 'org';
      const agent = await this.selectAgent(strategy, eligible, organizationId, scopeKey, simulate);
      return { agent, eligible, discarded, strategy, rule };
    };

    let result = await attempt(matched);
    report.matchedRule = matched ? { id: matched.id, name: matched.name, strategy: normalizeStrategy(matched.rule_type) } : null;
    report.eligible = result.eligible.map(a => a.userId);
    report.discarded = result.discarded;

    // Fallback: estrategia alternativa sobre todos los agentes elegibles
    // de la org (ignora el scope de la regla). No usar attempt() aquí:
    // su selección RR reclamaría el cursor dos veces.
    if (!result.agent && matched?.fallback_strategy) {
      const wide = await this.evaluateEligibility(organizationId, {});
      const fbAgent = await this.selectAgent(matched.fallback_strategy, wide.eligible, organizationId, `rule:${matched.id}:fallback`, simulate);
      if (fbAgent) {
        result = { agent: fbAgent, eligible: wide.eligible, discarded: wide.discarded, strategy: matched.fallback_strategy, rule: matched };
        report.fallbackUsed = matched.fallback_strategy;
      }
    }

    if (!result.agent) {
      report.reason = matched ? 'no_eligible_agents' : 'no_matching_rule';
      if (!simulate) {
        await this.notifyUnassigned(organizationId, conv.id, report.reason, opts.actorId || null);
      }
      return { assigned: false, reason: report.reason, agentId: null, rule: report.matchedRule, report };
    }

    report.selectedAgentId = result.agent.userId;

    if (simulate) {
      return { assigned: false, simulated: true, reason: 'simulation', agentId: result.agent.userId, rule: report.matchedRule, report };
    }

    const applied = await this.applyAssignment({
      organizationId,
      conversationId,
      agentId: result.agent.userId,
      assignmentType: normalizeStrategy(result.rule?.rule_type || 'round_robin'),
      ruleId: result.rule?.id || null,
      reason: `Auto-asignación (${report.fallbackUsed ? `fallback ${report.fallbackUsed}` : report.matchedRule?.strategy || 'round_robin'})`,
      trigger,
      actorId: opts.actorId || null,
    });

    if (applied.changed) {
      await this.notifyAssigned(organizationId, conv.id, result.agent.userId, opts.actorId || null);
    }

    return {
      assigned: applied.changed,
      reason: applied.changed ? 'assigned' : 'already_assigned',
      agentId: result.agent.userId,
      rule: report.matchedRule,
      report,
    };
  }

  /** Simulador de solo lectura: nunca escribe ni avanza cursores. */
  async simulateAssignment(
    organizationId: string,
    input: { channel?: string; department?: string; priority?: string; agentIds?: string[] }
  ) {
    const pseudoConv: ConversationLike = {
      platform_type: input.channel || null,
      department: input.department || null,
      priority: input.priority || 'normal',
      status: 'open',
    };

    const rules = await this.getActiveRules(organizationId);
    const evaluations = [];
    for (const rule of rules) {
      const { eligible, discarded } = await this.evaluateEligibility(organizationId, {
        agentIds: rule.agent_ids,
        departmentId: rule.department_id,
      });
      evaluations.push({
        rule: { id: rule.id, name: rule.name, strategy: normalizeStrategy(rule.rule_type), priority: rule.priority, isActive: rule.is_active },
        matches: this.matchesRule(rule, pseudoConv),
        eligibleCount: eligible.length,
        discarded,
      });
    }

    const matched = rules.find(r => this.matchesRule(r, pseudoConv)) || null;
    let selected: EligibleAgent | null = null;
    let fallbackUsed: string | null = null;
    let allEligible: EligibleAgent[] = [];
    let allDiscarded: DiscardedAgent[] = [];

    if (matched) {
      const scoped = await this.evaluateEligibility(organizationId, {
        agentIds: matched.agent_ids,
        departmentId: matched.department_id,
      });
      allEligible = scoped.eligible;
      allDiscarded = scoped.discarded;
      selected = await this.selectAgent(normalizeStrategy(matched.rule_type), scoped.eligible, organizationId, `rule:${matched.id}`, true);
      if (!selected && matched.fallback_strategy) {
        const wide = await this.evaluateEligibility(organizationId, {});
        const fb = await this.selectAgent(matched.fallback_strategy, wide.eligible, organizationId, `rule:${matched.id}:fallback`, true);
        if (fb) { selected = fb; fallbackUsed = matched.fallback_strategy; }
      }
    } else {
      const wide = await this.evaluateEligibility(organizationId, {});
      allEligible = wide.eligible;
      allDiscarded = wide.discarded;
    }

    return {
      matchedRule: matched ? { id: matched.id, name: matched.name, strategy: normalizeStrategy(matched.rule_type) } : null,
      strategy: matched ? normalizeStrategy(matched.rule_type) : null,
      fallbackUsed,
      eligibleAgents: allEligible,
      discardedAgents: allDiscarded,
      selectedAgentId: selected?.userId || null,
      ruleEvaluations: evaluations,
      simulateOnly: true,
    };
  }

  // ---------- reasignación controlada ----------

  /**
   * Reasigna conversaciones abiertas cuyo agente está offline, no
   * disponible o sobre capacidad. Guardia anti-ciclos: una conversación
   * con ≥3 transferencias automáticas en 24h no se toca.
   */
  async rebalance(organizationId: string, actorId: string | null) {
    const { data: conversations, error } = await supabase
      .from('conversations')
      .select('id, assigned_to')
      .eq('organization_id', organizationId)
      .eq('status', 'open')
      .not('assigned_to', 'is', null)
      .limit(200);
    if (error) throw error;
    if (!conversations?.length) return { scanned: 0, reassigned: 0, skipped: 0, results: [] };

    const assignedIds = [...new Set(conversations.map(c => c.assigned_to))];
    const workloads = await this.getWorkloads(organizationId);

    const problematic = new Set<string>();
    for (const id of assignedIds) {
      const w = workloads.get(id);
      const status = w?.availability_status
        || (w?.is_online === false ? 'offline' : w?.is_available === false ? 'busy' : 'online');
      const overCapacity = w?.max_capacity != null && (w?.active_conversations ?? 0) >= w.max_capacity;
      if (!ELIGIBLE_AVAILABILITY.has(status) || overCapacity || w?.is_online === false || w?.is_available === false) {
        problematic.add(id);
      }
    }

    const results: any[] = [];
    let reassigned = 0;
    let skipped = 0;

    for (const conv of conversations) {
      if (!problematic.has(conv.assigned_to)) { skipped++; continue; }

      // Guardia anti-ciclos
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count } = await supabase
        .from('conversation_transfers')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conv.id)
        .eq('organization_id', organizationId)
        .in('trigger_type', ['auto', 'rebalance'])
        .gte('transferred_at', since);
      if ((count || 0) >= 3) { skipped++; continue; }

      try {
        const outcome = await this.autoAssignConversation(organizationId, conv.id, { trigger: 'rebalance', actorId });
        // autoAssign devuelve already_assigned porque la conversación sigue
        // asignada al agente problemático → forzar reasignación:
        // desasignar primero y reintentar una vez.
        if (!outcome.assigned) {
          await this.applyAssignment({
            organizationId,
            conversationId: conv.id,
            agentId: null,
            assignmentType: 'auto',
            reason: 'Rebalanceo: agente no elegible',
            trigger: 'rebalance',
            actorId,
          });
          const retry = await this.autoAssignConversation(organizationId, conv.id, { trigger: 'rebalance', actorId });
          results.push({ conversationId: conv.id, from: conv.assigned_to, to: retry.agentId, assigned: retry.assigned });
          if (retry.assigned) reassigned++; else skipped++;
        } else {
          results.push({ conversationId: conv.id, assigned: true });
          reassigned++;
        }
      } catch (error) {
        console.error('[AssignmentEngine] rebalance failed for', conv.id, error);
        skipped++;
      }
    }

    return { scanned: conversations.length, reassigned, skipped, results };
  }

  // ---------- historial ----------

  async listHistory(organizationId: string, filters: { page?: number; limit?: number; conversationId?: string }) {
    const page = Math.max(filters.page || 1, 1);
    const limit = Math.min(Math.max(filters.limit || 20, 1), 100);
    const from = (page - 1) * limit;

    let query = supabase
      .from('conversation_transfers')
      .select('*', { count: 'exact' })
      .eq('organization_id', organizationId)
      .order('transferred_at', { ascending: false })
      .range(from, from + limit - 1);
    if (filters.conversationId) query = query.eq('conversation_id', filters.conversationId);

    const { data, error, count } = await query;
    if (error) throw error;
    return { transfers: data || [], total: count || 0, page, limit };
  }

  // ---------- notificaciones ----------

  private async notifyAssigned(organizationId: string, conversationId: string, agentId: string, actorId: string | null) {
    try {
      await notificationService.publish(organizationId, actorId || agentId, {
        category: 'assignment',
        severity: 'info',
        title: 'Conversación asignada',
        message: 'Se te asignó una nueva conversación.',
        action: { label: 'Abrir Inbox', path: '/conversations' },
        audience: { userIds: [agentId] },
        scope: 'user',
        dedupeKey: `assign-${conversationId}-${agentId}`,
      });
    } catch (error) {
      console.error('[AssignmentEngine] notifyAssigned failed:', error);
    }
  }

  private async notifyUnassigned(organizationId: string, conversationId: string, reason: string, actorId: string | null) {
    try {
      await notificationService.publish(organizationId, actorId || 'system', {
        category: 'assignment',
        severity: 'warning',
        title: 'Conversación sin agente',
        message: `Una conversación quedó sin asignar (${reason}).`,
        action: { label: 'Abrir Inbox', path: '/conversations' },
        audience: { permissions: ['conversations.assign'] },
        scope: 'organization',
        dedupeKey: `unassigned-${conversationId}-${reason}`,
      });
    } catch (error) {
      console.error('[AssignmentEngine] notifyUnassigned failed:', error);
    }
  }
}

export const assignmentEngine = new AssignmentEngine();
