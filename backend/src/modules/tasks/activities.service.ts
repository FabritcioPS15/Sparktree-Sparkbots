import { supabase } from '../../core/config/supabase';
import { tasksService, TaskError } from './tasks.service';
import { ACTIVITY_TYPES, ActivityFilters, ActivityRecord } from './tasks.types';

const MAX_TITLE = 255;
const MAX_DESCRIPTION = 5000;

export class ActivitiesService {
  async createActivity(
    organizationId: string,
    input: {
      type?: string;
      title: string;
      description?: string | null;
      contact_id?: string | null;
      client_id?: string | null;
      conversation_id?: string | null;
      deal_id?: string | null;
      task_id?: string | null;
      occurred_at?: string | null;
    },
    actorId: string
  ): Promise<ActivityRecord> {
    const title = (input.title || '').trim();
    if (!title) throw new TaskError('El título es obligatorio');
    if (title.length > MAX_TITLE) throw new TaskError(`El título no puede exceder ${MAX_TITLE} caracteres`);
    if (input.description != null && input.description.length > MAX_DESCRIPTION) {
      throw new TaskError(`La descripción no puede exceder ${MAX_DESCRIPTION} caracteres`);
    }
    if (input.type && !ACTIVITY_TYPES.includes(input.type as any)) {
      throw new TaskError('Tipo de actividad inválido');
    }
    if (input.occurred_at) {
      const parsed = new Date(input.occurred_at);
      if (Number.isNaN(parsed.getTime())) throw new TaskError('Fecha de actividad inválida');
    }

    await tasksService.assertRelatedEntitiesInOrg(organizationId, {
      contact_id: input.contact_id,
      client_id: input.client_id,
      conversation_id: input.conversation_id,
      deal_id: input.deal_id,
    });

    // task_id debe existir dentro de la misma organización
    if (input.task_id) {
      await tasksService.getTask(organizationId, input.task_id);
    }

    const { data, error } = await supabase
      .from('organization_activities')
      .insert({
        organization_id: organizationId,
        type: input.type || 'note',
        title,
        description: input.description?.trim() || null,
        contact_id: input.contact_id || null,
        client_id: input.client_id || null,
        conversation_id: input.conversation_id || null,
        deal_id: input.deal_id || null,
        task_id: input.task_id || null,
        performed_by: actorId,
        occurred_at: input.occurred_at || new Date().toISOString(),
      })
      .select()
      .single();
    if (error) throw error;
    return data as ActivityRecord;
  }

  async listActivities(organizationId: string, filters: ActivityFilters) {
    const page = Math.max(filters.page || 1, 1);
    const limit = Math.min(Math.max(filters.limit || 20, 1), 100);
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('organization_activities')
      .select('*', { count: 'exact' })
      .eq('organization_id', organizationId);

    if (filters.type) query = query.eq('type', filters.type);
    if (filters.contact_id) query = query.eq('contact_id', filters.contact_id);
    if (filters.client_id) query = query.eq('client_id', filters.client_id);
    if (filters.conversation_id) query = query.eq('conversation_id', filters.conversation_id);
    if (filters.deal_id) query = query.eq('deal_id', filters.deal_id);
    if (filters.task_id) query = query.eq('task_id', filters.task_id);
    if (filters.performed_by) query = query.eq('performed_by', filters.performed_by);
    if (filters.from) query = query.gte('occurred_at', filters.from);
    if (filters.to) query = query.lte('occurred_at', filters.to);

    query = query.order('occurred_at', { ascending: false });

    const { data, error, count } = await query.range(from, to);
    if (error) throw error;
    return { activities: data || [], total: count || 0, page, limit };
  }

  async getActivity(organizationId: string, id: string): Promise<ActivityRecord> {
    const { data, error } = await supabase
      .from('organization_activities')
      .select('*')
      .eq('id', id)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new TaskError('Actividad no encontrada', 404);
    return data as ActivityRecord;
  }
}

export const activitiesService = new ActivitiesService();
