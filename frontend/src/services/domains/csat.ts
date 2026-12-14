import api from '../http';

// ---------- Tipos (H6 — encuestas CSAT post-resolución) ----------

export interface CsatSurvey {
  id: string;
  organization_id: string;
  conversation_id: string;
  contact_id: string | null;
  agent_id: string | null;
  token: string;
  status: 'pending' | 'responded' | 'expired' | 'disabled';
  rating: number | null;
  comment: string | null;
  channel: string | null;
  sent_at: string;
  responded_at: string | null;
  expires_at: string;
  created_at: string;
  contact?: { id: string; profile_name: string | null; phone_number: string | null } | null;
  agent?: { id: string; name: string | null; email: string | null } | null;
}

export interface CsatStats {
  unavailable: boolean;
  days: number;
  total: number;
  responded: number;
  pending: number;
  avgRating: number | null;
  distribution: Record<string, number>;
  byAgent: Array<{ agentId: string; responses: number; avgRating: number }>;
}

export interface CsatListResult {
  surveys: CsatSurvey[];
  total: number;
  unavailable: boolean;
}

export type PublicSurveyView =
  | { status: 'pending'; organizationName: string | null }
  | { status: 'responded'; rating: number | null }
  | { status: 'expired' }
  | { status: 'invalid' }
  | { status: 'unavailable' };

// ---------- API pública (sin auth — el cliente final califica desde el link) ----------

export const getPublicSurvey = async (token: string): Promise<PublicSurveyView> => {
  const res = await api.get(`/public/surveys/${token}`);
  return res.data as PublicSurveyView;
};

export const submitPublicSurvey = async (token: string, input: { rating: number; comment?: string }) => {
  const res = await api.post(`/public/surveys/${token}/respond`, input);
  return res.data as { success: boolean; alreadyResponded: boolean };
};

// ---------- API admin ----------

export const listSurveys = async (params?: { status?: string; from?: string; to?: string; limit?: number; offset?: number }): Promise<CsatListResult> => {
  const res = await api.get('/surveys', { params });
  return res.data as CsatListResult;
};

export const getCsatStats = async (days = 30): Promise<CsatStats> => {
  const res = await api.get('/surveys/stats', { params: { days } });
  return res.data as CsatStats;
};

export const createSurveyForConversation = async (conversationId: string): Promise<{ survey: CsatSurvey }> => {
  const res = await api.post(`/surveys/${conversationId}`);
  return res.data as { survey: CsatSurvey };
};

/** Envía el link de la encuesta por el canal de la conversación (manual desde Inbox). */
export const sendSurveyLink = async (conversationId: string): Promise<{ success: boolean; surveyId: string; token: string }> => {
  const res = await api.post(`/surveys/${conversationId}/send`);
  return res.data as { success: boolean; surveyId: string; token: string };
};
