import api from '../http';

// ---------- Tipos (H4 — cola de trabajo del agente) ----------

export interface WorkQueueSlaMetric {
  targetSeconds: number | null;
  elapsedSeconds: number;
  remainingSeconds: number | null;
  breached: boolean;
  done: boolean;
}

export interface WorkQueueNextResponseMetric extends Omit<WorkQueueSlaMetric, 'done'> {
  pending: boolean;
}

export interface WorkQueueConversation {
  id: string;
  contactName: string;
  phone: string | null;
  platform: string | null;
  priority: string;
  department: string | null;
  lastMessageAt: string | null;
  slaStatus: string | null;
  slaRemainingSeconds: number | null;
  slaPaused: boolean;
  lastMessage?: string | null;
  lastMessageDirection?: string | null;
  unreadCount?: number;
  needsReply?: boolean;
}

export interface WorkQueueSlaAttention extends WorkQueueConversation {
  policyName: string | null;
  firstResponse: WorkQueueSlaMetric | null;
  nextResponse?: WorkQueueNextResponseMetric | null;
  resolution: WorkQueueSlaMetric | null;
  pauseReason: string | null;
}

export interface WorkQueueTask {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | string;
  priority: string;
  dueAt: string | null;
  overdue: boolean;
  dueToday: boolean;
  conversationId: string | null;
  contactId: string | null;
}

export interface WorkQueueSummary {
  openConversations: number;
  unreadMessages?: number;
  needsReply?: number;
  slaActive: number;
  slaWarning: number;
  slaBreached: number;
  slaPaused: number;
  tasksPending: number;
  tasksInProgress: number;
  tasksOverdue: number;
  tasksDueToday: number;
  unassignedOpen: number;
}

export interface WorkQueue {
  generatedAt: string;
  summary: WorkQueueSummary;
  slaAttention: WorkQueueSlaAttention[];
  conversations: WorkQueueConversation[];
  tasks: WorkQueueTask[];
  unassigned: WorkQueueConversation[];
  sections?: { tasks: boolean; unassigned: boolean };
  sectionErrors?: { sla?: string; tasks?: string; unassigned?: string; messages?: string };
}

export const getMyWorkQueue = async (): Promise<WorkQueue> => {
  const res = await api.get('/work-queue');
  return res.data as WorkQueue;
};
