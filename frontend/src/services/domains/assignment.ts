import api from '../http';

// ============ Assignment / Agent workload endpoints ============
export const getAssignmentAgents = async () => {
  try {
    const response = await api.get('/assignment/agents');
    return response.data;
  } catch (error) {
    console.error('Error fetching assignment agents:', error);
    throw error;
  }
};

export const setAgentAvailability = async (isAvailable: boolean) => {
  try {
    const response = await api.post('/assignment/availability', { isAvailable });
    return response.data;
  } catch (error) {
    console.error('Error setting agent availability:', error);
    throw error;
  }
};

export const setAgentOnlineStatus = async (isOnline: boolean) => {
  try {
    const response = await api.post('/assignment/online-status', { isOnline });
    return response.data;
  } catch (error) {
    console.error('Error setting agent online status:', error);
    throw error;
  }
};

// ============ H2 — Motor de asignación ============

export interface AssignmentRule {
  id: string;
  name: string;
  description?: string | null;
  is_active: boolean;
  priority: number;
  rule_type: string;
  department_id?: string | null;
  channel?: string | null;
  conditions?: Record<string, any>;
  fallback_strategy?: string | null;
  agent_ids?: string[] | null;
  created_at?: string;
  updated_at?: string;
}

export const getAssignmentRules = async (includeInactive = true) => {
  const response = await api.get('/assignment/rules', { params: { includeInactive } });
  return response.data?.rules || [];
};

export const createAssignmentRule = async (payload: Partial<AssignmentRule>) => {
  const response = await api.post('/assignment/rules', payload);
  return response.data?.rule;
};

export const updateAssignmentRule = async (id: string, payload: Partial<AssignmentRule>) => {
  const response = await api.patch(`/assignment/rules/${id}`, payload);
  return response.data?.rule;
};

export const deleteAssignmentRule = async (id: string) => {
  const response = await api.delete(`/assignment/rules/${id}`);
  return response.data;
};

export const duplicateAssignmentRule = async (id: string) => {
  const response = await api.post(`/assignment/rules/${id}/duplicate`);
  return response.data?.rule;
};

export const reorderAssignmentRules = async (orderedIds: string[]) => {
  const response = await api.put('/assignment/rules/reorder', { orderedIds });
  return response.data?.rules || [];
};

export const simulateAssignment = async (payload: {
  channel?: string;
  department?: string;
  priority?: string;
  agentIds?: string[];
}) => {
  const response = await api.post('/assignment/simulate', payload);
  return response.data;
};

export const autoAssignConversation = async (conversationId: string) => {
  const response = await api.post('/assignment/auto-assign', { conversationId });
  return response.data;
};

export const rebalanceAssignments = async () => {
  const response = await api.post('/assignment/rebalance');
  return response.data;
};

export const getAssignmentHistory = async (params?: { page?: number; limit?: number; conversationId?: string }) => {
  const response = await api.get('/assignment/history', { params });
  return response.data;
};

export const setAgentStatus = async (status: 'online' | 'busy' | 'away' | 'offline') => {
  const response = await api.post('/assignment/status', { status });
  return response.data;
};

export interface Department {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  is_active?: boolean;
  department_members?: { user_id: string }[];
}

export const getDepartments = async () => {
  const response = await api.get('/assignment/departments');
  return response.data?.departments || [];
};

export const createDepartment = async (payload: { name: string; description?: string; color?: string; memberIds?: string[] }) => {
  const response = await api.post('/assignment/departments', payload);
  return response.data?.department;
};

export const updateDepartment = async (id: string, payload: Partial<Department> & { memberIds?: string[] }) => {
  const response = await api.patch(`/assignment/departments/${id}`, payload);
  return response.data?.department;
};

export const deleteDepartment = async (id: string) => {
  const response = await api.delete(`/assignment/departments/${id}`);
  return response.data;
};
