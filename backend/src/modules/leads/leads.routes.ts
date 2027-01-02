import express from 'express';
import { supabase } from '../../core/config/supabase';
import { tenantMiddleware } from '../../shared/middleware/tenant.middleware';
import { requirePermission } from '../../access/access.middleware';
import { calculateLeadScore } from './leadScore';
import { isPotentialLead } from './leadUtils';

const router = express.Router();

router.get('/summary', tenantMiddleware.use.bind(tenantMiddleware), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });
    const contacts: any[] = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from('contacts')
        .select('id, custom_attributes').eq('organization_id', orgId)
        .order('id', { ascending: true }).range(offset, offset + pageSize - 1);
      if (error) throw error;
      contacts.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    const leads = contacts.filter((contact) => isPotentialLead(contact.custom_attributes));
    const status = (contact: any) => String(contact.custom_attributes?.status || 'new').toLowerCase();
    const active = leads.filter((contact) => ['new', 'contacted', 'qualified'].includes(status(contact))).length;
    const converted = leads.filter((contact) => status(contact) === 'converted').length;
    const lost = leads.filter((contact) => status(contact) === 'lost').length;
    res.json({ active, converted, lost, total: leads.length, conversionRate: leads.length ? Math.round((converted / leads.length) * 100) : 0 });
  } catch (error) {
    console.error('[Leads] Failed to load summary:', error);
    res.status(500).json({ error: 'Failed to fetch lead summary' });
  }
});

// Convierte un contacto de canal en cliente del CRM de forma explícita.
// El cliente existente se selecciona deliberadamente para evitar fusiones por teléfono ambiguo.
router.post('/:id/convert', requirePermission('leads.update'), requirePermission('crm.manage'), async (req, res) => {
  const orgId = (req as any).organizationId;
  const { id } = req.params;
  if (!orgId) return res.status(404).json({ error: 'Organization not found' });

  const { clientId, createOpportunity, opportunityName, opportunityValue } = req.body || {};
  let createdClientId: string | null = null;
  let createdDealId: string | null = null;
  let previousClientStatus: string | null = null;
  let selectedClientId: string | null = null;

  try {
    const { data: contact, error: contactError } = await supabase
      .from('contacts')
      .select('id, phone_number, profile_name, custom_attributes')
      .eq('id', id)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (contactError) throw contactError;
    if (!contact) return res.status(404).json({ error: 'Lead not found' });

    const attrs = { ...((contact.custom_attributes as any) || {}) };
    if (!isPotentialLead(attrs)) return res.status(400).json({ error: 'Este contacto no está marcado como lead.' });
    const priorConversion = attrs.crm_conversion;
    if (attrs.status === 'converted') {
      return res.status(409).json({ error: priorConversion?.clientId ? 'Este lead ya fue convertido.' : 'Este lead figura como convertido, pero no tiene un cliente CRM vinculado. Revisa sus datos antes de convertirlo otra vez.', conversion: priorConversion });
    }

    if (clientId) {
      const { data: client, error } = await supabase.from('crm_clients')
        .select('id, status').eq('id', clientId).eq('organization_id', orgId).maybeSingle();
      if (error) throw error;
      if (!client) return res.status(400).json({ error: 'El cliente seleccionado no pertenece a esta organización.' });
      selectedClientId = client.id;
      previousClientStatus = client.status;
      const { error: updateError } = await supabase.from('crm_clients')
        .update({ status: 'customer' }).eq('id', client.id).eq('organization_id', orgId);
      if (updateError) throw updateError;
    } else {
      const { data: client, error } = await supabase.from('crm_clients').insert({
        organization_id: orgId,
        name: String(contact.profile_name || attrs.name || 'Cliente sin nombre').trim(),
        phone: contact.phone_number || null,
        email: attrs.email || null,
        company: attrs.company || null,
        status: 'customer',
        source: 'lead_conversion',
        notes: attrs.notes || null,
      }).select('id').single();
      if (error) throw error;
      selectedClientId = client.id;
      createdClientId = client.id;
    }

    if (createOpportunity) {
      const value = Number(opportunityValue);
      if (!Number.isFinite(value) || value < 0) {
        if (createdClientId) await supabase.from('crm_clients').delete().eq('id', createdClientId).eq('organization_id', orgId);
        else if (selectedClientId) await supabase.from('crm_clients').update({ status: previousClientStatus }).eq('id', selectedClientId).eq('organization_id', orgId);
        return res.status(400).json({ error: 'Ingresa un valor válido para la oportunidad.' });
      }
      const { data: deal, error } = await supabase.from('crm_deals').insert({
        organization_id: orgId,
        client_id: selectedClientId,
        name: String(opportunityName || `Seguimiento de ${contact.profile_name || 'lead'}`).trim(),
        value,
        stage: 'prospecting',
      }).select('id').single();
      if (error) throw error;
      createdDealId = deal.id;
    }

    const conversion = { clientId: selectedClientId, dealId: createdDealId, convertedAt: new Date().toISOString() };
    const { error: updateContactError } = await supabase.from('contacts')
      .update({ custom_attributes: { ...attrs, status: 'converted', crm_conversion: conversion } })
      .eq('id', id).eq('organization_id', orgId);
    if (updateContactError) throw updateContactError;

    return res.json({ success: true, conversion });
  } catch (error: any) {
    // Best-effort rollback keeps retries from creating duplicate CRM records.
    if (createdDealId) await supabase.from('crm_deals').delete().eq('id', createdDealId).eq('organization_id', orgId);
    if (createdClientId) await supabase.from('crm_clients').delete().eq('id', createdClientId).eq('organization_id', orgId);
    else if (selectedClientId) await supabase.from('crm_clients').update({ status: previousClientStatus }).eq('id', selectedClientId).eq('organization_id', orgId);
    console.error('[Leads] Failed to convert lead:', error);
    return res.status(500).json({ error: 'No se pudo convertir el lead. Puedes volver a intentarlo.' });
  }
});

router.get('/', tenantMiddleware.use.bind(tenantMiddleware), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(parseInt(req.query.limit as string) || 500, 500);

    const { data: contacts, error } = await supabase
      .from('contacts')
      .select('id, phone_number, profile_name, custom_attributes, last_active_at, created_at')
      .eq('organization_id', orgId)
      .order('last_active_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching leads:', error);
      return res.status(500).json({ error: 'Failed to fetch leads' });
    }

    const leads = (contacts || []).filter((c: any) => isPotentialLead(c.custom_attributes));
    const contactIds = leads.map((l: any) => l.id);

    // Última conversación por contacto para poder abrir el chat desde el lead.
    const conversationsByContact = new Map<string, any[]>();
    if (contactIds.length > 0) {
      const { data: conversations, error: convError } = await supabase
        .from('conversations')
        .select('id, contact_id, last_message_at')
        .eq('organization_id', orgId)
        .in('contact_id', contactIds)
        .order('last_message_at', { ascending: false });

      if (convError) {
        console.error('Error fetching lead conversations:', convError);
      } else {
        for (const conv of conversations || []) {
          if (!conv.contact_id) continue;
          const contactConversations = conversationsByContact.get(conv.contact_id) || [];
          contactConversations.push(conv);
          conversationsByContact.set(conv.contact_id, contactConversations);
        }
      }
    }

    res.json(leads.map((l: any) => ({
      ...l,
      conversation_id: conversationsByContact.get(l.id)?.[0]?.id || null,
      ...calculateLeadScore(l, conversationsByContact.get(l.id) || []),
    })));
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

// PATCH /api/leads/:id - Actualiza nombre, teléfono y email del contacto lead.
router.patch('/:id', requirePermission('leads.update'), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const { name, phone, email, company, budget, timeline, status } = req.body || {};

    const { data: contact, error: fetchError } = await supabase
      .from('contacts')
      .select('id, custom_attributes')
      .eq('id', id)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (fetchError) {
      console.error('Error fetching lead:', fetchError);
      return res.status(500).json({ error: 'Failed to fetch lead' });
    }
    if (!contact) return res.status(404).json({ error: 'Lead not found' });

    const attrs = { ...((contact.custom_attributes as any) || {}) };
    const validStatuses = new Set(['new', 'contacted', 'qualified', 'converted', 'lost']);
    if (status !== undefined && !validStatuses.has(String(status))) {
      return res.status(400).json({ error: 'Invalid lead status' });
    }
    if (status === 'converted' && attrs.status !== 'converted') {
      return res.status(400).json({ error: 'Usa la acción de conversión para vincular este lead con un cliente del CRM.' });
    }
    if (email !== undefined) {
      if (email && String(email).trim()) attrs.email = String(email).trim();
      else delete attrs.email;
    }
    for (const [key, value] of Object.entries({ company, budget, timeline })) {
      if (value === undefined) continue;
      if (value && String(value).trim()) attrs[key] = String(value).trim();
      else delete attrs[key];
    }
    if (status !== undefined) attrs.status = String(status);

    const updates: Record<string, any> = { custom_attributes: attrs };
    if (name !== undefined) updates.profile_name = String(name).trim() || null;
    if (phone !== undefined && String(phone).trim()) updates.phone_number = String(phone).trim();

    const { data: updated, error: updateError } = await supabase
      .from('contacts')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('id, phone_number, profile_name, custom_attributes, last_active_at, created_at')
      .single();

    if (updateError) {
      console.error('Error updating lead:', updateError);
      return res.status(500).json({ error: 'Failed to update lead' });
    }

    res.json(updated);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update lead' });
  }
});

export default router;
