import { Router, Response } from 'express';
import { supabase } from '../../core/config/supabase';
import { tenantMiddleware, TenantRequest } from '../../core/middleware/tenant';
import { requirePermission } from '../../access/access.middleware';
import { auditLogService } from '../audit/auditLogService';
import { assignmentRulesService, RuleError } from './assignmentRules.service';
import { assignmentEngine, EngineError } from './assignmentEngine.service';
import { assignmentService } from './assignmentService';

const router = Router();

const getClientIp = (req: any): string =>
  (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
  || req.socket?.remoteAddress
  || 'localhost';

const fail = (res: Response, error: any, fallback: string) => {
  const status = error instanceof RuleError || error instanceof EngineError
    ? error.statusCode
    : error?.statusCode && error.statusCode < 500 ? error.statusCode : 500;
  res.status(status).json({ error: status >= 500 ? fallback : error.message });
};

// ===================== REGLAS =====================

// GET /api/assignment/rules
router.get('/rules', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rules = await assignmentRulesService.listRules(req.organizationId!, req.query.includeInactive !== 'false');
    res.json({ rules });
  } catch (error: any) {
    fail(res, error, 'No se pudieron cargar las reglas');
  }
});

// POST /api/assignment/rules
router.post('/rules', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rule = await assignmentRulesService.createRule(req.organizationId!, req.body || {}, req.userId!);
    auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: (req as any).user?.email,
      action: 'CREATE',
      resourceType: 'assignment_rule',
      resourceId: rule.id,
      details: `Regla de asignación creada: ${rule.name}`,
      ip: getClientIp(req),
    });
    res.status(201).json({ rule });
  } catch (error: any) {
    fail(res, error, 'No se pudo crear la regla');
  }
});

// PUT /api/assignment/rules/reorder — debe ir antes de /rules/:id
router.put('/rules/reorder', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rules = await assignmentRulesService.reorderRules(req.organizationId!, req.body?.orderedIds || []);
    res.json({ rules });
  } catch (error: any) {
    fail(res, error, 'No se pudo reordenar las reglas');
  }
});

// GET /api/assignment/rules/:id
router.get('/rules/:id', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rule = await assignmentRulesService.getRule(req.organizationId!, req.params.id as string);
    res.json({ rule });
  } catch (error: any) {
    fail(res, error, 'No se pudo cargar la regla');
  }
});

// PATCH /api/assignment/rules/:id
router.patch('/rules/:id', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rule = await assignmentRulesService.updateRule(req.organizationId!, req.params.id as string, req.body || {});
    auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: (req as any).user?.email,
      action: 'UPDATE',
      resourceType: 'assignment_rule',
      resourceId: rule.id,
      details: `Regla de asignación actualizada: ${rule.name}`,
      ip: getClientIp(req),
    });
    res.json({ rule });
  } catch (error: any) {
    fail(res, error, 'No se pudo actualizar la regla');
  }
});

// DELETE /api/assignment/rules/:id
router.delete('/rules/:id', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rule = await assignmentRulesService.getRule(req.organizationId!, req.params.id as string);
    await assignmentRulesService.deleteRule(req.organizationId!, req.params.id as string);
    auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: (req as any).user?.email,
      action: 'DELETE',
      resourceType: 'assignment_rule',
      resourceId: rule.id,
      details: `Regla de asignación eliminada: ${rule.name}`,
      ip: getClientIp(req),
    });
    res.json({ message: 'Regla eliminada' });
  } catch (error: any) {
    fail(res, error, 'No se pudo eliminar la regla');
  }
});

// POST /api/assignment/rules/:id/duplicate
router.post('/rules/:id/duplicate', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const rule = await assignmentRulesService.duplicateRule(req.organizationId!, req.params.id as string, req.userId!);
    res.status(201).json({ rule });
  } catch (error: any) {
    fail(res, error, 'No se pudo duplicar la regla');
  }
});

// ===================== MOTOR =====================

// POST /api/assignment/auto-assign { conversationId }
router.post('/auto-assign', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const { conversationId } = req.body || {};
    if (!conversationId) return res.status(400).json({ error: 'conversationId requerido' });
    const result = await assignmentEngine.autoAssignConversation(req.organizationId!, conversationId, {
      trigger: 'auto',
      actorId: req.userId || null,
    });
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudo ejecutar la asignación automática');
  }
});

// POST /api/assignment/simulate — solo lectura, no modifica datos ni cursores
router.post('/simulate', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const { channel, department, priority, agentIds } = req.body || {};
    const result = await assignmentEngine.simulateAssignment(req.organizationId!, {
      channel, department, priority,
      agentIds: Array.isArray(agentIds) ? agentIds : undefined,
    });
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudo ejecutar la simulación');
  }
});

// POST /api/assignment/rebalance — reasignación controlada de agentes no elegibles
router.post('/rebalance', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const result = await assignmentEngine.rebalance(req.organizationId!, req.userId || null);
    auditLogService.log({
      organizationId: req.organizationId!,
      userId: req.userId,
      userEmail: (req as any).user?.email,
      action: 'OTHER',
      resourceType: 'assignment',
      details: `Rebalanceo de asignaciones: ${result.reassigned} reasignadas, ${result.skipped} omitidas`,
      ip: getClientIp(req),
      metadata: result,
    });
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudo ejecutar el rebalanceo');
  }
});

// GET /api/assignment/history — historial de transferencias/asignaciones
router.get('/history', tenantMiddleware, requirePermission('conversations.read'), async (req: TenantRequest, res: Response) => {
  try {
    const result = await assignmentEngine.listHistory(req.organizationId!, {
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
      conversationId: req.query.conversationId as string | undefined,
    });
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'No se pudo cargar el historial');
  }
});

// ===================== DEPARTAMENTOS =====================
// No existía CRUD de departamentos; las reglas los referencian.

// GET /api/assignment/departments
router.get('/departments', tenantMiddleware, requirePermission('conversations.read'), async (req: TenantRequest, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('departments')
      .select('*, department_members(user_id)')
      .eq('organization_id', req.organizationId!)
      .order('name');
    if (error) throw error;
    res.json({ departments: data || [] });
  } catch (error: any) {
    fail(res, error, 'No se pudieron cargar los departamentos');
  }
});

// POST /api/assignment/departments
router.post('/departments', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const { name, description, color, memberIds } = req.body || {};
    if (!name?.trim()) return res.status(400).json({ error: 'name requerido' });
    const { data, error } = await supabase
      .from('departments')
      .insert({
        organization_id: req.organizationId!,
        name: name.trim(),
        description: description || null,
        color: color || '#3B82F6',
      })
      .select()
      .single();
    if (error) throw error;

    if (Array.isArray(memberIds) && memberIds.length) {
      await supabase.from('department_members').insert(
        memberIds.map((userId: string) => ({ department_id: data.id, user_id: userId }))
      );
    }
    res.status(201).json({ department: data });
  } catch (error: any) {
    fail(res, error, 'No se pudo crear el departamento');
  }
});

// PATCH /api/assignment/departments/:id
router.patch('/departments/:id', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const { name, description, color, is_active, memberIds } = req.body || {};
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (name !== undefined) patch.name = name?.trim();
    if (description !== undefined) patch.description = description;
    if (color !== undefined) patch.color = color;
    if (is_active !== undefined) patch.is_active = is_active;

    const { data, error } = await supabase
      .from('departments')
      .update(patch)
      .eq('id', req.params.id as string)
      .eq('organization_id', req.organizationId!)
      .select()
      .single();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Departamento no encontrado' });

    if (Array.isArray(memberIds)) {
      await supabase.from('department_members').delete().eq('department_id', data.id);
      if (memberIds.length) {
        await supabase.from('department_members').insert(
          memberIds.map((userId: string) => ({ department_id: data.id, user_id: userId }))
        );
      }
    }
    res.json({ department: data });
  } catch (error: any) {
    fail(res, error, 'No se pudo actualizar el departamento');
  }
});

// DELETE /api/assignment/departments/:id
router.delete('/departments/:id', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const { error } = await supabase
      .from('departments')
      .delete()
      .eq('id', req.params.id as string)
      .eq('organization_id', req.organizationId!);
    if (error) throw error;
    res.json({ message: 'Departamento eliminado' });
  } catch (error: any) {
    fail(res, error, 'No se pudo eliminar el departamento');
  }
});

// ===================== DISPONIBILIDAD (4 estados) =====================

// POST /api/assignment/status { status: online|busy|away|offline }
router.post('/status', tenantMiddleware, requirePermission('conversations.respond'), async (req: TenantRequest, res: Response) => {
  try {
    const status = req.body?.status;
    if (!['online', 'busy', 'away', 'offline'].includes(status)) {
      return res.status(400).json({ error: 'status debe ser online|busy|away|offline' });
    }
    const workload = await assignmentService.setAgentAvailabilityStatus(req.userId!, req.organizationId!, status);
    res.json({ message: 'Estado de disponibilidad actualizado', workload });
  } catch (error: any) {
    fail(res, error, 'No se pudo actualizar la disponibilidad');
  }
});

// GET /api/assignment/workload-summary — estado de todos los agentes con métricas del motor
router.get('/workload-summary', tenantMiddleware, requirePermission('conversations.assign'), async (req: TenantRequest, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('agent_workload')
      .select('user_id, active_conversations, total_conversations_today, avg_response_time_seconds, availability_status, is_online, is_available, max_capacity, last_assigned_at, last_heartbeat_at, users(name, email)')
      .eq('organization_id', req.organizationId!);
    if (error) {
      // Sin columnas de la 015: reintentar con el esquema legado
      const retry = await supabase
        .from('agent_workload')
        .select('user_id, active_conversations, total_conversations_today, avg_response_time_seconds, is_online, is_available, last_assigned_at, users(name, email)')
        .eq('organization_id', req.organizationId!);
      if (retry.error) throw retry.error;
      return res.json({ agents: retry.data || [] });
    }
    res.json({ agents: data || [] });
  } catch (error: any) {
    fail(res, error, 'No se pudo cargar el resumen de carga');
  }
});

export default router;
