import api from '../http';

// ============ Tasks ============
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

const toParams = (filters: TaskFilters = {}) => {
  const params: Record<string, any> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue;
    params[key] = value;
  }
  return params;
};

export const getTasks = async (filters: TaskFilters = {}) => {
  const response = await api.get('/tasks', { params: toParams(filters) });
  return response.data as { tasks: any[]; total: number; page: number; limit: number };
};

export const getMyTasks = async (filters: TaskFilters = {}) => {
  const response = await api.get('/tasks/mine', { params: toParams(filters) });
  return response.data as { tasks: any[]; total: number; page: number; limit: number };
};

export const getTask = async (id: string) => {
  const response = await api.get(`/tasks/${id}`);
  return response.data.task;
};

export const createTask = async (data: any) => {
  const response = await api.post('/tasks', data);
  return response.data.task;
};

export const updateTask = async (id: string, data: any) => {
  const response = await api.patch(`/tasks/${id}`, data);
  return response.data.task;
};

export const assignTask = async (id: string, assignedTo: string | null) => {
  const response = await api.patch(`/tasks/${id}/assign`, { assigned_to: assignedTo });
  return response.data.task;
};

export const completeTask = async (id: string) => {
  const response = await api.patch(`/tasks/${id}/complete`);
  return response.data.task;
};

export const reopenTask = async (id: string) => {
  const response = await api.patch(`/tasks/${id}/reopen`);
  return response.data.task;
};

export const cancelTask = async (id: string) => {
  const response = await api.patch(`/tasks/${id}/cancel`);
  return response.data.task;
};

export const deleteTask = async (id: string) => {
  const response = await api.delete(`/tasks/${id}`);
  return response.data;
};

// ============ Activities ============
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

export const getActivities = async (filters: ActivityFilters = {}) => {
  const response = await api.get('/activities', { params: toParams(filters as TaskFilters) });
  return response.data as { activities: any[]; total: number; page: number; limit: number };
};

export const createActivity = async (data: any) => {
  const response = await api.post('/activities', data);
  return response.data.activity;
};
