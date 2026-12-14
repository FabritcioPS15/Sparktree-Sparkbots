import { supabase } from '../../core/config/supabase';
import { isActiveOrgMember } from '../../access/membership';

export const RULE_STRATEGIES = [
  'round_robin',
  'load_balance',
  'least_active',
  'manual',
  'priority_based',
  // estrategias legadas aceptadas y normalizadas por el motor
  'priority',
  'skill_based',
] as const;

export const FALLBACK_STRATEGIES = ['round_robin', 'load_balance', 'least_active', 'manual'] as const;

export class RuleError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'RuleError';
    this.statusCode = statusCode;
  }
}

export interface AssignmentRule {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  priority: number;
  rule_type: string;
  department_id: string | null;
  channel: string | null;
  conditions: Record<string, any>;
  fallback_strategy: string | null;
  agent_ids: string[] | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const MAX_NAME = 120;
const MAX_DESCRIPTION = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Columnas introducidas por la migración 015 (motor H2). */
const ENGINE_COLUMNS = ['description', 'department_id', 'channel', 'fallback_strategy', 'agent_ids', 'created_by'];

function isMissingColumnError(error: any): boolean {
  return /column|schema cache|does not exist/i.test(error?.message || '');
}

function stripEngineColumns(payload: Record<string, any>): Record<string, any> {
  const legacy = { ...payload };
  for (const col of ENGINE_COLUMNS) delete legacy[col];
  return legacy;
}

/** Normaliza nombres de estrategia legados a los del motor. */
export function normalizeStrategy(ruleType: string): string {
  if (ruleType === 'priority') return 'priority_based';
  if (ruleType === 'skill_based') return 'least_active';
  return ruleType;
}

interface RuleInput {
  name?: string;
  description?: string | null;
  is_active?: boolean;
  priority?: number;
  rule_type?: string;
  department_id?: string | null;
  channel?: string | null;
  conditions?: Record<string, any> | null;
  fallback_strategy?: string | null;
  agent_ids?: string[] | null;
}

export class AssignmentRulesService {
  private validate(input: RuleInput, partial: boolean): void {
    if (!partial || input.name !== undefined) {
      const name = (input.name || '').trim();
      if (!name) throw new RuleError('El nombre es obligatorio');
      if (name.length > MAX_NAME) throw new RuleError(`El nombre no puede exceder ${MAX_NAME} caracteres`);
    }
    if (input.description != null && input.description.length > MAX_DESCRIPTION) {
      throw new RuleError(`La descripción no puede exceder ${MAX_DESCRIPTION} caracteres`);
    }
    if (input.rule_type !== undefined && !RULE_STRATEGIES.includes(input.rule_type as any)) {
      throw new RuleError('Estrategia inválida');
    }
    if (input.fallback_strategy !== undefined && input.fallback_strategy !== null
      && !FALLBACK_STRATEGIES.includes(input.fallback_strategy as any)) {
      throw new RuleError('Estrategia de fallback inválida');
    }
    if (input.priority !== undefined && (!Number.isInteger(input.priority) || input.priority < 0 || input.priority > 1000)) {
      throw new RuleError('La prioridad debe ser un entero entre 0 y 1000');
    }
    if (input.channel !== undefined && input.channel !== null && input.channel.length > 60) {
      throw new RuleError('El canal es demasiado largo');
    }
    if (input.department_id && !UUID_RE.test(input.department_id)) {
      throw new RuleError('department_id inválido');
    }
    if (input.agent_ids !== undefined && input.agent_ids !== null) {
      if (!Array.isArray(input.agent_ids) || input.agent_ids.some(id => typeof id !== 'string' || !UUID_RE.test(id))) {
        throw new RuleError('agent_ids debe ser una lista de UUIDs');
      }
    }
    if (input.conditions !== undefined && input.conditions !== null && typeof input.conditions !== 'object') {
      throw new RuleError('conditions debe ser un objeto JSON');
    }
  }

  /** Dos reglas activas con mismo alcance son contradictorias: se rechaza. */
  private async assertNoDuplicate(
    organizationId: string,
    candidate: { rule_type: string; channel?: string | null; department_id?: string | null; conditions?: any },
    excludeId?: string
  ): Promise<void> {
    let query = supabase
      .from('assignment_rules')
      .select('id, rule_type, channel, department_id, conditions')
      .eq('organization_id', organizationId)
      .eq('is_active', true);
    if (excludeId) query = query.neq('id', excludeId);

    const { data, error } = await query;
    if (error) throw error;

    const sameScope = (row: any) =>
      row.rule_type === candidate.rule_type &&
      (row.channel || null) === (candidate.channel || null) &&
      (row.department_id || null) === (candidate.department_id || null) &&
      JSON.stringify(row.conditions || {}) === JSON.stringify(candidate.conditions || {});

    if ((data || []).some(sameScope)) {
      throw new RuleError('Ya existe una regla activa con la misma estrategia y condiciones', 409);
    }
  }

  private async assertDepartmentInOrg(organizationId: string, departmentId: string | null | undefined): Promise<void> {
    if (!departmentId) return;
    const { data, error } = await supabase
      .from('departments')
      .select('id')
      .eq('id', departmentId)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new RuleError('Departamento no encontrado en la organización', 404);
  }

  private async assertAgentsInOrg(organizationId: string, agentIds: string[] | null | undefined): Promise<void> {
    for (const id of agentIds || []) {
      if (!(await isActiveOrgMember(organizationId, id))) {
        throw new RuleError('Uno de los agentes no es miembro activo de la organización', 403);
      }
    }
  }

  async listRules(organizationId: string, includeInactive = true): Promise<AssignmentRule[]> {
    let query = supabase
      .from('assignment_rules')
      .select('*')
      .eq('organization_id', organizationId)
      .order('priority', { ascending: false })
      .order('created_at', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async getRule(organizationId: string, id: string): Promise<AssignmentRule> {
    const { data, error } = await supabase
      .from('assignment_rules')
      .select('*')
      .eq('id', id)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new RuleError('Regla no encontrada', 404);
    return data as AssignmentRule;
  }

  async createRule(organizationId: string, input: RuleInput, actorId: string): Promise<AssignmentRule> {
    this.validate(input, false);
    const ruleType = input.rule_type || 'round_robin';
    await this.assertDepartmentInOrg(organizationId, input.department_id);
    await this.assertAgentsInOrg(organizationId, input.agent_ids);
    await this.assertNoDuplicate(organizationId, {
      rule_type: ruleType,
      channel: input.channel,
      department_id: input.department_id,
      conditions: input.conditions || {},
    });

    const payload = {
      organization_id: organizationId,
      name: input.name!.trim(),
      description: input.description?.trim() || null,
      is_active: input.is_active ?? true,
      priority: input.priority ?? 0,
      rule_type: ruleType,
      department_id: input.department_id || null,
      channel: input.channel || null,
      conditions: input.conditions || {},
      fallback_strategy: input.fallback_strategy || null,
      agent_ids: input.agent_ids?.length ? input.agent_ids : null,
      created_by: actorId,
    };

    let { data, error } = await supabase
      .from('assignment_rules')
      .insert(payload)
      .select()
      .single();

    // Sin la migración 015 las columnas del motor no existen: crear la
    // regla solo con las columnas legadas.
    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('assignment_rules')
        .insert(stripEngineColumns(payload))
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return data as AssignmentRule;
  }

  async updateRule(organizationId: string, id: string, input: RuleInput): Promise<AssignmentRule> {
    const current = await this.getRule(organizationId, id);
    this.validate(input, true);

    const merged = {
      rule_type: input.rule_type ?? current.rule_type,
      channel: input.channel !== undefined ? input.channel : current.channel,
      department_id: input.department_id !== undefined ? input.department_id : current.department_id,
      conditions: input.conditions !== undefined ? input.conditions : current.conditions,
    };
    if (merged.rule_type === current.rule_type && input.is_active !== false) {
      await this.assertDepartmentInOrg(organizationId, merged.department_id);
      await this.assertAgentsInOrg(organizationId, input.agent_ids !== undefined ? input.agent_ids : current.agent_ids);
      await this.assertNoDuplicate(organizationId, merged, id);
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    const fields: (keyof RuleInput)[] = [
      'name', 'description', 'is_active', 'priority', 'rule_type',
      'department_id', 'channel', 'conditions', 'fallback_strategy', 'agent_ids',
    ];
    for (const field of fields) {
      if (input[field] !== undefined) {
        patch[field] = field === 'name' ? input.name!.trim() : input[field];
      }
    }
    if (input.description !== undefined) patch.description = input.description?.trim() || null;
    if (input.agent_ids !== undefined) patch.agent_ids = input.agent_ids?.length ? input.agent_ids : null;

    let { data, error } = await supabase
      .from('assignment_rules')
      .update(patch)
      .eq('id', id)
      .eq('organization_id', organizationId)
      .select()
      .single();

    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('assignment_rules')
        .update(stripEngineColumns(patch))
        .eq('id', id)
        .eq('organization_id', organizationId)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return data as AssignmentRule;
  }

  async deleteRule(organizationId: string, id: string): Promise<void> {
    await this.getRule(organizationId, id);
    const { error } = await supabase
      .from('assignment_rules')
      .delete()
      .eq('id', id)
      .eq('organization_id', organizationId);
    if (error) throw error;
  }

  async duplicateRule(organizationId: string, id: string, actorId: string): Promise<AssignmentRule> {
    const rule = await this.getRule(organizationId, id);
    return this.createRule(organizationId, {
      name: `${rule.name} (copia)`.slice(0, MAX_NAME),
      description: rule.description,
      is_active: false,
      priority: rule.priority,
      rule_type: rule.rule_type,
      department_id: rule.department_id,
      channel: rule.channel,
      conditions: rule.conditions,
      fallback_strategy: rule.fallback_strategy,
      agent_ids: rule.agent_ids,
    }, actorId);
  }

  /** Reasigna prioridades según el orden recibido (mayor priority primero). */
  async reorderRules(organizationId: string, orderedIds: string[]): Promise<AssignmentRule[]> {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      throw new RuleError('orderedIds es obligatorio');
    }
    const rules = await this.listRules(organizationId);
    const byId = new Map(rules.map(r => [r.id, r]));
    if (orderedIds.some(id => !byId.has(id)) || orderedIds.length !== rules.length) {
      throw new RuleError('La lista de reglas no coincide con las reglas de la organización', 400);
    }

    const base = rules.length;
    for (let i = 0; i < orderedIds.length; i++) {
      const { error } = await supabase
        .from('assignment_rules')
        .update({ priority: base - i, updated_at: new Date().toISOString() })
        .eq('id', orderedIds[i])
        .eq('organization_id', organizationId);
      if (error) throw error;
    }
    return this.listRules(organizationId);
  }
}

export const assignmentRulesService = new AssignmentRulesService();
