import { Router, Request, Response } from 'express';
import * as XLSX from 'xlsx';
import { supabase } from '../../core/config/supabase';
import { requireModuleAccess } from '../../access/access.middleware';

const router = Router();
const REPORTS: Record<string, { title: string; columns: Array<{ key: string; label: string }> }> = {
  conversations: { title: 'Conversaciones', columns: [
    { key: 'date', label: 'Última actividad' }, { key: 'contact', label: 'Contacto' }, { key: 'phone', label: 'Teléfono' },
    { key: 'status', label: 'Estado' }, { key: 'channel', label: 'Canal' }, { key: 'assignedTo', label: 'Agente asignado' },
    { key: 'priority', label: 'Prioridad' }, { key: 'tags', label: 'Etiquetas' },
  ] },
  contacts: { title: 'Contactos CRM', columns: [
    { key: 'date', label: 'Registro' }, { key: 'name', label: 'Contacto' }, { key: 'phone', label: 'Teléfono' },
    { key: 'email', label: 'Correo' }, { key: 'company', label: 'Empresa' }, { key: 'classification', label: 'Clasificación' },
    { key: 'source', label: 'Origen' }, { key: 'channel', label: 'Canal' },
  ] },
  messages: { title: 'Mensajes', columns: [
    { key: 'date', label: 'Fecha' }, { key: 'phone', label: 'Teléfono' },
    { key: 'channel', label: 'Canal' }, { key: 'direction', label: 'Dirección' }, { key: 'type', label: 'Tipo' },
    { key: 'status', label: 'Estado de entrega' }, { key: 'content', label: 'Contenido' },
  ] },
  leads: { title: 'Leads', columns: [
    { key: 'date', label: 'Fecha de registro' }, { key: 'name', label: 'Lead' }, { key: 'phone', label: 'Teléfono' },
    { key: 'email', label: 'Correo' }, { key: 'company', label: 'Empresa' }, { key: 'status', label: 'Estado' },
    { key: 'source', label: 'Origen' }, { key: 'channel', label: 'Canal' }, { key: 'budget', label: 'Presupuesto' }, { key: 'timeline', label: 'Plazo' },
  ] },
  pipeline: { title: 'Pipeline y ventas', columns: [
    { key: 'date', label: 'Creada' }, { key: 'name', label: 'Oportunidad' }, { key: 'client', label: 'Cliente' },
    { key: 'stage', label: 'Etapa' }, { key: 'value', label: 'Valor estimado (PEN)' },
    { key: 'probability', label: 'Probabilidad (%)' }, { key: 'expectedCloseDate', label: 'Cierre previsto' },
    { key: 'assignedTo', label: 'Responsable' }, { key: 'notes', label: 'Notas' }, { key: 'updatedAt', label: 'Última actualización' },
  ] },
  campaigns: { title: 'Campañas', columns: [
    { key: 'date', label: 'Creada' }, { key: 'name', label: 'Campaña' }, { key: 'status', label: 'Estado' },
    { key: 'message', label: 'Mensaje' }, { key: 'total', label: 'Destinatarios' }, { key: 'sent', label: 'Enviados' },
    { key: 'failed', label: 'Fallidos' }, { key: 'startedAt', label: 'Inicio de envío' }, { key: 'finishedAt', label: 'Fin de envío' },
  ] },
  automations: { title: 'Ejecuciones de automatización', columns: [
    { key: 'date', label: 'Iniciada' }, { key: 'name', label: 'Automatización' }, { key: 'status', label: 'Resultado' },
    { key: 'trigger', label: 'Disparador' }, { key: 'contact', label: 'Contacto' }, { key: 'phone', label: 'Teléfono' }, { key: 'channel', label: 'Canal' },
    { key: 'completedAt', label: 'Finalizada' }, { key: 'durationSeconds', label: 'Duración (s)' },
  ] },
  reminders: { title: 'Recordatorios', columns: [
    { key: 'date', label: 'Creado' }, { key: 'name', label: 'Recordatorio' }, { key: 'status', label: 'Estado' },
    { key: 'scheduleType', label: 'Programación' }, { key: 'total', label: 'Destinatarios' }, { key: 'sent', label: 'Enviados' },
    { key: 'failed', label: 'Fallidos' }, { key: 'pending', label: 'Pendientes' }, { key: 'lastSentAt', label: 'Último envío' },
    { key: 'nextRunAt', label: 'Próxima ejecución' }, { key: 'message', label: 'Mensaje base' },
  ] },
};

const organizationId = (req: Request) => (req as any).organizationId as string | undefined;

const deliveryLabels: Record<string, string> = {
  pending: 'Pendiente', queued: 'En cola', sent: 'Enviado', delivered: 'Entregado', read: 'Leído', failed: 'Fallido', error: 'Error',
};
const directionLabels: Record<string, string> = { inbound: 'Entrante', outbound: 'Saliente' };

const getRange = (req: Request) => {
  const to = typeof req.query.to === 'string' ? req.query.to : new Date().toISOString().slice(0, 10);
  const defaultFrom = new Date();
  defaultFrom.setDate(defaultFrom.getDate() - 29);
  const from = typeof req.query.from === 'string' ? req.query.from : defaultFrom.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return null;
  return { from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.999Z`, fromDate: from, toDate: to };
};

const fetchRange = async (table: string, columns: string, dateColumn: string, orgId: string, from: string, to: string) => {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from(table).select(columns).eq('organization_id', orgId)
      .gte(dateColumn, from).lte(dateColumn, to).order(dateColumn, { ascending: false })
      .order('id', { ascending: true }).range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
};

const fetchContactDetails = async (orgId: string, ids: string[]) => {
  const contacts = new Map<string, any>();
  for (let offset = 0; offset < ids.length; offset += 200) {
    const { data, error } = await supabase.from('contacts')
      .select('id, profile_name, phone_number, platform_type, custom_attributes')
      .eq('organization_id', orgId).in('id', ids.slice(offset, offset + 200));
    if (error) throw error;
    for (const contact of data || []) contacts.set(contact.id, contact);
  }
  return contacts;
};

const fetchUserNames = async (orgId: string, ids: string[]) => {
  const users = new Map<string, string>();
  for (let offset = 0; offset < ids.length; offset += 200) {
    const { data, error } = await supabase.from('users').select('id, full_name, email')
      .eq('organization_id', orgId).in('id', ids.slice(offset, offset + 200));
    if (error) throw error;
    for (const user of data || []) users.set(user.id, user.full_name || user.email || 'Agente');
  }
  return users;
};

async function buildReport(type: string, orgId: string, from: string, to: string) {
  let rows: Record<string, any>[] = [];
  switch (type) {
    case 'conversations': {
      const data = await fetchRange('conversations', 'id, contact_id, assigned_to, status, platform_type, priority, last_message_at, created_at', 'created_at', orgId, from, to);
      const contacts = await fetchContactDetails(orgId, [...new Set(data.map((item: any) => item.contact_id).filter(Boolean))]);
      const agents = await fetchUserNames(orgId, [...new Set(data.map((item: any) => item.assigned_to).filter(Boolean))]);
      rows = data.map((item: any) => {
        const contact = contacts.get(item.contact_id);
        return {
          id: item.id, date: item.last_message_at || item.created_at,
          contact: contact?.profile_name || contact?.custom_attributes?.name || 'Sin nombre',
          phone: contact?.phone_number || '', status: item.status || 'open',
          channel: item.platform_type || contact?.platform_type || 'Sin canal',
          assignedTo: agents.get(item.assigned_to) || 'Sin asignar', priority: item.priority || 'normal',
          tags: '',
        };
      });
      break;
    }
    case 'messages': {
      const data = await fetchRange('messages', 'id, conversation_id, contact_id, platform_type, direction, type, content, status, created_at', 'created_at', orgId, from, to);
      const contacts = await fetchContactDetails(orgId, [...new Set(data.map((item: any) => item.contact_id).filter(Boolean))]);
      rows = data.map((item: any) => {
        const contact = contacts.get(item.contact_id);
        const content = String(item.content || '');
        const attachmentLabel: Record<string, string> = {
          audio: 'Audio adjunto', image: 'Imagen adjunta', video: 'Video adjunto', document: 'Documento adjunto',
          location: 'Ubicación compartida', contact: 'Contacto compartido',
        };
        const safeContent = item.type !== 'text'
          ? attachmentLabel[item.type] || 'Adjunto'
          : content;
        return {
          id: item.id, date: item.created_at,
          contact: contact?.profile_name || contact?.custom_attributes?.name || 'Sin nombre',
          phone: contact?.phone_number || '', channel: item.platform_type || contact?.platform_type || 'Sin canal',
          direction: directionLabels[String(item.direction || '').toLowerCase()] || item.direction || '', type: item.type,
          status: deliveryLabels[String(item.status || 'sent').toLowerCase()] || item.status || 'Enviado',
          content: safeContent, conversationId: item.conversation_id,
        };
      });
      break;
    }
    case 'contacts': {
      const data = await fetchRange('contacts', 'id, phone_number, profile_name, platform_type, custom_attributes, created_at', 'created_at', orgId, from, to);
      rows = data.map((item: any) => {
        const attrs = item.custom_attributes || {};
        const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
        const isPotentialLead = attrs.is_potential_lead === true || attrs.potential === true || tags.some((tag: any) => typeof tag === 'string' && /potencial|potential/i.test(tag));
        return {
          id: item.id, date: item.created_at, name: item.profile_name || attrs.name || 'Sin nombre',
          phone: item.phone_number || '', email: attrs.email || '', company: attrs.company || '',
          classification: isPotentialLead ? 'Lead potencial' : 'Contacto CRM', source: attrs.source || 'Canal',
          channel: item.platform_type || attrs.channel || 'Sin canal',
        };
      });
      break;
    }
    case 'leads': {
      const data = await fetchRange('contacts', 'id, phone_number, profile_name, platform_type, custom_attributes, created_at', 'created_at', orgId, from, to);
      rows = data.filter((item: any) => {
        const attrs = item.custom_attributes || {};
        const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
        return attrs.is_potential_lead === true || attrs.potential === true || tags.some((tag: any) => typeof tag === 'string' && /potencial|potential/i.test(tag));
      }).map((item: any) => ({
        id: item.id, date: item.created_at, name: item.profile_name || item.custom_attributes?.name || 'Sin nombre',
        phone: item.phone_number || '', email: item.custom_attributes?.email || '', company: item.custom_attributes?.company || '',
        status: item.custom_attributes?.status || 'new', source: item.custom_attributes?.source || 'Canal',
        channel: item.platform_type || item.custom_attributes?.channel || 'Canal de origen',
        budget: item.custom_attributes?.budget || '', timeline: item.custom_attributes?.timeline || '',
      }));
      break;
    }
    case 'pipeline': {
      const data = await fetchRange('crm_deals', 'id, client_id, assigned_to, name, value, stage, probability, expected_close_date, notes, created_at, updated_at', 'created_at', orgId, from, to);
      const clientIds = [...new Set(data.map((item: any) => item.client_id).filter(Boolean))];
      const clients = new Map<string, string>();
      for (let offset = 0; offset < clientIds.length; offset += 200) {
        const { data: batch, error } = await supabase.from('crm_clients').select('id, name').eq('organization_id', orgId).in('id', clientIds.slice(offset, offset + 200));
        if (error) throw error;
        for (const client of batch || []) clients.set(client.id, client.name);
      }
      const agents = await fetchUserNames(orgId, [...new Set(data.map((item: any) => item.assigned_to).filter(Boolean))]);
      rows = data.map((item: any) => ({
        id: item.id, date: item.created_at, name: item.name, client: clients.get(item.client_id) || 'Sin cliente vinculado',
        stage: item.stage, value: Number(item.value) || 0, probability: item.probability ?? 0,
        expectedCloseDate: item.expected_close_date || '', assignedTo: agents.get(item.assigned_to) || 'Sin asignar',
        notes: item.notes || '', updatedAt: item.updated_at || '',
      }));
      break;
    }
    case 'campaigns': {
      const data = await fetchRange('campaigns', 'id, name, message_template, status, total, sent, failed, started_at, finished_at, created_at', 'created_at', orgId, from, to);
      const counts = new Map<string, { total: number; sent: number; failed: number; pending: number }>();
      const campaignIds = data.map((campaign: any) => campaign.id);
      for (let offset = 0; offset < campaignIds.length; offset += 200) {
        const ids = campaignIds.slice(offset, offset + 200);
        for (let rowOffset = 0; ; rowOffset += 1000) {
          const { data: recipients, error } = await supabase.from('campaign_contacts').select('campaign_id, status')
            .in('campaign_id', ids).order('id', { ascending: true }).range(rowOffset, rowOffset + 999);
          if (error) throw error;
          for (const recipient of recipients || []) {
            const count = counts.get(recipient.campaign_id) || { total: 0, sent: 0, failed: 0, pending: 0 };
            count.total += 1;
            if (recipient.status === 'sent') count.sent += 1;
            else if (recipient.status === 'failed') count.failed += 1;
            else count.pending += 1;
            counts.set(recipient.campaign_id, count);
          }
          if (!recipients || recipients.length < 1000) break;
        }
      }
      rows = data.map((item: any) => {
        const count = counts.get(item.id);
        return {
          id: item.id, date: item.created_at, name: item.name, message: item.message_template || '', status: item.status,
          total: count?.total ?? item.total ?? 0, sent: count?.sent ?? item.sent ?? 0, failed: count?.failed ?? item.failed ?? 0,
          pending: count?.pending ?? 0, startedAt: item.started_at || '', finishedAt: item.finished_at || '',
        };
      });
      break;
    }
    case 'automations': {
      const data = await fetchRange('flow_executions', 'id, flow_id, contact_id, conversation_id, trigger_word, metadata, status, executed_at, completed_at', 'executed_at', orgId, from, to);
      const flowIds = [...new Set(data.map((item: any) => item.flow_id).filter(Boolean))];
      const contacts = await fetchContactDetails(orgId, [...new Set(data.map((item: any) => item.contact_id).filter(Boolean))]);
      const flows = new Map<string, string>();
      for (let offset = 0; offset < flowIds.length; offset += 200) {
        const { data: batch, error } = await supabase.from('flows').select('id, name').eq('organization_id', orgId).in('id', flowIds.slice(offset, offset + 200));
        if (error) throw error;
        for (const flow of batch || []) flows.set(flow.id, flow.name);
      }
      rows = data.map((item: any) => {
        const contact = contacts.get(item.contact_id);
        return {
          id: item.id, date: item.executed_at, name: flows.get(item.flow_id) || 'Automatización eliminada',
          status: item.status, trigger: item.trigger_word || '', contact: contact?.profile_name || 'Sin nombre',
          phone: contact?.phone_number || '', channel: contact?.platform_type || 'Sin canal', conversationId: item.conversation_id || '',
          completedAt: item.completed_at || '', durationSeconds: item.completed_at && item.executed_at
            ? Math.max(0, Math.round((new Date(item.completed_at).getTime() - new Date(item.executed_at).getTime()) / 1000)) : '',
        };
      });
      break;
    }
    case 'reminders': {
      const data = await fetchRange('reminders', 'id, name, message_template, status, schedule_type, total, sent, failed, last_sent_at, next_run_at, created_at', 'created_at', orgId, from, to);
      const counts = new Map<string, { total: number; sent: number; failed: number; pending: number }>();
      const reminderIds = data.map((item: any) => item.id);
      for (let offset = 0; offset < reminderIds.length; offset += 200) {
        const ids = reminderIds.slice(offset, offset + 200);
        for (let rowOffset = 0; ; rowOffset += 1000) {
          const { data: recipients, error } = await supabase.from('reminder_contacts').select('reminder_id, status')
            .in('reminder_id', ids).order('id', { ascending: true }).range(rowOffset, rowOffset + 999);
          if (error) throw error;
          for (const recipient of recipients || []) {
            const count = counts.get(recipient.reminder_id) || { total: 0, sent: 0, failed: 0, pending: 0 };
            count.total += 1;
            if (recipient.status === 'sent') count.sent += 1;
            else if (recipient.status === 'failed') count.failed += 1;
            else if (recipient.status === 'pending') count.pending += 1;
            counts.set(recipient.reminder_id, count);
          }
          if (!recipients || recipients.length < 1000) break;
        }
      }
      const statusLabels: Record<string, string> = { draft: 'Borrador', scheduled: 'Programado', sending: 'Enviando', paused: 'Pausado', completed: 'Completado', cancelled: 'Cancelado', failed: 'Fallido' };
      const scheduleLabels: Record<string, string> = { now: 'Inmediato', once: 'Una vez', recurring: 'Recurrente' };
      rows = data.map((item: any) => {
        const count = counts.get(item.id);
        const sent = count?.sent ?? (Number(item.sent) || 0);
        const failed = count?.failed ?? (Number(item.failed) || 0);
        const total = count?.total ?? (Number(item.total) || 0);
        return {
          id: item.id, date: item.created_at, name: item.name || 'Sin nombre',
          status: statusLabels[item.status] || item.status || 'Sin estado',
          scheduleType: scheduleLabels[item.schedule_type] || item.schedule_type || '—',
          total, sent, failed, pending: count?.pending ?? Math.max(0, total - sent - failed),
          lastSentAt: item.last_sent_at || '', nextRunAt: item.next_run_at || '', message: item.message_template || '',
        };
      });
      break;
    }
    default: throw new Error('Tipo de reporte no válido');
  }

  const summary = type === 'conversations'
    ? [{ label: 'Conversaciones', value: rows.length }, { label: 'Abiertas', value: rows.filter((row) => row.status === 'open').length }, { label: 'Cerradas', value: rows.filter((row) => row.status === 'closed').length }]
    : type === 'contacts'
      ? [{ label: 'Contactos CRM', value: rows.length }, { label: 'Leads potenciales', value: rows.filter((row) => row.classification === 'Lead potencial').length }, { label: 'Canales', value: new Set(rows.map((row) => row.channel).filter((channel) => channel && channel !== 'Sin canal')).size }]
    : type === 'messages'
      ? [{ label: 'Mensajes', value: rows.length }, { label: 'Entrantes', value: rows.filter((row) => row.direction === 'Entrante').length }, { label: 'Salientes', value: rows.filter((row) => row.direction === 'Saliente').length }]
      : type === 'leads'
        ? [{ label: 'Leads', value: rows.length }, { label: 'Activos', value: rows.filter((row) => ['new', 'contacted', 'qualified'].includes(row.status)).length }, { label: 'Convertidos', value: rows.filter((row) => row.status === 'converted').length }]
        : type === 'pipeline'
          ? [{ label: 'Oportunidades', value: rows.length }, { label: 'Pipeline abierto (PEN)', value: rows.filter((row) => !['closed_won', 'closed_lost'].includes(row.stage)).reduce((sum, row) => sum + row.value, 0) }, { label: 'Ventas ganadas (PEN)', value: rows.filter((row) => row.stage === 'closed_won').reduce((sum, row) => sum + row.value, 0) }]
          : type === 'campaigns'
            ? [{ label: 'Campañas', value: rows.length }, { label: 'Enviados', value: rows.reduce((sum, row) => sum + row.sent, 0) }, { label: 'Fallidos', value: rows.reduce((sum, row) => sum + row.failed, 0) }]
            : type === 'automations'
              ? [{ label: 'Ejecuciones', value: rows.length }, { label: 'Completadas', value: rows.filter((row) => row.status === 'completed').length }, { label: 'Fallidas', value: rows.filter((row) => row.status === 'failed').length }]
              : [{ label: 'Recordatorios', value: rows.length }, { label: 'Mensajes enviados', value: rows.reduce((sum, row) => sum + Number(row.sent || 0), 0) }, { label: 'Mensajes fallidos', value: rows.reduce((sum, row) => sum + Number(row.failed || 0), 0) }];

  return { type, title: REPORTS[type].title, from: from.slice(0, 10), to: to.slice(0, 10), rows, summary, truncated: false };
}

router.get('/:type/export.xlsx', requireModuleAccess('reports.read'), async (req: Request, res: Response) => {
  const orgId = organizationId(req);
  const range = getRange(req);
  const type = String(req.params.type);
  if (!orgId) return res.status(404).json({ error: 'Organization not found' });
  if (!range) return res.status(400).json({ error: 'Rango de fechas inválido' });
  if (!REPORTS[type]) return res.status(404).json({ error: 'Tipo de reporte no válido' });
  try {
    const report = await buildReport(type, orgId, range.from, range.to);
    const config = REPORTS[type];
    const rows = report.rows.map((row) => Object.fromEntries(config.columns.map((column) => [column.label, row[column.key]])));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'Reporte');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Indicador', 'Valor'], ...report.summary.map((item) => [item.label, item.value])]), 'Resumen');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const filename = `${type}_${range.fromDate}_${range.toDate}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (error) {
    console.error('[Reports] Excel export failed:', error);
    res.status(500).json({ error: 'No se pudo generar el Excel' });
  }
});

router.get('/:type', requireModuleAccess('reports.read'), async (req: Request, res: Response) => {
  const orgId = organizationId(req);
  const range = getRange(req);
  const type = String(req.params.type);
  if (!orgId) return res.status(404).json({ error: 'Organization not found' });
  if (!range) return res.status(400).json({ error: 'Rango de fechas inválido' });
  if (!REPORTS[type]) return res.status(404).json({ error: 'Tipo de reporte no válido' });
  try {
    res.json(await buildReport(type, orgId, range.from, range.to));
  } catch (error) {
    console.error('[Reports] Failed to build report:', error);
    res.status(500).json({ error: 'No se pudo generar el reporte' });
  }
});

export default router;
