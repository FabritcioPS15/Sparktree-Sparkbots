import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';

/**
 * CRUD y matching de políticas SLA.
 *
 * Precedencia determinista (findMatchingPolicy):
 *  1. Solo políticas is_active de la organización.
 *  2. Filtros: channel (platform_type), department_id, conversation_priority.
 *     Cada filtro NULL en la política = comodín.
 *  3. Entre las que coinciden gana la de menor `priority`;
 *     empate → más específica (más filtros no nulos); luego más antigua.
 *  4. Si ninguna coincide → se usa la política is_default (si existe).
 *  5. Si tampoco → la conversación NO se rastrea en SLA (retorna null).
 */

export interface SlaPolicy {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  is_default: boolean;
  priority: number;
  channel: string | null;
  department_id: string | null;
  conversation_priority: string | null;
  first_response_target_seconds: number | null;
  next_response_target_seconds: number | null;
  resolution_target_seconds: number | null;
  business_hours_mode: 'calendar' | 'business';
  pause_outside_business_hours: boolean;
  pause_waiting_customer: boolean;
  warning_threshold_percent: number;
  escalation_config: Record<string, any>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PolicyMatchContext {
  channel?: string | null;          // conversations.platform_type
  departmentId?: string | null;     // conversations.department_id
  conversationPriority?: string | null; // conversations.priority
}

const MUTABLE_FIELDS: Record<string, string> = {
  name: 'name',
  description: 'description',
  is_active: 'is_active',
  is_active_alt: 'isActive',
  is_default: 'is_default',
  isDefault: 'is_default',
  priority: 'priority',
  channel: 'channel',
  department_id: 'department_id',
  departmentId: 'department_id',
  conversation_priority: 'conversation_priority',
  conversationPriority: 'conversation_priority',
  first_response_target_seconds: 'first_response_target_seconds',
  firstResponseTargetSeconds: 'first_response_target_seconds',
  next_response_target_seconds: 'next_response_target_seconds',
  nextResponseTargetSeconds: 'next_response_target_seconds',
  resolution_target_seconds: 'resolution_target_seconds',
  resolutionTargetSeconds: 'resolution_target_seconds',
  business_hours_mode: 'business_hours_mode',
  businessHoursMode: 'business_hours_mode',
  pause_outside_business_hours: 'pause_outside_business_hours',
  pauseOutsideBusinessHours: 'pause_outside_business_hours',
  pause_waiting_customer: 'pause_waiting_customer',
  pauseWaitingCustomer: 'pause_waiting_customer',
  warning_threshold_percent: 'warning_threshold_percent',
  warningThresholdPercent: 'warning_threshold_percent',
  escalation_config: 'escalation_config',
  escalationConfig: 'escalation_config',
};

const VALID_PRIORITIES = new Set(['urgent', 'high', 'normal', 'low', 'medium']);

function pickFields(body: any): Record<string, any> {
  const out: Record<string, any> = {};
  if (!body || typeof body !== 'object') return out;
  for (const [input, column] of Object.entries(MUTABLE_FIELDS)) {
    if (input.endsWith('_alt')) continue;
    if (Object.prototype.hasOwnProperty.call(body, input)) {
      const value = body[input];
      if (value !== undefined) out[column] = value;
    }
  }
  // alias isActive
  if (body.isActive !== undefined && !('is_active' in out)) out.is_active = body.isActive;
  return out;
}

function validatePolicyFields(fields: Record<string, any>): string | null {
  if (fields.name !== undefined && (typeof fields.name !== 'string' || !fields.name.trim())) {
    return 'name es obligatorio';
  }
  if (fields.business_hours_mode !== undefined && !['calendar', 'business'].includes(fields.business_hours_mode)) {
    return "business_hours_mode debe ser 'calendar' o 'business'";
  }
  if (fields.conversation_priority !== undefined && fields.conversation_priority !== null
      && !VALID_PRIORITIES.has(String(fields.conversation_priority))) {
    return 'conversation_priority inválida';
  }
  for (const key of ['first_response_target_seconds', 'next_response_target_seconds', 'resolution_target_seconds']) {
    const v = fields[key];
    if (v !== undefined && v !== null && (typeof v !== 'number' || v <= 0)) {
      return `${key} debe ser un número de segundos > 0`;
    }
  }
  if (fields.warning_threshold_percent !== undefined
      && (typeof fields.warning_threshold_percent !== 'number'
          || fields.warning_threshold_percent < 1 || fields.warning_threshold_percent > 100)) {
    return 'warning_threshold_percent debe estar entre 1 y 100';
  }
  return null;
}

function specificity(p: SlaPolicy): number {
  return [p.channel, p.department_id, p.conversation_priority].filter(v => v != null).length;
}

export const slaPoliciesService = {
  async list(organizationId: string, includeInactive = false): Promise<SlaPolicy[]> {
    let q = supabase.from('sla_policies')
      .select('*')
      .eq('organization_id', organizationId)
      .order('priority', { ascending: true })
      .order('created_at', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true);
    const { data, error } = await q;
    if (error) {
      if (isMissingRelation(error)) return [];
      throw error;
    }
    return (data || []) as SlaPolicy[];
  },

  async getById(organizationId: string, id: string): Promise<SlaPolicy | null> {
    const { data, error } = await supabase.from('sla_policies')
      .select('*').eq('id', id).eq('organization_id', organizationId).maybeSingle();
    if (error) {
      if (isMissingRelation(error)) return null;
      throw error;
    }
    return (data as SlaPolicy) || null;
  },

  async create(organizationId: string, userId: string, body: any): Promise<{ policy?: SlaPolicy; error?: string; warnings?: string[] }> {
    const fields = pickFields(body);
    const invalid = validatePolicyFields(fields);
    if (invalid) return { error: invalid };
    if (!fields.name) return { error: 'name es obligatorio' };

    if (fields.department_id) {
      const { data: dept } = await supabase.from('departments')
        .select('id').eq('id', fields.department_id).eq('organization_id', organizationId).maybeSingle();
      if (!dept) return { error: 'department_id no pertenece a la organización' };
    }

    const warnings = await this.findConflicts(organizationId, fields);

    const insert = {
      organization_id: organizationId,
      ...fields,
      created_by: userId,
    };
    const { data, error } = await supabase.from('sla_policies')
      .insert(insert).select().single();
    if (error) {
      if (error.code === '23505') return { error: 'Ya existe una política con ese nombre' };
      if (isMissingRelation(error)) return { error: 'sla_policies no existe: pendiente migración 016' };
      throw error;
    }
    return { policy: data as SlaPolicy, warnings };
  },

  async update(organizationId: string, id: string, body: any): Promise<{ policy?: SlaPolicy; error?: string; warnings?: string[] }> {
    const fields = pickFields(body);
    const invalid = validatePolicyFields(fields);
    if (invalid) return { error: invalid };
    if (Object.keys(fields).length === 0) return { error: 'No hay campos para actualizar' };

    if (fields.department_id) {
      const { data: dept } = await supabase.from('departments')
        .select('id').eq('id', fields.department_id).eq('organization_id', organizationId).maybeSingle();
      if (!dept) return { error: 'department_id no pertenece a la organización' };
    }

    const warnings = await this.findConflicts(organizationId, fields, id);

    const { data, error } = await supabase.from('sla_policies')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', id).eq('organization_id', organizationId)
      .select().single();
    if (error) {
      if (error.code === '23505') return { error: 'Ya existe una política con ese nombre' };
      throw error;
    }
    if (!data) return { error: 'Política no encontrada' };
    return { policy: data as SlaPolicy, warnings };
  },

  async remove(organizationId: string, id: string): Promise<boolean> {
    // Soft: desactivar en lugar de borrar para conservar historial en sla_cycles
    const { data, error } = await supabase.from('sla_policies')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id).eq('organization_id', organizationId)
      .select('id').maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },

  async duplicate(organizationId: string, userId: string, id: string): Promise<{ policy?: SlaPolicy; error?: string }> {
    const src = await this.getById(organizationId, id);
    if (!src) return { error: 'Política no encontrada' };
    const { id: _id, created_at, updated_at, created_by, ...rest } = src as any;
    return this.create(organizationId, userId, {
      ...rest,
      name: `${src.name} (copia)`,
      is_active: false, // la copia nace desactivada para revisión
    });
  },

  /**
   * Detecta políticas activas con alcance idéntico (mismo channel,
   * department_id y conversation_priority) → posible contradicción.
   */
  async findConflicts(organizationId: string, fields: Record<string, any>, excludeId?: string): Promise<string[]> {
    const scope = {
      channel: fields.channel ?? null,
      department_id: fields.department_id ?? null,
      conversation_priority: fields.conversation_priority ?? null,
    };
    const hasScope = Object.values(scope).some(v => v != null);
    if (!hasScope) return [];

    let q = supabase.from('sla_policies')
      .select('id, name, priority, channel, department_id, conversation_priority')
      .eq('organization_id', organizationId)
      .eq('is_active', true);
    if (excludeId) q = q.neq('id', excludeId);
    const { data, error } = await q;
    if (error || !data) return [];

    const conflicts = (data as any[]).filter(p =>
      (p.channel ?? null) === scope.channel
      && (p.department_id ?? null) === scope.department_id
      && (p.conversation_priority ?? null) === scope.conversation_priority
    );
    return conflicts.map(p =>
      `Posible conflicto con "${p.name}" (prioridad ${p.priority}): mismo canal/departamento/prioridad.`
    );
  },

  /**
   * Selección determinista de la política aplicable a una conversación.
   */
  async findMatchingPolicy(organizationId: string, ctx: PolicyMatchContext): Promise<SlaPolicy | null> {
    const policies = await this.list(organizationId, true);
    const active = policies.filter(p => p.is_active);
    if (active.length === 0) return null;

    const matches = active.filter(p =>
      (p.channel == null || p.channel === ctx.channel)
      && (p.department_id == null || p.department_id === ctx.departmentId)
      && (p.conversation_priority == null || p.conversation_priority === ctx.conversationPriority)
    );

    if (matches.length > 0) {
      matches.sort((a, b) =>
        a.priority - b.priority
        || specificity(b) - specificity(a)
        || a.created_at.localeCompare(b.created_at)
      );
      return matches[0];
    }

    return active.find(p => p.is_default) || null;
  },
};
