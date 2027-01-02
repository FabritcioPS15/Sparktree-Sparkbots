import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';
import {
  TASK_TYPES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TaskFilters,
  TaskRecord,
} from './tasks.types';

export class TaskError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'TaskError';
    this.statusCode = statusCode;
  }
}

const MAX_TITLE = 255;
const MAX_DESCRIPTION = 5000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RELATED_TABLES: Record<string, string> = {
  contact_id: 'contacts',
  client_id: 'crm_clients',
  conversation_id: 'conversations',
  deal_id: 'crm_deals',
};

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export class TasksService {
  /**
   * Valida que los IDs relacionados existan y pertenezcan a la organización.
   * Un UUID válido de otra organización se rechaza aquí (defensa además de la FK).
   */
  async assertRelatedEntitiesInOrg(
    organizationId: string,
    refs: Partial<Record<keyof typeof RELATED_TABLES, string | null | undefined>>
  ): Promise<void> {
    for (const [field, table] of Object.entries(RELATED_TABLES)) {
      const value = refs[field as keyof typeof RELATED_TABLES];
      if (!value) continue;
      if (!isUuid(value)) throw new TaskError(`${field} inválido`);
      const { data, error } = await supabase
        .from(table)
        .select('id')
        .eq('id', value)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new TaskError('Entidad relacionada no encontrada en la organización', 404);
    }
  }

  async assertUserInOrg(organizationId: string, userId: string): Promise<void> {
    if (!isUuid(userId)) throw new TaskError('Usuario inválido');
    const { data, error } = await supabase
      .from('organization_members')
      .select('user_id')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    if (error) {
      if (!isMissingRelation(error)) throw error;
      // organization_members aún no existe (migración 008 pendiente en este
      // entorno): fallback al modelo legacy users.organization_id, igual que
      // access/membership.getUserMemberships.
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id')
        .eq('id', userId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (userError) throw userError;
      if (!user) throw new TaskError('El responsable no es miembro activo de la organización', 403);
      return;
    }
    if (!data) throw new TaskError('El responsable no es miembro activo de la organización', 403);
  }

  private validatePayload(input: {
    title?: string;
    description?: string | null;
    type?: string;
    priority?: string;
    status?: string;
    due_at?: string | null;
  }): void {
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) throw new TaskError('El título es obligatorio');
      if (title.length > MAX_TITLE) throw new TaskError(`El título no puede exceder ${MAX_TITLE} caracteres`);
    }
    if (input.description != null && input.description.length > MAX_DESCRIPTION) {
      throw new TaskError(`La descripción no puede exceder ${MAX_DESCRIPTION} caracteres`);
    }
    if (input.type !== undefined && !TASK_TYPES.includes(input.type as any)) {
      throw new TaskError('Tipo de tarea inválido');
    }
    if (input.priority !== undefined && !TASK_PRIORITIES.includes(input.priority as any)) {
      throw new TaskError('Prioridad inválida');
    }
    if (input.status !== undefined && !TASK_STATUSES.includes(input.status as any)) {
      throw new TaskError('Estado inválido');
    }
    if (input.due_at != null && input.due_at !== '') {
      const parsed = new Date(input.due_at);
      if (Number.isNaN(parsed.getTime())) throw new TaskError('Fecha límite inválida');
    }
  }

  async listTasks(organizationId: string, filters: TaskFilters) {
    const page = Math.max(filters.page || 1, 1);
    const limit = Math.min(Math.max(filters.limit || 20, 1), 100);
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('organization_tasks')
      .select('*', { count: 'exact' })
      .eq('organization_id', organizationId)
      .is('deleted_at', null);

    if (filters.status) query = query.eq('status', filters.status);
    if (filters.priority) query = query.eq('priority', filters.priority);
    if (filters.assigned_to) query = query.eq('assigned_to', filters.assigned_to);
    if (filters.unassigned) query = query.is('assigned_to', null);
    if (filters.contact_id) query = query.eq('contact_id', filters.contact_id);
    if (filters.client_id) query = query.eq('client_id', filters.client_id);
    if (filters.conversation_id) query = query.eq('conversation_id', filters.conversation_id);
    if (filters.deal_id) query = query.eq('deal_id', filters.deal_id);
    if (filters.due_from) query = query.gte('due_at', filters.due_from);
    if (filters.due_to) query = query.lte('due_at', filters.due_to);
    if (filters.overdue) {
      query = query
        .in('status', ['pending', 'in_progress'])
        .lt('due_at', new Date().toISOString())
        .not('due_at', 'is', null);
    }
    if (filters.search?.trim()) {
      const term = filters.search.trim().replace(/[%,()]/g, '');
      if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
    }

    const sortColumn = ['due_at', 'created_at', 'updated_at', 'priority'].includes(filters.sort || '')
      ? filters.sort!
      : 'created_at';
    query = query.order(sortColumn, { ascending: !['created_at', 'updated_at'].includes(sortColumn), nullsFirst: false });

    const { data, error, count } = await query.range(from, to);
    if (error) throw error;
    return { tasks: data || [], total: count || 0, page, limit };
  }

  /** Tareas donde el usuario es responsable o creador (filtro "mis tareas"). */
  async listMyTasks(organizationId: string, userId: string, filters: TaskFilters) {
    const page = Math.max(filters.page || 1, 1);
    const limit = Math.min(Math.max(filters.limit || 20, 1), 100);
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('organization_tasks')
      .select('*', { count: 'exact' })
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .or(`assigned_to.eq.${userId},created_by.eq.${userId}`);

    if (filters.status) query = query.eq('status', filters.status);
    if (filters.priority) query = query.eq('priority', filters.priority);
    if (filters.due_from) query = query.gte('due_at', filters.due_from);
    if (filters.due_to) query = query.lte('due_at', filters.due_to);
    if (filters.search?.trim()) {
      const term = filters.search.trim().replace(/[%,()]/g, '');
      if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
    }
    query = query.order('due_at', { ascending: true, nullsFirst: false });

    const { data, error, count } = await query.range(from, to);
    if (error) throw error;
    return { tasks: data || [], total: count || 0, page, limit };
  }

  async getTask(organizationId: string, id: string): Promise<TaskRecord> {
    const { data, error } = await supabase
      .from('organization_tasks')
      .select('*')
      .eq('id', id)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new TaskError('Tarea no encontrada', 404);
    return data as TaskRecord;
  }

  async createTask(
    organizationId: string,
    input: {
      title: string;
      description?: string | null;
      type?: string;
      priority?: string;
      assigned_to?: string | null;
      contact_id?: string | null;
      client_id?: string | null;
      conversation_id?: string | null;
      deal_id?: string | null;
      due_at?: string | null;
    },
    actorId: string
  ): Promise<TaskRecord> {
    this.validatePayload(input);
    await this.assertRelatedEntitiesInOrg(organizationId, input);
    if (input.assigned_to) await this.assertUserInOrg(organizationId, input.assigned_to);

    const { data, error } = await supabase
      .from('organization_tasks')
      .insert({
        organization_id: organizationId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        type: input.type || 'general',
        priority: input.priority || 'normal',
        status: 'pending',
        assigned_to: input.assigned_to || null,
        created_by: actorId,
        contact_id: input.contact_id || null,
        client_id: input.client_id || null,
        conversation_id: input.conversation_id || null,
        deal_id: input.deal_id || null,
        due_at: input.due_at || null,
      })
      .select()
      .single();
    if (error) throw error;
    return data as TaskRecord;
  }

  async updateTask(
    organizationId: string,
    id: string,
    updates: Partial<{
      title: string;
      description: string | null;
      type: string;
      priority: string;
      status: string;
      assigned_to: string | null;
      contact_id: string | null;
      client_id: string | null;
      conversation_id: string | null;
      deal_id: string | null;
      due_at: string | null;
    }>,
    actorId: string
  ): Promise<TaskRecord> {
    const current = await this.getTask(organizationId, id);
    this.validatePayload(updates);

    const refs: Record<string, string | null | undefined> = {};
    for (const field of ['contact_id', 'client_id', 'conversation_id', 'deal_id'] as const) {
      if (updates[field] !== undefined) refs[field] = updates[field];
    }
    await this.assertRelatedEntitiesInOrg(organizationId, refs);
    if (updates.assigned_to) await this.assertUserInOrg(organizationId, updates.assigned_to);

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    const allowed = ['title', 'description', 'type', 'priority', 'due_at', 'contact_id', 'client_id', 'conversation_id', 'deal_id'] as const;
    for (const field of allowed) {
      if (updates[field] !== undefined) {
        patch[field] = field === 'title' ? updates.title!.trim() : updates[field];
      }
    }
    if (updates.description !== undefined) patch.description = updates.description?.trim() || null;
    if (updates.due_at !== undefined) patch.due_at = updates.due_at || null;

    // Transiciones de estado con timestamps consistentes
    const nextStatus = updates.status;
    if (nextStatus && nextStatus !== current.status) {
      patch.status = nextStatus;
      if (nextStatus === 'completed') {
        patch.completed_at = new Date().toISOString();
        patch.completed_by = actorId;
        patch.cancelled_at = null;
      } else if (nextStatus === 'cancelled') {
        patch.cancelled_at = new Date().toISOString();
        patch.completed_at = null;
        patch.completed_by = null;
      } else {
        // reopen / back to pending|in_progress
        patch.completed_at = null;
        patch.completed_by = null;
        patch.cancelled_at = null;
      }
    }

    const { data, error } = await supabase
      .from('organization_tasks')
      .update(patch)
      .eq('id', id)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .select()
      .single();
    if (error) throw error;
    return data as TaskRecord;
  }

  async assignTask(
    organizationId: string,
    id: string,
    assigneeId: string | null,
    actorId: string
  ): Promise<TaskRecord> {
    if (assigneeId) await this.assertUserInOrg(organizationId, assigneeId);
    const { data, error } = await supabase
      .from('organization_tasks')
      .update({ assigned_to: assigneeId, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .select()
      .single();
    if (error) throw error;
    if (!data) throw new TaskError('Tarea no encontrada', 404);
    return data as TaskRecord;
  }

  async setStatus(organizationId: string, id: string, status: 'completed' | 'pending' | 'in_progress' | 'cancelled', actorId: string) {
    return this.updateTask(organizationId, id, { status }, actorId);
  }

  /** Soft delete: la tarea se oculta pero el historial de actividades se conserva. */
  async deleteTask(organizationId: string, id: string): Promise<void> {
    await this.getTask(organizationId, id);
    const { error } = await supabase
      .from('organization_tasks')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', organizationId);
    if (error) throw error;
  }
}

export const tasksService = new TasksService();
