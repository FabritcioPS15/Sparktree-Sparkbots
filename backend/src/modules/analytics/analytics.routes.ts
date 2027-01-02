import express from 'express';
import { supabase } from '../../core/config/supabase';
import { calculateLeadScore } from '../leads/leadScore';
import { generateOrgText } from '../chat/aiAssistant.service';

const router = express.Router();

const getOrgId = (req: any) => (req as any).organizationId;

// Canales del frontend → platform_type en BD. null = legado/WhatsApp QR.
const CHANNEL_PLATFORM_TYPES: Record<string, Array<string | null>> = {
  whatsapp: ['whatsapp', 'whatsapp_cloud', null],
  instagram: ['instagram'],
  tiktok: ['tiktok'],
  telegram: ['telegram'],
  messenger: ['facebook_messenger'],
};

// PostgREST devuelve máx. 1000 filas por consulta: paginar para no truncar
// mensajes/conversaciones/contactos/ejecuciones en organizaciones grandes.
const supabasePageSize = 1000;
const fetchAllPages = async (build: () => any): Promise<any[]> => {
  const rows: any[] = [];
  for (let from = 0; ; from += supabasePageSize) {
    const { data, error } = await build().range(from, from + supabasePageSize - 1);
    if (error) throw error;
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < supabasePageSize) return rows;
  }
};

// ─── GET /api/analytics ─── Main analytics endpoint with real computed stats
router.get('/', async (req: any, res) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const channel = typeof req.query.channel === 'string' ? req.query.channel : 'all';
    const filterChannel = channel !== 'all' ? channel : null;
    const allowedPlatforms = filterChannel ? CHANNEL_PLATFORM_TYPES[filterChannel] : null;
    const matchesChannel = (platformType: string | null | undefined) =>
      !allowedPlatforms || allowedPlatforms.includes(platformType || null);

    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const twelveWeeksAgo = new Date(now);
    twelveWeeksAgo.setDate(twelveWeeksAgo.getDate() - 7 * 12);

    const [
      topFlowsData,
      dailyData,
      messagesResult,
      conversationsResult,
      flowExecutionsResult,
      contactsResult,
      contactScoresResult,
    ] = await Promise.allSettled([
      supabase.from('top_flows_weekly').select('*').eq('organization_id', orgId).order('ejecuciones_semana', { ascending: false }).limit(10),
      supabase.from('daily_flow_summary').select('*').eq('organization_id', orgId).order('dia', { ascending: false }).limit(30),
      fetchAllPages(() => supabase.from('messages').select('id, contact_id, conversation_id, platform_type, direction, created_at, status, type').eq('organization_id', orgId).gte('created_at', thirtyDaysAgo.toISOString()).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('conversations').select('id, contact_id, platform_type, status, last_message_at').eq('organization_id', orgId).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('flow_executions').select('id, flow_id, conversation_id, contact_id, platform_type, status, executed_at, completed_at').eq('organization_id', orgId).gte('executed_at', twelveWeeksAgo.toISOString()).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('contacts').select('id, platform_type').eq('organization_id', orgId).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('contacts').select('id, platform_type, phone_number, profile_name, custom_attributes, last_active_at').eq('organization_id', orgId).order('id', { ascending: true })),
    ]);

    const topFlows = topFlowsData.status === 'fulfilled' ? topFlowsData.value.data || [] : [];
    const dailyFlowSummary = dailyData.status === 'fulfilled' ? dailyData.value.data || [] : [];
    const conversationsOk = conversationsResult.status === 'fulfilled';
    const allConversations = conversationsOk ? conversationsResult.value as any[] : [];
    const channelConversations = allConversations.filter(c => matchesChannel(c.platform_type));
    const channelConversationIds = new Set(channelConversations.map(c => c.id));
    const allContacts = contactsResult.status === 'fulfilled' ? contactsResult.value as any[] : [];
    const contactPlatformById = new Map(allContacts.map(c => [c.id, c.platform_type]));
    // Registros sin conversation_id se atribuyen por el canal de su contacto.
    // Si no hay ninguna señal de canal (filas legacy/de prueba), se incluyen
    // en todos los filtros para no perder datos en orgs de un solo canal.
    const inChannel = (conversationId: string | null | undefined, contactId?: string | null, recordPlatform?: string | null) => {
      if (!filterChannel) return true;
      if (conversationId != null) {
        return conversationsOk ? channelConversationIds.has(conversationId) : true;
      }
      if (contactId != null) {
        const platform = contactPlatformById.get(contactId);
        if (platform !== undefined) return matchesChannel(platform);
      }
      if (recordPlatform != null) return matchesChannel(recordPlatform);
      return true;
    };

    const messages = (messagesResult.status === 'fulfilled' ? messagesResult.value as any[] : [])
      .filter(m => inChannel(m.conversation_id, m.contact_id, m.platform_type));
    const totalConversations = channelConversations.length;
    const openConversations = channelConversations.filter(c => c.status === 'open').length;

    const allFlowExecutions = flowExecutionsResult.status === 'fulfilled'
      ? flowExecutionsResult.value as any[]
      : [];
    const channelFlowExecutions = allFlowExecutions.filter(e => inChannel(e.conversation_id, e.contact_id, e.platform_type));
    const flowExecutions = channelFlowExecutions
      .filter(e => new Date(e.executed_at).getTime() >= thirtyDaysAgo.getTime());
    const executionsForWeeklySummary = channelFlowExecutions;
    const totalContacts = allContacts.filter(c => matchesChannel(c.platform_type)).length;
    const contactScores = (contactScoresResult.status === 'fulfilled' ? contactScoresResult.value as any[] : [])
      .filter(c => matchesChannel(c.platform_type));

    const totalMessages = messages.length;
    const messagesSent = messages.filter(m => m.direction === 'outbound').length;
    const messagesReceived = messages.filter(m => m.direction === 'inbound').length;

    const completedExecutions = flowExecutions.filter(e => e.status === 'completed');
    const failedExecutions = flowExecutions.filter(e => e.status === 'failed');
    const completionRate = flowExecutions.length > 0
      ? Math.round((completedExecutions.length / flowExecutions.length) * 100)
      : null;

    const responseTimes = completedExecutions
      .filter((e: any) => e.completed_at && e.executed_at)
      .map((e: any) => (new Date(e.completed_at).getTime() - new Date(e.executed_at).getTime()) / 1000);
    const avgResponseTime = responseTimes.length > 0
      ? Math.round(responseTimes.reduce((a: number, b: number) => a + b, 0) / responseTimes.length)
      : 0;

    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const twoWeeksAgo = new Date(now);
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    const messagesThisWeek = messages.filter(m => new Date(m.created_at) >= weekAgo).length;
    const messagesLastWeek = messages.filter(m => {
      const date = new Date(m.created_at);
      return date >= twoWeeksAgo && date < weekAgo;
    }).length;
    const messageTrend = messagesLastWeek > 0
      ? Math.round(((messagesThisWeek - messagesLastWeek) / messagesLastWeek) * 100)
      : null;

    const dailyMessages: Record<string, { sent: number; received: number }> = {};
    messages.forEach((m: any) => {
      const day = new Date(m.created_at).toISOString().split('T')[0];
      if (!dailyMessages[day]) dailyMessages[day] = { sent: 0, received: 0 };
      if (m.direction === 'outbound') dailyMessages[day].sent++;
      else dailyMessages[day].received++;
    });

    const messagesPerDay = Object.entries(dailyMessages)
      .map(([date, counts]) => ({ date, value: counts.sent + counts.received, sent: counts.sent, received: counts.received }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const contactsByDay = new Map<string, Set<string>>();
    for (let offset = 29; offset >= 0; offset--) {
      const day = new Date(now);
      day.setUTCDate(day.getUTCDate() - offset);
      contactsByDay.set(day.toISOString().slice(0, 10), new Set());
    }
    messages.forEach((message: any) => {
      const day = contactsByDay.get(new Date(message.created_at).toISOString().slice(0, 10));
      if (day && message.contact_id) day.add(message.contact_id);
    });
    const activeContactsPerDay = [...contactsByDay.entries()].map(([date, contacts]) => ({ date, value: contacts.size }));

    // The summary tables are populated by an optional external job. Derive these
    // chart series from flow_executions so analytics also work on fresh installs.
    const getUtcDay = (value: string) => new Date(value).toISOString().slice(0, 10);
    const dailyExecutionMap = new Map<string, { total_ejecuciones: number; completados: number; flows: Set<string> }>();
    for (let offset = 29; offset >= 0; offset--) {
      const day = new Date(now);
      day.setUTCDate(day.getUTCDate() - offset);
      dailyExecutionMap.set(day.toISOString().slice(0, 10), { total_ejecuciones: 0, completados: 0, flows: new Set() });
    }
    const weeklyExecutionMap = new Map<string, { total_ejecuciones: number; completados: number }>();
    for (let offset = 11; offset >= 0; offset--) {
      const weekStart = new Date(now);
      weekStart.setUTCHours(0, 0, 0, 0);
      weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7) - (offset * 7));
      const key = weekStart.toISOString().slice(0, 10);
      weeklyExecutionMap.set(key, { total_ejecuciones: 0, completados: 0 });
    }
    const hourlyExecutionCounts = Array.from({ length: 24 }, () => 0);
    for (const execution of executionsForWeeklySummary) {
      if (!execution.executed_at) continue;
      const executedAt = new Date(execution.executed_at);
      if (Number.isNaN(executedAt.getTime())) continue;
      const dayKey = getUtcDay(execution.executed_at);
      const daySummary = dailyExecutionMap.get(dayKey);
      if (daySummary) {
        daySummary.total_ejecuciones++;
        if (execution.status === 'completed') daySummary.completados++;
        if (execution.flow_id) daySummary.flows.add(execution.flow_id);
        hourlyExecutionCounts[executedAt.getUTCHours()]++;
      }

      const monday = new Date(executedAt);
      monday.setUTCHours(0, 0, 0, 0);
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      const weekSummary = weeklyExecutionMap.get(monday.toISOString().slice(0, 10));
      if (weekSummary) {
        weekSummary.total_ejecuciones++;
        if (execution.status === 'completed') weekSummary.completados++;
      }
    }
    const computedDailySummary = [...dailyExecutionMap.entries()].map(([dia, value]) => ({
      dia,
      total_ejecuciones: value.total_ejecuciones,
      completados: value.completados,
      flujos_unicos: value.flows.size,
    }));
    const computedWeeklySummary = [...weeklyExecutionMap.entries()].map(([semana, value]) => ({
      semana,
      ...value,
      tasa_exito: value.total_ejecuciones > 0 ? (value.completados / value.total_ejecuciones) * 100 : 0,
    }));
    const totalExecutions = flowExecutions.length;
    const executionOutcomes = flowExecutions.reduce((counts: Record<string, number>, execution: any) => {
      const status = ['completed', 'failed', 'abandoned', 'started'].includes(execution.status)
        ? execution.status
        : 'started';
      counts[status] = (counts[status] || 0) + 1;
      return counts;
    }, { completed: 0, failed: 0, abandoned: 0, started: 0 });
    const conversationsByContact = new Map<string, any[]>();
    for (const conversation of allConversations) {
      if (!conversation.contact_id) continue;
      const contactConversations = conversationsByContact.get(conversation.contact_id) || [];
      contactConversations.push(conversation);
      conversationsByContact.set(conversation.contact_id, contactConversations);
    }
    const leadScoreDistribution = contactScores.reduce((counts: { low: number; medium: number; high: number }, contact: any) => {
      const attrs = contact.custom_attributes || {};
      const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
      const isLead = attrs.is_potential_lead === true
        || attrs.potential === true
        || tags.some((tag: any) => typeof tag === 'string' && /potencial|potential/i.test(tag));
      if (!isLead) return counts;
      const score = calculateLeadScore(contact, conversationsByContact.get(contact.id) || []).score;
      if (score >= 80) counts.high++;
      else if (score >= 60) counts.medium++;
      else counts.low++;
      return counts;
    }, { low: 0, medium: 0, high: 0 });

    const response = {
      interactionsPerDay: (!filterChannel && dailyFlowSummary.length > 0)
        ? dailyFlowSummary.map((item: any) => ({ date: item.dia, interacciones: item.interacciones || 0 }))
        : messagesPerDay.map(item => ({ date: item.date, interacciones: item.value })),
      topFlows,
      activeContactsPerDay: activeContactsPerDay.map(item => ({ date: item.date, contactosActivos: item.value })),
      weeklySummary: computedWeeklySummary,
      dailyFlowSummary: computedDailySummary,
      hourlyActivity: hourlyExecutionCounts.map((ejecuciones, hora) => ({ hora, ejecuciones, dias_activos: 0 })),
      executionOutcomes,
      leadScoreDistribution,
      stats: {
        avgResponseTime,
        completionRate,
        totalUsers: totalContacts,
        totalMessages,
        totalConversations,
        messagesSent,
        messagesReceived,
        openConversations,
        messageTrend,
        completedExecutions: completedExecutions.length,
        failedExecutions: failedExecutions.length,
      }
    };

    res.json(response);
  } catch (error) {
    console.error('Error in /api/analytics:', error);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Caché corta de insights del dashboard: el LLM tarda segundos y React Query
// puede refetchear seguido. TTL de 5 minutos por org+rango.
const insightsCache = new Map<string, { data: any[]; at: number }>();
const INSIGHTS_CACHE_TTL_MS = 5 * 60 * 1000;

const getCachedInsights = (key: string): any[] | null => {
  const hit = insightsCache.get(key);
  if (hit && Date.now() - hit.at < INSIGHTS_CACHE_TTL_MS) return hit.data;
  insightsCache.delete(key);
  return null;
};

// ─── GET /api/analytics/dashboard ─── Dashboard-specific data (chart + sparklines + activity + insights)
router.get('/dashboard', async (req: any, res) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const now = new Date();
    const range = (req.query.range as string) || '7d';
    const days = range === '30d' ? 30 : 7;
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - days + 1);
    startDate.setHours(0, 0, 0, 0);

    const prevStart = new Date(startDate);
    prevStart.setDate(prevStart.getDate() - days);

    const [
      messagesResult,
      prevMessagesResult,
      contactsCountResult,
      newContactsCountResult,
      prevNewContactsResult,
      sparkContactsResult,
      conversationsResult,
      flowExecutionsResult,
      recentContactsResult,
      recentMessagesResult,
      recentExecutionsResult,
    ] = await Promise.allSettled([
      fetchAllPages(() => supabase.from('messages').select('id, direction, created_at, type, status').eq('organization_id', orgId).gte('created_at', startDate.toISOString()).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('messages').select('id, direction').eq('organization_id', orgId).gte('created_at', prevStart.toISOString()).lte('created_at', startDate.toISOString()).order('id', { ascending: true })),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).gte('created_at', startDate.toISOString()),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).gte('created_at', prevStart.toISOString()).lte('created_at', startDate.toISOString()),
      supabase.from('contacts').select('id, created_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
      fetchAllPages(() => supabase.from('conversations').select('id, status, last_message_at, platform_type').eq('organization_id', orgId).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('flow_executions').select('id, status, executed_at, completed_at, flow_id, trigger_word, flows(name)').eq('organization_id', orgId).gte('executed_at', startDate.toISOString()).order('id', { ascending: true })),
      supabase.from('contacts').select('id, profile_name, phone_number, created_at, last_active_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(10),
      supabase.from('messages').select('id, direction, content, type, created_at, platform_type, contact_id, conversation_id, contacts(profile_name, phone_number)').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(15),
      supabase.from('flow_executions').select('id, status, executed_at, flow_id, conversation_id, flows(name)').eq('organization_id', orgId).order('executed_at', { ascending: false }).limit(15),
    ]);

    const messages = messagesResult.status === 'fulfilled' ? (messagesResult.value as any[]) : [];
    const prevMessages = prevMessagesResult.status === 'fulfilled' ? (prevMessagesResult.value as any[]) : [];
    const totalContacts = contactsCountResult.status === 'fulfilled' ? (contactsCountResult.value.count || 0) : 0;
    const newContactsNow = newContactsCountResult.status === 'fulfilled' ? (newContactsCountResult.value.count || 0) : 0;
    const newContactsPrev = prevNewContactsResult.status === 'fulfilled' ? (prevNewContactsResult.value.count || 0) : 0;
    const sparkContacts = sparkContactsResult.status === 'fulfilled' ? (sparkContactsResult.value.data || []) as any[] : [];
    const conversations = conversationsResult.status === 'fulfilled' ? (conversationsResult.value as any[]) : [];
    const flowExecutions = flowExecutionsResult.status === 'fulfilled' ? (flowExecutionsResult.value as any[]) : [];
    const recentContacts = recentContactsResult.status === 'fulfilled' ? (recentContactsResult.value.data || []) as any[] : [];
    const recentMessages = recentMessagesResult.status === 'fulfilled' ? (recentMessagesResult.value.data || []) as any[] : [];
    const recentExecutions = recentExecutionsResult.status === 'fulfilled' ? (recentExecutionsResult.value.data || []) as any[] : [];

    const chartData: { date: string; value: number; sent: number; received: number }[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const dayStr = d.toISOString().split('T')[0];
      const dayMessages = messages.filter(m => new Date(m.created_at).toISOString().split('T')[0] === dayStr);
      chartData.push({
        date: d.toLocaleDateString('es-ES', { month: 'short', day: 'numeric' }),
        value: dayMessages.length,
        sent: dayMessages.filter(m => m.direction === 'outbound').length,
        received: dayMessages.filter(m => m.direction === 'inbound').length,
      });
    }

    const sparklines = {
      messages: chartData.map(d => d.value),
      contacts: (() => {
        const sorted = [...sparkContacts].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        const last8 = sorted.slice(-8);
        return last8.map((_, i) => {
          const cutoff = new Date(last8[i].created_at);
          return sorted.filter(c => new Date(c.created_at) <= cutoff).length;
        });
      })(),
      conversations: (() => {
        const open = conversations.filter(c => c.status === 'open').length;
        const closed = conversations.filter(c => c.status === 'closed').length;
        return [open, closed, conversations.length];
      })(),
    };

    const totalMessagesNow = messages.length;
    const totalMessagesPrev = prevMessages.length;
    const msgTrend = totalMessagesPrev > 0 ? Math.round(((totalMessagesNow - totalMessagesPrev) / totalMessagesPrev) * 100) : totalMessagesNow > 0 ? 100 : 0;

    const contactTrend = newContactsPrev > 0 ? Math.round(((newContactsNow - newContactsPrev) / newContactsPrev) * 100) : newContactsNow > 0 ? 100 : 0;

    const completedExecutions = flowExecutions.filter(e => e.status === 'completed');
    const successRate = flowExecutions.length > 0 ? Math.round((completedExecutions.length / flowExecutions.length) * 100) : 0;

    const responseTimes = completedExecutions
      .filter((e: any) => e.completed_at && e.executed_at)
      .map((e: any) => (new Date(e.completed_at).getTime() - new Date(e.executed_at).getTime()) / 1000);
    const avgResponseTime = responseTimes.length > 0
      ? Math.round(responseTimes.reduce((a: number, b: number) => a + b, 0) / responseTimes.length)
      : 0;

    const activity: any[] = [];
    recentContacts.forEach((c: any) => {
      activity.push({ type: 'user', title: `${c.profile_name || 'Usuario'} registrado`, time: c.created_at, icon: 'user', link: '/clients' });
    });
    recentMessages.slice(0, 15).forEach((m: any) => {
      const contactName = m.contacts?.profile_name || m.contacts?.phone_number || 'Desconocido';
      activity.push({
        type: 'message',
        title: `Mensaje ${m.direction === 'inbound' ? 'recibido' : 'enviado'} de ${contactName}`,
        time: m.created_at,
        icon: 'message',
        platform: m.platform_type || 'whatsapp',
        link: m.conversation_id ? `/conversations/${m.conversation_id}` : '/conversations',
      });
    });
    recentExecutions.slice(0, 15).forEach((e: any) => {
      const flowName = e.flows?.name || 'Flujo';
      activity.push({
        type: 'flow',
        title: `Flujo "${flowName}" ${e.status === 'completed' ? 'completado' : e.status}`,
        time: e.executed_at,
        icon: 'flow',
        link: e.conversation_id ? `/conversations/${e.conversation_id}` : '/flow-manager',
      });
    });
    activity.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

    // ─── INSIGHTS DETALLADOS ───
    // Se construye un resumen de métricas y, si la organización tiene un
    // provider de IA configurado, se generan insights narrativos. Si no hay
    // provider o falla la llamada, se usa un fallback basado en reglas.
    const openConversationsCount = conversations.filter(c => c.status === 'open').length;
    const closedConversationsCount = conversations.filter(c => c.status === 'closed').length;
    const inboundCount = messages.filter(m => m.direction === 'inbound').length;
    const outboundCount = messages.filter(m => m.direction !== 'inbound').length;
    const automationRate = totalMessagesNow > 0 ? Math.round((outboundCount / totalMessagesNow) * 100) : 0;
    const failedExecutions = flowExecutions.filter(e => e.status === 'failed' || e.status === 'abandoned').length;
    const pendingExecutions = flowExecutions.filter(e => e.status === 'started').length;

    const flowCounts = new Map<string, number>();
    flowExecutions.forEach((e: any) => {
      const name = e.flows?.name || 'Flujo sin nombre';
      flowCounts.set(name, (flowCounts.get(name) || 0) + 1);
    });
    const topFlows = [...flowCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

    const peakDay = chartData.length > 0
      ? chartData.reduce((a, b) => (b.value > a.value ? b : a))
      : null;
    const quietestDay = chartData.length > 0
      ? chartData.reduce((a, b) => (b.value < a.value ? b : a))
      : null;

    const channelCounts = new Map<string, number>();
    conversations.forEach((c: any) => {
      const key = c.platform_type || 'whatsapp';
      channelCounts.set(key, (channelCounts.get(key) || 0) + 1);
    });
    const topChannel = [...channelCounts.entries()].sort((a, b) => b[1] - a[1])[0];

    const contactTrendLabel = contactTrend > 0 ? `+${contactTrend}%` : `${contactTrend}%`;
    const metricsSummary = {
      periodo: `${days} días`,
      mensajes_total: totalMessagesNow,
      mensajes_entrantes: inboundCount,
      mensajes_salientes: outboundCount,
      tasa_respuesta_bot: `${automationRate}%`,
      mensajes_periodo_anterior: totalMessagesPrev,
      variacion_mensajes: `${msgTrend > 0 ? '+' : ''}${msgTrend}%`,
      contactos_totales: totalContacts,
      contactos_nuevos: newContactsNow,
      variacion_contactos_nuevos: `${contactTrendLabel} vs período anterior`,
      conversaciones_abiertas: openConversationsCount,
      conversaciones_cerradas: closedConversationsCount,
      ejecuciones_flujos: flowExecutions.length,
      ejecuciones_exitosas: completedExecutions.length,
      ejecuciones_fallidas_o_abandonadas: failedExecutions,
      ejecuciones_en_curso: pendingExecutions,
      tasa_exito_flujos: `${successRate}%`,
      tiempo_respuesta_promedio_seg: avgResponseTime,
      flujo_mas_usado: topFlows[0] ? { nombre: topFlows[0][0], ejecuciones: topFlows[0][1] } : null,
      top_flujos: topFlows.map(([nombre, ejecuciones]) => ({ nombre, ejecuciones })),
      dia_pico: peakDay ? { fecha: peakDay.date, mensajes: peakDay.value } : null,
      dia_mas_bajo: quietestDay && quietestDay !== peakDay ? { fecha: quietestDay.date, mensajes: quietestDay.value } : null,
      canal_principal: topChannel ? { canal: topChannel[0], conversaciones: topChannel[1] } : null,
    };

    const INSIGHTS_SYSTEM = [
      'Eres un analista de datos de un sistema de atención por mensajería (WhatsApp y otros canales).',
      'Con base en las métricas JSON que recibes, escribe entre 4 y 6 insights en español,',
      'específicos, accionables y con números concretos del período.',
      'Cada insight debe tener: "type" (uno de: growth, bot, traffic, alert),',
      '"text" (frase principal de 1-2 líneas, directa y sin relleno) y',
      '"detail" (2 frases desarrolladas: el dato que lo respalda, su comparación',
      'con el resto de métricas y una sugerencia concreta de acción; máximo 50 palabras).',
      'Tipos: growth = crecimiento/oportunidad, bot = rendimiento de flujos/bots,',
      'traffic = volumen y comportamiento de mensajes, alert = riesgo o punto de atención.',
      'Responde SOLO con un array JSON válido, sin markdown ni texto extra.',
    ].join(' ');

    const parseAiInsights = (raw: string | undefined): any[] | null => {
      if (!raw) return null;
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) return null;
      try {
        const parsed = JSON.parse(match[0]);
        if (!Array.isArray(parsed)) return null;
        const valid = parsed
          .filter((i: any) => i && typeof i.text === 'string' && ['growth', 'bot', 'traffic', 'alert'].includes(i.type))
          .map((i: any) => ({
            type: i.type,
            text: String(i.text).slice(0, 300),
            detail: typeof i.detail === 'string' ? String(i.detail).slice(0, 400) : undefined,
          }));
        return valid.length > 0 ? valid.slice(0, 6) : null;
      } catch {
        return null;
      }
    };

    let insights: any[] = getCachedInsights(`${orgId}:${range}`) || [];
    if (insights.length === 0) {
      const aiResult = await generateOrgText(orgId, INSIGHTS_SYSTEM, JSON.stringify(metricsSummary), 900, 0.4);
      insights = parseAiInsights(aiResult?.text) || [];
      if (insights.length > 0) {
        insightsCache.set(`${orgId}:${range}`, { data: insights, at: Date.now() });
      }
    }

    // ─── FALLBACK: insights basados en reglas (con datos detallados) ───
    if (insights.length === 0) {
      const avgPerDay = days > 0 ? Math.round((totalMessagesNow / days) * 10) / 10 : 0;
      const top3Share = flowExecutions.length > 0
        ? Math.round((topFlows.reduce((s, [, n]) => s + n, 0) / flowExecutions.length) * 100)
        : 0;
      const responseTimeLabel = avgResponseTime > 0
        ? avgResponseTime >= 60
          ? `${Math.floor(avgResponseTime / 60)}m ${avgResponseTime % 60}s`
          : `${avgResponseTime}s`
        : null;
      const channelShare = topChannel && conversations.length > 0
        ? Math.round((topChannel[1] / conversations.length) * 100)
        : 0;
      const contactsPerDay = days > 0 ? Math.round((newContactsNow / days) * 10) / 10 : 0;

      if (totalMessagesNow > 0) {
        const prevLabel = totalMessagesPrev > 0 ? ` vs ${totalMessagesPrev} del período anterior` : '';
        if (msgTrend > 20) {
          insights.push({
            type: 'growth',
            text: `Los mensajes crecieron ${msgTrend}% este período.`,
            detail: `Pasaste de ${totalMessagesPrev} a ${totalMessagesNow} mensajes${prevLabel}, un promedio de ${avgPerDay} por día. El ${automationRate}% de los salientes los resolvió la automatización: considera ampliar los flujos para sostener el ritmo.`,
          });
        } else if (msgTrend < -20) {
          insights.push({
            type: 'alert',
            text: `Los mensajes bajaron ${Math.abs(msgTrend)}% este período.`,
            detail: `Cayeron de ${totalMessagesPrev} a ${totalMessagesNow} mensajes${prevLabel}, con un promedio de ${avgPerDay} diarios. Revisa campañas activas, horario de publicación y estado de tus canales.`,
          });
        } else {
          insights.push({
            type: 'traffic',
            text: `Se procesaron ${totalMessagesNow} mensajes en ${days} días.`,
            detail: `${inboundCount} entrantes y ${outboundCount} salientes, un promedio de ${avgPerDay} mensajes por día. El ${automationRate}% de respuesta automática ${automationRate > 50 ? 'muestra que tus flujos están trabajando bien' : 'indica espacio para automatizar más interacciones'}.`,
          });
        }
      }
      if (flowExecutions.length > 0) {
        insights.push({
          type: 'bot',
          text: `Los flujos completaron el ${successRate}% de las ejecuciones.`,
          detail: `${completedExecutions.length} de ${flowExecutions.length} exitosas${failedExecutions > 0 ? `, ${failedExecutions} fallidas o abandonadas` : ''}${pendingExecutions > 0 ? `, ${pendingExecutions} en curso` : ''}. Los 3 flujos principales concentran el ${top3Share}% del volumen${responseTimeLabel ? ` y el tiempo medio de ejecución es de ${responseTimeLabel}` : ''}.`,
        });
        if (topFlows[0]) {
          const pct = Math.round((topFlows[0][1] / flowExecutions.length) * 100);
          const others = topFlows.slice(1).map(([n, c]) => `"${n}" (${c})`).join(', ');
          insights.push({
            type: 'bot',
            text: `"${topFlows[0][0]}" es tu flujo más usado.`,
            detail: `Concentró ${topFlows[0][1]} de ${flowExecutions.length} ejecuciones (${pct}%)${others ? `; le siguen ${others}` : ''}. Revisa su tasa de finalización para detectar cuellos de botella.`,
          });
        }
        if (responseTimeLabel && successRate < 80) {
          insights.push({
            type: 'alert',
            text: 'La automatización tiene margen de mejora.',
            detail: `La tasa de éxito es del ${successRate}% y el tiempo promedio por ejecución es de ${responseTimeLabel}. Revisa los nodos con más errores o abandonos en el Flow Builder.`,
          });
        }
      }
      if (newContactsNow > 0) {
        insights.push({
          type: 'growth',
          text: `${newContactsNow} contactos nuevos este período.`,
          detail: `Total de contactos: ${totalContacts}, con un ritmo de ${contactsPerDay} nuevos por día. La variación vs el período anterior es de ${contactTrendLabel}: ${contactTrend >= 0 ? 'la captación va en aumento' : 'conviene reforzar las campañas de captación'}.`,
        });
      }
      if (peakDay && peakDay.value > 0) {
        insights.push({
          type: 'traffic',
          text: `Tu día con más actividad fue el ${peakDay.date}.`,
          detail: `Registró ${peakDay.value} mensajes (promedio diario: ${avgPerDay})${quietestDay && quietestDay !== peakDay ? `; el más bajo, ${quietestDay.date}, tuvo ${quietestDay.value}` : ''}. Programa envíos y cobertura de soporte en los días pico.`,
        });
      }
      if (openConversationsCount > 0) {
        insights.push({
          type: 'alert',
          text: `Hay ${openConversationsCount} conversaciones abiertas.`,
          detail: `De ${conversations.length} conversaciones totales (${closedConversationsCount} cerradas). Las abiertas concentran la atención pendiente: resuélvelas pronto para no perder clientes ni ensuciar tus métricas de respuesta.`,
        });
      }
      if (topChannel) {
        insights.push({
          type: 'traffic',
          text: `Tu canal principal es ${topChannel[0]}.`,
          detail: `Concentra ${topChannel[1]} de ${conversations.length} conversaciones (${channelShare}%). ${channelShare > 70 ? 'Casi todo tu tráfico depende de un solo canal: diversificar reduce el riesgo.' : 'Tienes presencia en varios canales, lo que da estabilidad al volumen.'}`,
        });
      }
      if (insights.length === 0) {
        insights.push({
          type: 'traffic',
          text: 'Aún no hay suficientes datos para generar insights.',
          detail: 'Conecta tus canales y activa flujos para ver análisis detallados.',
        });
      }
    }

    res.json({
      chart: chartData,
      sparklines,
      stats: {
        totalMessages: totalMessagesNow,
        messageTrend: msgTrend,
        totalContacts,
        contactTrend,
        openConversations: openConversationsCount,
        activeFlows: flowExecutions.length,
        completionRate: successRate,
        avgResponseTime,
      },
      activity: activity.slice(0, 30),
      insights,
    });
  } catch (error) {
    console.error('Error in /api/analytics/dashboard:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard analytics' });
  }
});

// GET /api/analytics/flows/weekly
router.get('/flows/weekly', async (req: any, res) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('weekly_flow_summary')
      .select('*')
      .eq('organization_id', orgId)
      .order('semana', { ascending: false })
      .limit(12);

    if (error) throw error;
    res.json(data || []);
  } catch (error) {
    console.error('Error in /api/analytics/flows/weekly:', error);
    res.status(500).json({ error: 'Failed to fetch weekly flow summary' });
  }
});

// GET /api/analytics/flows/top
router.get('/flows/top', async (req: any, res) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('top_flows_weekly')
      .select('*')
      .eq('organization_id', orgId)
      .order('ejecuciones_semana', { ascending: false })
      .limit(10);

    if (error) throw error;
    res.json(data || []);
  } catch (error) {
    console.error('Error in /api/analytics/flows/top:', error);
    res.status(500).json({ error: 'Failed to fetch top flows' });
  }
});

// GET /api/analytics/flows/daily
router.get('/flows/daily', async (req: any, res) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('daily_flow_summary')
      .select('*')
      .eq('organization_id', orgId)
      .order('dia', { ascending: false })
      .limit(30);

    if (error) throw error;
    res.json(data || []);
  } catch (error) {
    console.error('Error in /api/analytics/flows/daily:', error);
    res.status(500).json({ error: 'Failed to fetch daily flow summary' });
  }
});

// GET /api/analytics/activity/hourly
router.get('/activity/hourly', async (req: any, res) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('hourly_activity')
      .select('*')
      .eq('organization_id', orgId)
      .order('hora', { ascending: true });

    if (error) throw error;
    res.json(data || []);
  } catch (error) {
    console.error('Error in /api/analytics/activity/hourly:', error);
    res.status(500).json({ error: 'Failed to fetch hourly activity' });
  }
});

export default router;
