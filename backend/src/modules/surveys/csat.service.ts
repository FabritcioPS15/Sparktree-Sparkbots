import { randomUUID } from 'crypto';
import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';

/**
 * H6 — Encuestas CSAT post-resolución.
 *
 * - createSurveyForConversation: idempotente (UNIQUE org+conversation en 018;
 *   además check previo). Se invoca best-effort al cerrar una conversación.
 * - getPublicSurvey/submitSurvey: endpoint público por token; expone solo
 *   datos mínimos (nombre de org + estado). La respuesta es idempotente:
 *   una vez 'responded' no se puede volver a evaluar.
 * - listSurveys/getCsatStats: consultas admin acotadas a la organización.
 *
 * Si la tabla no existe aún (pre-018), las funciones públicas devuelven
 * 'unavailable' y las admin devuelven vacío — sin romper el flujo de cierre.
 */

const SURVEY_TTL_DAYS = 7;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CsatSurveyRow {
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
}

const isExpired = (row: Pick<CsatSurveyRow, 'expires_at' | 'status'>, now = Date.now()) =>
  row.status === 'pending' && new Date(row.expires_at).getTime() <= now;

const publicView = (row: CsatSurveyRow | null, orgName: string | null) => {
  if (!row) return { status: 'invalid' as const };
  if (row.status === 'responded') return { status: 'responded' as const, rating: row.rating };
  if (row.status !== 'pending' || isExpired(row)) return { status: 'expired' as const };
  return { status: 'pending' as const, organizationName: orgName };
};

export const csatService = {
  /**
   * Crea la encuesta al cerrar una conversación. Devuelve la fila creada o null
   * si ya existía / la tabla no existe / la conversación no aplica.
   */
  async createSurveyForConversation(orgId: string, conversationId: string): Promise<CsatSurveyRow | null> {
    const { data: conv, error: convError } = await supabase
      .from('conversations')
      .select('id, contact_id, assigned_to, platform_type, status')
      .eq('id', conversationId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (convError || !conv || conv.status !== 'closed') return null;

    const { data: existing, error: existError } = await supabase
      .from('csat_surveys')
      .select('id, status')
      .eq('organization_id', orgId)
      .eq('conversation_id', conversationId)
      .maybeSingle();
    if (existError) {
      if (isMissingRelation(existError)) return null;
      throw existError;
    }
    if (existing) return null; // idempotente: una encuesta por conversación

    const expiresAt = new Date(Date.now() + SURVEY_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('csat_surveys')
      .insert({
        organization_id: orgId,
        conversation_id: conversationId,
        contact_id: conv.contact_id || null,
        agent_id: conv.assigned_to || null,
        token: randomUUID(),
        status: 'pending',
        channel: conv.platform_type || null,
        expires_at: expiresAt,
      })
      .select()
      .single();
    if (error) {
      // Carrera concurrente → UNIQUE violado: tratar como idempotente.
      if (error.code === '23505') return null;
      if (isMissingRelation(error)) return null;
      throw error;
    }
    return data as CsatSurveyRow;
  },

  /** Busca la encuesta existente de una conversación (para obtener su token). */
  async getSurveyForConversation(orgId: string, conversationId: string): Promise<CsatSurveyRow | null> {
    const { data, error } = await supabase
      .from('csat_surveys')
      .select('*')
      .eq('organization_id', orgId)
      .eq('conversation_id', conversationId)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error)) return null;
      throw error;
    }
    return (data as CsatSurveyRow) || null;
  },

  /** Vista pública mínima por token (sin auth). */
  async getPublicSurvey(token: string) {
    if (!UUID_RE.test(token)) return { status: 'invalid' as const };
    const { data: row, error } = await supabase
      .from('csat_surveys')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error)) return { status: 'unavailable' as const };
      throw error;
    }
    if (!row) return { status: 'invalid' as const };

    let orgName: string | null = null;
    const { data: org } = await supabase
      .from('organizations')
      .select('name')
      .eq('id', row.organization_id)
      .maybeSingle();
    orgName = org?.name || null;

    // Marcar expired perezosamente si corresponde (best-effort, no bloquea).
    if (isExpired(row)) {
      void supabase.from('csat_surveys')
        .update({ status: 'expired', updated_at: new Date().toISOString() })
        .eq('id', row.id)
        .then(() => undefined);
    }
    return publicView(row as CsatSurveyRow, orgName);
  },

  /** Registra la respuesta del cliente. Idempotente: responded no se re-evalúa. */
  async submitSurvey(token: string, input: { rating: number; comment?: string }) {
    if (!UUID_RE.test(token)) return { ok: false as const, error: 'token_invalido' };
    const rating = Math.trunc(Number(input.rating));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { ok: false as const, error: 'rating_invalido' };
    }
    const comment = typeof input.comment === 'string' ? input.comment.trim().slice(0, 1000) : '';

    const { data: row, error } = await supabase
      .from('csat_surveys')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error)) return { ok: false as const, error: 'no_disponible' };
      throw error;
    }
    if (!row) return { ok: false as const, error: 'token_invalido' };
    if (row.status === 'responded') return { ok: true as const, alreadyResponded: true };
    if (row.status !== 'pending' || isExpired(row)) {
      return { ok: false as const, error: 'encuesta_cerrada' };
    }

    const { error: updateError } = await supabase
      .from('csat_surveys')
      .update({
        status: 'responded',
        rating,
        comment: comment || null,
        responded_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('status', 'pending'); // guarda contra doble submit concurrente
    if (updateError) throw updateError;
    return { ok: true as const, alreadyResponded: false };
  },

  /** Listado admin con datos del contacto/agente (acotado por org). */
  async listSurveys(orgId: string, filters: { status?: string; from?: string; to?: string; limit?: number; offset?: number } = {}) {
    let q = supabase
      .from('csat_surveys')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });
    if (filters.status && ['pending', 'responded', 'expired', 'disabled'].includes(filters.status)) {
      q = q.eq('status', filters.status);
    }
    if (filters.from) q = q.gte('created_at', filters.from);
    if (filters.to) q = q.lte('created_at', filters.to);
    const limit = Math.min(Math.max(filters.limit || 50, 1), 200);
    const offset = Math.max(filters.offset || 0, 0);
    const { data, error, count } = await q.range(offset, offset + limit - 1);
    if (error) {
      if (isMissingRelation(error)) return { surveys: [], total: 0, unavailable: true };
      throw error;
    }
    const rows = data || [];

    // Enriquecer con nombre de contacto y agente (sin FK en el esquema → lookup manual).
    const contactIds = [...new Set(rows.map((r: any) => r.contact_id).filter(Boolean))];
    const agentIds = [...new Set(rows.map((r: any) => r.agent_id).filter(Boolean))];
    const [contactsRes, agentsRes] = await Promise.all([
      contactIds.length
        ? supabase.from('contacts').select('id, profile_name, phone_number').in('id', contactIds)
        : Promise.resolve({ data: [] as any[] }),
      agentIds.length
        ? supabase.from('users').select('id, name, email').in('id', agentIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const contactMap = new Map((contactsRes.data || []).map((c: any) => [c.id, c]));
    const agentMap = new Map((agentsRes.data || []).map((u: any) => [u.id, u]));

    const surveys = rows.map((r: any) => ({
      ...r,
      contact: r.contact_id ? contactMap.get(r.contact_id) || null : null,
      agent: r.agent_id ? agentMap.get(r.agent_id) || null : null,
    }));
    return { surveys, total: count ?? surveys.length, unavailable: false };
  },

  /** Estadísticas CSAT de la organización. */
  async getCsatStats(orgId: string, days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('csat_surveys')
      .select('rating, status, agent_id, created_at')
      .eq('organization_id', orgId)
      .gte('created_at', since);
    if (error) {
      if (isMissingRelation(error)) {
        return { unavailable: true, days, total: 0, responded: 0, avgRating: null, distribution: {}, byAgent: [] };
      }
      throw error;
    }
    const rows = data || [];
    const responded = rows.filter((r: any) => r.status === 'responded' && r.rating != null);
    const avg = responded.length
      ? responded.reduce((acc: number, r: any) => acc + r.rating, 0) / responded.length
      : null;
    const distribution: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    const agentMap = new Map<string, { total: number; sum: number }>();
    for (const r of responded as any[]) {
      distribution[String(r.rating)] = (distribution[String(r.rating)] || 0) + 1;
      const key = r.agent_id || 'unassigned';
      const cur = agentMap.get(key) || { total: 0, sum: 0 };
      cur.total += 1; cur.sum += r.rating;
      agentMap.set(key, cur);
    }
    return {
      unavailable: false,
      days,
      total: rows.length,
      responded: responded.length,
      pending: rows.filter((r: any) => r.status === 'pending').length,
      avgRating: avg != null ? Math.round(avg * 100) / 100 : null,
      distribution,
      byAgent: [...agentMap.entries()].map(([agentId, v]) => ({
        agentId, responses: v.total, avgRating: Math.round((v.sum / v.total) * 100) / 100,
      })).sort((a, b) => b.avgRating - a.avgRating),
    };
  },
};
