import api from '../http';

// ---------- Tipos ----------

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
  created_at: string;
  updated_at: string;
}

export interface SlaPolicyInput {
  name: string;
  description?: string;
  is_active?: boolean;
  is_default?: boolean;
  priority?: number;
  channel?: string | null;
  department_id?: string | null;
  conversation_priority?: string | null;
  first_response_target_seconds?: number | null;
  next_response_target_seconds?: number | null;
  resolution_target_seconds?: number | null;
  business_hours_mode?: 'calendar' | 'business';
  pause_outside_business_hours?: boolean;
  pause_waiting_customer?: boolean;
  warning_threshold_percent?: number;
  escalation_config?: Record<string, any>;
}

export interface SlaConversationState {
  conversationId: string;
  slaId: string;
  cycle: number;
  status: 'active' | 'warning' | 'breached' | 'paused' | 'completed' | 'cancelled';
  policyName: string | null;
  firstResponse: {
    targetSeconds: number | null;
    elapsedSeconds: number;
    remainingSeconds: number | null;
    breached: boolean;
    done: boolean;
  };
  nextResponse: {
    targetSeconds: number | null;
    elapsedSeconds: number;
    remainingSeconds: number | null;
    breached: boolean;
    pending: boolean;
  } | null;
  resolution: {
    targetSeconds: number | null;
    elapsedSeconds: number;
    remainingSeconds: number | null;
    breached: boolean;
    done: boolean;
  };
  paused: boolean;
  pauseReason: string | null;
}

export interface SlaSummary {
  totalTracked: number;
  active: number;
  warning: number;
  breached: number;
  paused: number;
  completed: number;
  compliancePct: number | null;
  avgFirstResponseSeconds: number | null;
  avgResolutionSeconds: number | null;
  cyclesMeasured: number;
}

export interface SlaCompliancePoint {
  date: string;
  total: number;
  breached: number;
  compliancePct: number | null;
}

export interface SlaBreakdownRow {
  key: string;
  total: number;
  breached: number;
  compliancePct: number | null;
  avgFirstResponseSeconds: number | null;
  avgResolutionSeconds: number | null;
}

export interface SlaAttentionItem {
  conversationId: string;
  slaId: string;
  cycle: number;
  status: string;
  cycleStartedAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  pausedSeconds: number;
  channel: string | null;
  agentId: string | null;
  priority: string | null;
  ageSeconds: number;
}

export interface BusinessInterval {
  id: string;
  organization_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  label: string | null;
}

export interface BusinessDayException {
  id: string;
  organization_id: string;
  exception_date: string;
  is_closed: boolean;
  open_time: string | null;
  close_time: string | null;
  label: string | null;
}

export interface OrgSchedule {
  timezone: string;
  intervals: { dayOfWeek: number; startMinutes: number; endMinutes: number; label?: string | null }[];
  exceptions: { date: string; isClosed: boolean; openMinutes?: number | null; closeMinutes?: number | null; label?: string | null }[];
}

// ---------- Políticas ----------

export const getSlaPolicies = async (includeInactive = false): Promise<SlaPolicy[]> => {
  const res = await api.get('/sla/policies', { params: { includeInactive } });
  return res.data?.policies || [];
};

export const createSlaPolicy = async (data: SlaPolicyInput) => {
  const res = await api.post('/sla/policies', data);
  return res.data;
};

export const updateSlaPolicy = async (id: string, data: Partial<SlaPolicyInput>) => {
  const res = await api.put(`/sla/policies/${id}`, data);
  return res.data;
};

export const deleteSlaPolicy = async (id: string) => {
  const res = await api.delete(`/sla/policies/${id}`);
  return res.data;
};

export const duplicateSlaPolicy = async (id: string) => {
  const res = await api.post(`/sla/policies/${id}/duplicate`);
  return res.data;
};

// ---------- Estados SLA ----------

export const getSlaStates = async (ids?: string[]): Promise<SlaConversationState[]> => {
  const res = await api.get('/sla/conversations', {
    params: ids?.length ? { ids: ids.join(',') } : {},
  });
  return res.data?.states || [];
};

export const getSlaConversationDetail = async (id: string) => {
  const res = await api.get(`/sla/conversations/${id}`);
  return res.data;
};

export const pauseSlaConversation = async (id: string, reason?: string) => {
  const res = await api.post(`/sla/conversations/${id}/pause`, { reason });
  return res.data;
};

export const resumeSlaConversation = async (id: string) => {
  const res = await api.post(`/sla/conversations/${id}/resume`);
  return res.data;
};

// ---------- Dashboard ----------

export interface SlaDashboardFilters {
  from?: string;
  to?: string;
  channel?: string;
  departmentId?: string;
  agentId?: string;
  priority?: string;
  status?: string;
}

export const getSlaSummary = async (filters?: SlaDashboardFilters): Promise<SlaSummary> => {
  const res = await api.get('/sla/dashboard/summary', { params: filters });
  return res.data;
};

export const getSlaCompliance = async (days = 30, filters?: SlaDashboardFilters): Promise<SlaCompliancePoint[]> => {
  const res = await api.get('/sla/dashboard/compliance', { params: { days, ...filters } });
  return res.data || [];
};

export const getSlaBreakdown = async (groupBy: 'agent' | 'department' | 'channel' | 'priority', filters?: SlaDashboardFilters): Promise<SlaBreakdownRow[]> => {
  const res = await api.get('/sla/dashboard/breakdown', { params: { groupBy, ...filters } });
  return res.data || [];
};

export const getSlaAttention = async (filters?: SlaDashboardFilters, limit = 100): Promise<SlaAttentionItem[]> => {
  const res = await api.get('/sla/dashboard/attention', { params: { ...filters, limit } });
  return res.data || [];
};

// ---------- Business Hours ----------

export const getBusinessIntervals = async (): Promise<BusinessInterval[]> => {
  const res = await api.get('/sla/business-hours/intervals');
  return res.data?.intervals || [];
};

export const createBusinessInterval = async (data: {
  day_of_week: number; start_time: string; end_time: string; label?: string;
}) => {
  const res = await api.post('/sla/business-hours/intervals', data);
  return res.data;
};

export const deleteBusinessInterval = async (id: string) => {
  const res = await api.delete(`/sla/business-hours/intervals/${id}`);
  return res.data;
};

export const getBusinessExceptions = async (): Promise<BusinessDayException[]> => {
  const res = await api.get('/sla/business-hours/exceptions');
  return res.data?.exceptions || [];
};

export const saveBusinessException = async (data: {
  exception_date: string; is_closed?: boolean; open_time?: string | null; close_time?: string | null; label?: string;
}) => {
  const res = await api.post('/sla/business-hours/exceptions', data);
  return res.data;
};

export const deleteBusinessException = async (id: string) => {
  const res = await api.delete(`/sla/business-hours/exceptions/${id}`);
  return res.data;
};

export const getOrgSchedule = async (): Promise<OrgSchedule> => {
  const res = await api.get('/sla/business-hours/schedule');
  return res.data;
};

export const setOrgTimezone = async (timezone: string) => {
  const res = await api.put('/sla/business-hours/timezone', { timezone });
  return res.data;
};
