import express from 'express';
import { supabase } from '../../core/config/supabase';
import { requireModuleAccess } from '../../access/access.middleware';
import { slaPoliciesService } from './slaPolicies.service';
import {
  getSlaStates, getConversationSlaDetail, pauseConversation, resumeConversation,
  touchConversation,
} from './slaEngine.service';
import { slaMetricsService, SlaDashboardFilters } from './slaMetrics.service';
import { getOrgSchedule, isValidTimezone } from './businessHours.service';
import { isMissingRelation } from '../../access/membership';

const router = express.Router();

const orgId = (req: any) => req.organizationId as string | undefined;
const userId = (req: any) => req.user?.id || req.userId || null;

function dashboardFilters(req: any): SlaDashboardFilters {
  return {
    from: req.query.from ? String(req.query.from) : undefined,
    to: req.query.to ? String(req.query.to) : undefined,
    channel: req.query.channel ? String(req.query.channel) : undefined,
    departmentId: req.query.departmentId ? String(req.query.departmentId) : undefined,
    agentId: req.query.agentId ? String(req.query.agentId) : undefined,
    priority: req.query.priority ? String(req.query.priority) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  };
}

// ==================== Políticas SLA ====================

router.get('/policies', requireModuleAccess('sla.read'), async (req, res) => {
  try {
    const includeInactive = String(req.query.includeInactive) === 'true';
    const policies = await slaPoliciesService.list(orgId(req)!, includeInactive);
    res.json({ policies });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al listar políticas' });
  }
});

router.post('/policies', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const result = await slaPoliciesService.create(orgId(req)!, userId(req), req.body || {});
    if (result.error) return res.status(400).json({ error: result.error });
    res.status(201).json({ policy: result.policy, warnings: result.warnings || [] });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al crear política' });
  }
});

router.put('/policies/:id', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const result = await slaPoliciesService.update(orgId(req)!, req.params.id, req.body || {});
    if (result.error) {
      const code = result.error === 'Política no encontrada' ? 404 : 400;
      return res.status(code).json({ error: result.error });
    }
    res.json({ policy: result.policy, warnings: result.warnings || [] });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al actualizar política' });
  }
});

router.delete('/policies/:id', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const ok = await slaPoliciesService.remove(orgId(req)!, req.params.id);
    if (!ok) return res.status(404).json({ error: 'Política no encontrada' });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al eliminar política' });
  }
});

router.post('/policies/:id/duplicate', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const result = await slaPoliciesService.duplicate(orgId(req)!, userId(req), req.params.id);
    if (result.error) {
      const code = result.error === 'Política no encontrada' ? 404 : 400;
      return res.status(code).json({ error: result.error });
    }
    res.status(201).json({ policy: result.policy });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al duplicar política' });
  }
});

// ==================== Estados SLA (Inbox) ====================

// GET /api/sla/conversations?ids=a,b,c  → mapa ligero para badges del Inbox
router.get('/conversations', requireModuleAccess('conversations.read'), async (req, res) => {
  try {
    const idsParam = req.query.ids ? String(req.query.ids) : '';
    const ids = idsParam ? idsParam.split(',').map(s => s.trim()).filter(Boolean).slice(0, 500) : undefined;
    const states = await getSlaStates(orgId(req)!, ids);
    res.json({ states });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al obtener estados SLA' });
  }
});

router.get('/conversations/:id', requireModuleAccess('conversations.read'), async (req, res) => {
  try {
    const detail = await getConversationSlaDetail(orgId(req)!, req.params.id);
    if (!detail.current) return res.json({ current: null, pauses: [], cycles: [] });
    res.json(detail);
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al obtener detalle SLA' });
  }
});

router.post('/conversations/:id/pause', requireModuleAccess('conversations.respond'), async (req, res) => {
  try {
    const result = await pauseConversation(orgId(req)!, req.params.id, req.body?.reason, userId(req));
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al pausar SLA' });
  }
});

router.post('/conversations/:id/resume', requireModuleAccess('conversations.respond'), async (req, res) => {
  try {
    const result = await resumeConversation(orgId(req)!, req.params.id);
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al reanudar SLA' });
  }
});

// Refresco manual (p. ej. tras acciones del Inbox)
router.post('/conversations/:id/refresh', requireModuleAccess('conversations.read'), async (req, res) => {
  try {
    await touchConversation(orgId(req)!, req.params.id);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al refrescar SLA' });
  }
});

// ==================== Dashboard / métricas ====================

router.get('/dashboard/summary', requireModuleAccess('reports.read'), async (req, res) => {
  try {
    res.json(await slaMetricsService.summary(orgId(req)!, dashboardFilters(req)));
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al calcular resumen SLA' });
  }
});

router.get('/dashboard/compliance', requireModuleAccess('reports.read'), async (req, res) => {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
    res.json(await slaMetricsService.complianceByDay(orgId(req)!, dashboardFilters(req), days));
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al calcular cumplimiento' });
  }
});

router.get('/dashboard/breakdown', requireModuleAccess('reports.read'), async (req, res) => {
  try {
    const groupBy = ['agent', 'department', 'channel', 'priority'].includes(String(req.query.groupBy))
      ? String(req.query.groupBy) as any : 'agent';
    res.json(await slaMetricsService.breakdown(orgId(req)!, dashboardFilters(req), groupBy));
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al calcular desglose' });
  }
});

router.get('/dashboard/attention', requireModuleAccess('reports.read'), async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
    res.json(await slaMetricsService.attentionList(orgId(req)!, dashboardFilters(req), limit));
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al obtener lista de atención' });
  }
});

// ==================== Business Hours (intervalos + excepciones) ====================

router.get('/business-hours/schedule', requireModuleAccess('sla.read'), async (req, res) => {
  try {
    const schedule = await getOrgSchedule(orgId(req)!);
    res.json(schedule);
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al obtener horario' });
  }
});

// Intervalos laborales
router.get('/business-hours/intervals', requireModuleAccess('sla.read'), async (req, res) => {
  try {
    const { data, error } = await supabase.from('business_hour_intervals')
      .select('*').eq('organization_id', orgId(req)!)
      .order('day_of_week').order('start_time');
    if (error) {
      if (isMissingRelation(error)) return res.json({ intervals: [] });
      throw error;
    }
    res.json({ intervals: data || [] });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al listar intervalos' });
  }
});

router.post('/business-hours/intervals', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const { day_of_week, dayOfWeek, start_time, startTime, end_time, endTime, label } = req.body || {};
    const dow = Number(day_of_week ?? dayOfWeek ?? NaN);
    const start = String(start_time ?? startTime ?? '');
    const end = String(end_time ?? endTime ?? '');
    if (!Number.isInteger(dow) || dow < 1 || dow > 7) {
      return res.status(400).json({ error: 'day_of_week debe ser 1..7 (ISO)' });
    }
    if (!/^([01]?\d|2[0-3]):[0-5]\d/.test(start) || !/^([01]?\d|2[0-3]):[0-5]\d/.test(end)) {
      return res.status(400).json({ error: 'start_time/end_time deben ser HH:MM' });
    }
    if (start === end) return res.status(400).json({ error: 'start_time y end_time no pueden ser iguales' });
    const { data, error } = await supabase.from('business_hour_intervals')
      .insert({
        organization_id: orgId(req)!,
        day_of_week: dow,
        start_time: start,
        end_time: end,
        label: label || null,
      }).select().single();
    if (error) throw error;
    res.status(201).json({ interval: data });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al crear intervalo' });
  }
});

router.delete('/business-hours/intervals/:id', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const { error } = await supabase.from('business_hour_intervals')
      .delete().eq('id', req.params.id).eq('organization_id', orgId(req)!);
    if (error) throw error;
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al eliminar intervalo' });
  }
});

// Excepciones (feriados / días especiales)
router.get('/business-hours/exceptions', requireModuleAccess('sla.read'), async (req, res) => {
  try {
    const { data, error } = await supabase.from('business_day_exceptions')
      .select('*').eq('organization_id', orgId(req)!)
      .order('exception_date');
    if (error) {
      if (isMissingRelation(error)) return res.json({ exceptions: [] });
      throw error;
    }
    res.json({ exceptions: data || [] });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al listar excepciones' });
  }
});

router.post('/business-hours/exceptions', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const { exception_date, exceptionDate, is_closed, isClosed, open_time, openTime, close_time, closeTime, label } = req.body || {};
    const date = String(exception_date ?? exceptionDate ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'exception_date debe ser YYYY-MM-DD' });
    }
    const closed = is_closed ?? isClosed ?? true;
    const open = open_time ?? openTime ?? null;
    const close = close_time ?? closeTime ?? null;
    const { data, error } = await supabase.from('business_day_exceptions')
      .upsert({
        organization_id: orgId(req)!,
        exception_date: date,
        is_closed: Boolean(closed),
        open_time: closed ? null : (open || null),
        close_time: closed ? null : (close || null),
        label: label || null,
      }, { onConflict: 'organization_id,exception_date' })
      .select().single();
    if (error) throw error;
    res.status(201).json({ exception: data });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al guardar excepción' });
  }
});

router.delete('/business-hours/exceptions/:id', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const { error } = await supabase.from('business_day_exceptions')
      .delete().eq('id', req.params.id).eq('organization_id', orgId(req)!);
    if (error) throw error;
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al eliminar excepción' });
  }
});

// Timezone de la organización (para cálculo de horario laboral)
router.put('/business-hours/timezone', requireModuleAccess('sla.manage'), async (req, res) => {
  try {
    const tz = String(req.body?.timezone || '');
    if (!tz || !isValidTimezone(tz)) {
      return res.status(400).json({ error: 'timezone inválida (usa formato IANA, p. ej. America/Lima)' });
    }
    const { error } = await supabase.from('organizations')
      .update({ timezone: tz, updated_at: new Date().toISOString() })
      .eq('id', orgId(req)!);
    if (error) {
      if (isMissingRelation(error) || error.code === '42703') {
        return res.status(503).json({ error: 'Columna timezone pendiente: aplicar migración 016' });
      }
      throw error;
    }
    res.json({ success: true, timezone: tz });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || 'Error al actualizar timezone' });
  }
});

export default router;
