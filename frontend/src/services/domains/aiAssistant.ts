import api from '../http';

// ---------- Tipos (H7 — asistente IA en conversaciones) ----------

export interface AiSuggestion {
  suggestion: string;
  provider: string;
  model: string;
}

export interface AiSummary {
  summary: string;
  provider: string;
  model: string;
}

export interface AutoReplyState {
  enabled: boolean;
  available: boolean;
}

export const getAiStatus = async (): Promise<{ available: boolean }> => {
  const res = await api.get('/ai-assistant/status');
  return res.data as { available: boolean };
};

export const suggestReply = async (conversationId: string): Promise<AiSuggestion> => {
  const res = await api.post(`/ai-assistant/conversations/${conversationId}/suggest`);
  return res.data as AiSuggestion;
};

export const summarizeConversation = async (conversationId: string): Promise<AiSummary> => {
  const res = await api.post(`/ai-assistant/conversations/${conversationId}/summarize`);
  return res.data as AiSummary;
};

export const getAutoReply = async (conversationId: string): Promise<AutoReplyState> => {
  const res = await api.get(`/ai-assistant/conversations/${conversationId}/auto-reply`);
  return res.data as AutoReplyState;
};

export const setAutoReply = async (conversationId: string, enabled: boolean): Promise<{ enabled: boolean }> => {
  const res = await api.put(`/ai-assistant/conversations/${conversationId}/auto-reply`, { enabled });
  return res.data as { enabled: boolean };
};

// ---------- Prompt personalizado del asistente (H7, migración 020) ----------

export const getAssistantPrompt = async (): Promise<{ prompt: string; available: boolean }> => {
  const res = await api.get('/ai-assistant/prompt');
  return res.data as { prompt: string; available: boolean };
};

export const setAssistantPrompt = async (prompt: string): Promise<{ prompt: string }> => {
  const res = await api.put('/ai-assistant/prompt', { prompt });
  return res.data as { prompt: string };
};
