export const TASK_TYPES = ['general', 'call', 'meeting', 'follow_up', 'email', 'other'] as const;
export const TASK_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const TASK_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled'] as const;

export const ACTIVITY_TYPES = ['call', 'meeting', 'follow_up', 'email', 'note', 'status_change', 'other'] as const;

export type TaskType = (typeof TASK_TYPES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface TaskRecord {
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  type: TaskType;
  priority: TaskPriority;
  status: TaskStatus;
  assigned_to: string | null;
  created_by: string | null;
  contact_id: string | null;
  client_id: string | null;
  conversation_id: string | null;
  deal_id: string | null;
  due_at: string | null;
  completed_at: string | null;
  completed_by: string | null;
  cancelled_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityRecord {
  id: string;
  organization_id: string;
  type: ActivityType;
  title: string;
  description: string | null;
  contact_id: string | null;
  client_id: string | null;
  conversation_id: string | null;
  deal_id: string | null;
  task_id: string | null;
  performed_by: string | null;
  occurred_at: string;
  created_at: string;
}

export interface TaskFilters {
  status?: string;
  priority?: string;
  assigned_to?: string;
  unassigned?: boolean;
  overdue?: boolean;
  contact_id?: string;
  client_id?: string;
  conversation_id?: string;
  deal_id?: string;
  due_from?: string;
  due_to?: string;
  search?: string;
  page?: number;
  limit?: number;
  sort?: string;
}

export interface ActivityFilters {
  type?: string;
  contact_id?: string;
  client_id?: string;
  conversation_id?: string;
  deal_id?: string;
  task_id?: string;
  performed_by?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}
