import express from 'express';
import { supabase } from '../../core/config/supabase';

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
      fetchAllPages(() => supabase.from('conversations').select('id, platform_type, status').eq('organization_id', orgId).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('flow_executions').select('id, flow_id, conversation_id, contact_id, platform_type, status, executed_at, completed_at').eq('organization_id', orgId).gte('executed_at', twelveWeeksAgo.toISOString()).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('contacts').select('id, platform_type').eq('organization_id', orgId).order('id', { ascending: true })),
      fetchAllPages(() => supabase.from('contacts').select('platform_type, custom_attributes').eq('organization_id', orgId).order('id', { ascending: true })),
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
    const leadScoreDistribution = contactScores.reduce((counts: { low: number; medium: number; high: number }, contact: any) => {
      const attrs = contact.custom_attributes || {};
      const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
      const isLead = attrs.is_potential_lead === true
        || attrs.potential === true
        || tags.some((tag: any) => typeof tag === 'string' && /potencial|potential/i.test(tag));
      if (!isLead) return counts;
      const rawScore = attrs.score;
      if (rawScore === null || rawScore === undefined || rawScore === '') return counts;
      const score = Number(rawScore);
      if (!Number.isFinite(score)) return counts;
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
      supabase.from('messages').select('id, direction, created_at, type, status').eq('organization_id', orgId).gte('created_at', startDate.toISOString()),
      supabase.from('messages').select('id, direction').eq('organization_id', orgId).gte('created_at', prevStart.toISOString()).lte('created_at', startDate.toISOString()),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).gte('created_at', startDate.toISOString()),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).gte('created_at', prevStart.toISOString()).lte('created_at', startDate.toISOString()),
      supabase.from('contacts').select('id, created_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
      supabase.from('conversations').select('id, status, last_message_at').eq('organization_id', orgId).order('last_message_at', { ascending: false }).limit(1000),
      supabase.from('flow_executions').select('id, status, executed_at, completed_at').eq('organization_id', orgId).gte('executed_at', startDate.toISOString()),
      supabase.from('contacts').select('id, profile_name, phone_number, created_at, last_active_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(5),
      supabase.from('messages').select('id, direction, content, type, created_at, contacts(profile_name, phone_number)').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(10),
      supabase.from('flow_executions').select('id, status, executed_at, flows(name)').eq('organization_id', orgId).order('executed_at', { ascending: false }).limit(10),
    ]);

    const messages = messagesResult.status === 'fulfilled' ? (messagesResult.value.data || []) as any[] : [];
    const prevMessages = prevMessagesResult.status === 'fulfilled' ? (prevMessagesResult.value.data || []) as any[] : [];
    const totalContacts = contactsCountResult.status === 'fulfilled' ? (contactsCountResult.value.count || 0) : 0;
    const newContactsNow = newContactsCountResult.status === 'fulfilled' ? (newContactsCountResult.value.count || 0) : 0;
    const newContactsPrev = prevNewContactsResult.status === 'fulfilled' ? (prevNewContactsResult.value.count || 0) : 0;
    const sparkContacts = sparkContactsResult.status === 'fulfilled' ? (sparkContactsResult.value.data || []) as any[] : [];
    const conversations = conversationsResult.status === 'fulfilled' ? (conversationsResult.value.data || []) as any[] : [];
    const flowExecutions = flowExecutionsResult.status === 'fulfilled' ? (flowExecutionsResult.value.data || []) as any[] : [];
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
      activity.push({ type: 'user', title: `${c.profile_name || 'Usuario'} registrado`, time: c.created_at, icon: 'user' });
    });
    recentMessages.slice(0, 5).forEach((m: any) => {
      const contactName = m.contacts?.profile_name || m.contacts?.phone_number || 'Desconocido';
      activity.push({ type: 'message', title: `Mensaje ${m.direction === 'inbound' ? 'recibido' : 'enviado'} de ${contactName}`, time: m.created_at, icon: 'message' });
    });
    recentExecutions.slice(0, 5).forEach((e: any) => {
      const flowName = e.flows?.name || 'Flujo';
      activity.push({ type: 'flow', title: `Flujo "${flowName}" ${e.status === 'completed' ? 'completado' : e.status}`, time: e.executed_at, icon: 'flow' });
    });
    activity.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

    const insights: any[] = [];
    if (totalMessagesNow > 0) {
      if (msgTrend > 20) insights.push({ type: 'growth', text: `Los mensajes crecieron ${msgTrend}% respecto al período anterior.` });
      else if (msgTrend < -20) insights.push({ type: 'alert', text: `Los mensajes bajaron ${Math.abs(msgTrend)}% respecto al período anterior.` });
      else insights.push({ type: 'traffic', text: `Se procesaron ${totalMessagesNow} mensajes en los últimos ${days} días.` });
    }
    if (successRate > 0) {
      insights.push({ type: 'bot', text: `El sistema completó el ${successRate}% de las ejecuciones exitosamente.` });
    }
    if (newContactsNow > 0) {
      insights.push({ type: 'growth', text: `${newContactsNow} nuevos contactos se agregaron este período.` });
    }
    if (insights.length === 0) {
      insights.push({ type: 'traffic', text: 'Aún no hay suficientes datos para generar insights. ¡Empieza a usar el sistema!' });
    }

    const openConversationsCount = conversations.filter(c => c.status === 'open').length;
    if (openConversationsCount > 0) {
      insights.push({ type: 'alert', text: `Hay ${openConversationsCount} conversaciones abiertas pendientes.` });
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
      activity: activity.slice(0, 8),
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
